/**
 * `UosLoader` — abre un `.uos` y resuelve sus assets por prioridad de carga (spec §11.1).
 *
 * **Lo que hace distinto a un visor cualquiera.** No recibe una lista de ficheros que
 * alguien le preparó: recibe **un contenedor** y lo interroga. El manifiesto dice qué hay,
 * en qué marco vive cada cosa y con qué transformada se alinean, así que este visor puede
 * abrir el `.uos` de otro emisor sin saber nada de su pipeline. Es el punto de que UOS sea
 * un formato y no *nuestro* formato.
 *
 * **La carga es perezosa y por prioridad.** El manifiesto y la escena de malla se leen al
 * abrir —son unos MB y ya permiten enseñar algo—, y el volumen no se toca hasta que
 * alguien enciende esa capa. En un caso con CBCT eso es la diferencia entre esperar 34 MB
 * o 299 antes del primer fotograma, que es justo el presupuesto del §11.4.
 */

import { sha256Hex } from './Huella';
import { canonico, comoLeer, EXTENSIONES_CONOCIDAS, UOS_VERSION, type Lectura } from './Identificadores';
import type { Asset, ClaseAsset, Manifiesto, Registro } from './Manifest';
import type { Reader } from './Reader';
import { visitasDe } from './Visitas';
import { ZipReader } from './ZipReader';

export const MANIFIESTO = 'manifest.json';
export const VISTAS = 'views.json';

/** Lo que el contenedor no cumple. Se acumula en vez de reventar en el primer fallo. */
export interface Reparo {
  readonly grave: boolean;
  readonly texto: string;
}

export class UosLoader {
  private constructor(
    private readonly zip: ZipReader,
    readonly manifiesto: Manifiesto,
    readonly reparos: readonly Reparo[],
    /** Si la versión que declara es la de este visor, una anterior o una posterior. */
    readonly lectura: Lectura,
    /** La visita a la que se limita, o `null` si da los assets de todas. Ver `deVisita`. */
    readonly visita: string | null = null,
    private readonly cache = new Map<string, Uint8Array>(),
    private readonly traducidos = new Map<string, string>(),
  ) {}

  static async abrir(origen: Reader): Promise<UosLoader> {
    const zip = await ZipReader.abrir(origen);
    const reparos: Reparo[] = [];

    // ⚠️ La identificación POSITIVA del formato es que `manifest.json` sea la primera
    // entrada física (§3), no la extensión del fichero. Se comprueba antes de leer nada
    // más: un ZIP cualquiera con un `manifest.json` en medio no es un `.uos`.
    const primera = zip.primera;
    if (!primera || primera.nombre !== MANIFIESTO) {
      throw new Error(
        `La primera entrada del ZIP es \`${primera?.nombre ?? 'ninguna'}\` y el spec ` +
          `exige \`${MANIFIESTO}\`. Sin eso no hay identificación positiva del formato.`,
      );
    }

    const manifiesto = await zip.leerJSON<Manifiesto>(MANIFIESTO);
    if (!manifiesto.uos_version) {
      throw new Error('El manifiesto no declara `uos_version`: no se sabe qué se ha abierto.');
    }
    // ⚠️ La versión se mira ANTES que nada más: una mayor superior no se abre (`comoLeer`
    // lanza), y no hay que haber interpretado ni un campo suyo para saberlo.
    const lectura = comoLeer(manifiesto.uos_version);
    if (lectura === 'posterior') {
      reparos.push({
        grave: false,
        texto:
          `El contenedor declara UOS ${manifiesto.uos_version} y este visor lo lee como ` +
          `${UOS_VERSION}: lo que esa versión haya añadido no se enseña.`,
      });
    }
    reparos.push(...compruebaExtensiones(manifiesto));

    for (const a of manifiesto.assets) {
      // ⚠️ **Un asset `external` no es un reparo.** El perfil ligero declara el original
      // por su dirección de contenido y deja su custodia a otro sistema: que no esté
      // dentro es lo que el contenedor AFIRMA, no lo que incumple. Antes se listaban los
      // once como fallos graves —el STL, las nueve fotos y los informes—, en rojo y
      // encima de la escena, mientras la ficha del propio asset ya decía `FUERA · SÓLO SU
      // HASH` tres centímetros más abajo. Un reparo es «esto se contradice»; esto es
      // «esto no viaja, y lo dije».
      if (a.external) continue;
      const hay = a.uri.endsWith('/')
        ? zip.entradas.some((e) => e.nombre.startsWith(a.uri))
        : zip.entrada(a.uri) !== undefined;
      if (!hay) {
        reparos.push({
          grave: true,
          texto: `El manifiesto declara \`${a.id}\` en \`${a.uri}\` y no está en el contenedor.`,
        });
      }
    }
    if (manifiesto.canonical_frame.units !== 'mm') {
      reparos.push({
        grave: true,
        texto:
          `El marco canónico declara unidades \`${manifiesto.canonical_frame.units}\` y ` +
          'la convención del spec son milímetros: todas las medidas saldrían mal.',
      });
    }
    for (const f of alcanzablesDesdeCanonico(manifiesto).noConectados) {
      reparos.push({
        grave: true,
        texto:
          `El marco \`${f}\` no conecta con el canónico por ninguna registración: lo que ` +
          'viva en él se colocaría en el sitio equivocado sin poder detectarlo.',
      });
    }

    // Con varias visitas sólo se enseña lo de cada una, así que lo de ninguna no saldría nunca.
    const visitas = new Set(visitasDe(manifiesto).map((v) => v.id));
    const deNinguna = manifiesto.assets.filter((a) => !visitas.has(a.visit));
    if (visitas.size > 1 && deNinguna.length) {
      reparos.push({
        grave: true,
        texto:
          `${deNinguna.map((a) => `\`${a.id}\``).join(', ')}: su visita no está entre las que ` +
          'declara el manifiesto, y no se enseña con ninguna.',
      });
    }

    const uos = new UosLoader(zip, manifiesto, reparos, lectura);
    // Los nombres antiguos del manifiesto se apuntan al abrir. Los de los sidecars, cuando se
    // leen: `canonico` apunta cada uno que traduce.
    for (const [nombre, e] of Object.entries(manifiesto.extensions ?? {})) {
      uos.canonico(nombre);
      if (e.schema_id) uos.canonico(e.schema_id);
    }
    for (const n of manifiesto.extensions_used ?? []) uos.canonico(n);
    return uos;
  }

  /**
   * El nombre 0.4 de un identificador leído en ESTE contenedor. Ver `Identificadores.ts`.
   *
   * ⚠️ **Todo perfil o esquema que se vaya a comparar pasa por aquí**, y no sólo por comodidad:
   * el spec pide que el lector diga qué nombres tradujo, y éste es el sitio que los apunta.
   */
  readonly canonico = (ident: string): string => {
    const nombre = canonico(ident, this.manifiesto.uos_version);
    if (nombre !== ident) this.traducidos.set(ident, nombre);
    return nombre;
  };

  /** Los nombres antiguos traducidos hasta ahora: `[como venía, nombre 0.4]`. */
  get traducciones(): readonly (readonly [string, string])[] {
    return [...this.traducidos].sort(([a], [b]) => a.localeCompare(b));
  }

  /**
   * El mismo contenedor, dando sólo los assets de una visita. Comparte lo ya leído.
   *
   * ⚠️ **Es lo que impide dibujar dos visitas una encima de otra.** Casi todo se busca por su
   * clase («la primera apariencia», «la primera malla»), y en un contenedor con dos visitas eso
   * mezclaría la malla de una con el color de la otra sin que nada fallara.
   */
  deVisita(id: string): UosLoader {
    return new UosLoader(this.zip, this.manifiesto, this.reparos, this.lectura, id,
      this.cache, this.traducidos);
  }

  /** Los assets en el orden en que conviene cargarlos: menor `load_priority` primero. */
  get porPrioridad(): readonly Asset[] {
    return this.manifiesto.assets.filter((a) => this.visita === null || a.visit === this.visita)
      .sort((a, b) => a.load_priority - b.load_priority || a.id.localeCompare(b.id));
  }

  de(clase: ClaseAsset): readonly Asset[] {
    return this.porPrioridad.filter((a) => a.kind === clase);
  }

  /** Los bytes de un asset, bajados en ese momento y cacheados. */
  async bytes(asset: Asset): Promise<Uint8Array> {
    // ⚠️ Un asset EXTERNO no está aquí, y hay que decirlo con esas palabras. Sin esto el
    // lector bajaba a buscar `sha256:33a8f5…` como si fuera un nombre de entrada del ZIP y
    // el error resultante era «el contenedor no lleva `sha256:33a8f5…`», que suena a
    // fichero corrupto cuando lo que pasa es que el perfil ligero no lo lleva a propósito.
    if (asset.external) {
      throw new Error(
        `\`${asset.id}\` no viaja dentro de este contenedor: se declara por su contenido ` +
          `(${asset.uri}). El \`.uos\` afirma su sha256 y su tamaño, no sus bytes.`,
      );
    }
    if (asset.uri.endsWith('/')) {
      throw new Error(
        `\`${asset.id}\` es un directorio (${asset.parts?.length ?? '?'} ficheros): se ` +
          'pide corte a corte con `parte()`, no de golpe.',
      );
    }
    const ya = this.cache.get(asset.uri);
    if (ya) return ya;
    const crudo = await this.zip.leer(asset.uri);
    this.cache.set(asset.uri, crudo);
    return crudo;
  }

  /** Un fichero suelto de un asset-directorio: un corte de la serie DICOM. */
  async parte(asset: Asset, nombre: string): Promise<Uint8Array> {
    return this.zip.leer(asset.uri + nombre);
  }

  /** Los ficheros de un asset-directorio que viajan dentro, para leer de cada uno lo que haga falta. */
  lectoresDe(asset: Asset): Reader[] {
    return (asset.parts ?? []).filter((p) => this.zip.entrada(asset.uri + p.name))
      .map((p) => this.zip.lector(asset.uri + p.name));
  }

  /** El sidecar de un asset, si lo declara. Para el volumen evita parsear DICOM (§5.2). */
  async sidecar<T>(asset: Asset): Promise<T | null> {
    return asset.sidecar_uri ? this.zip.leerJSON<T>(asset.sidecar_uri) : null;
  }

  /** Las vistas guardadas (§7), o vacío si el contenedor no las trae. */
  async vistas<T>(): Promise<readonly T[]> {
    if (!this.zip.entrada(VISTAS)) return [];
    const { views } = await this.zip.leerJSON<{ views: T[] }>(VISTAS);
    return views ?? [];
  }

  /**
   * Verifica el `sha256` de un asset contra lo que declara el manifiesto.
   *
   * ⚠️ **No se hace sola**, y es deliberado: el spec (§8) deja la verificación como
   * política del cliente —obligatoria en ingesta y export, opcional al visualizar—, y
   * hashear 299 MB antes del primer fotograma es lo contrario del presupuesto del §11.4.
   * Quien quiera la garantía la pide.
   */
  async verifica(asset: Asset): Promise<boolean> {
    return await sha256Hex(await this.bytes(asset)) === asset.sha256;
  }
}

/**
 * Lo que el contenedor lleva y este visor no lee (§Extensions).
 *
 * ⚠️ **`used` y `required` no son lo mismo.** Una extensión que sólo AÑADE información se
 * ignora diciéndolo; una que el contenedor exige impide abrirlo, porque su emisor afirma que
 * sin entenderla se enseñaría algo equivocado y no sólo incompleto.
 */
function compruebaExtensiones(m: Manifiesto): Reparo[] {
  const noLeida = (n: string): boolean => !EXTENSIONES_CONOCIDAS.has(canonico(n, m.uos_version));
  const exigidas = (m.extensions_required ?? []).filter(noLeida);
  if (exigidas.length) {
    throw new Error(
      `El contenedor exige entender ${exigidas.map((n) => `\`${n}\``).join(', ')} ` +
        '(`extensions_required`) y este visor no lo hace. No se abre: su emisor avisa de que ' +
        'sin eso se enseñaría algo equivocado.',
    );
  }
  return (m.extensions_used ?? []).filter(noLeida).map((n) => {
    const que = m.extensions?.[n]?.description;
    return {
      grave: false,
      texto: `El contenedor usa la extensión \`${n}\`, que este visor no lee` +
        `${que ? `. Lo que añade, según su emisor: ${que}` : ''}`,
    };
  });
}

/** Recorre el grafo de marcos desde el canónico. Los que no llegan se declaran (§6). */
export function alcanzablesDesdeCanonico(m: Manifiesto): {
  alcanzables: Set<string>;
  noConectados: string[];
} {
  const alcanzables = new Set<string>([m.canonical_frame.id]);
  const aristas: Array<[string, string]> = m.registrations.map((r: Registro) => [
    r.source_frame,
    r.target_frame,
  ]);
  for (let cambio = true; cambio; ) {
    cambio = false;
    for (const [a, b] of aristas) {
      for (const [x, y] of [
        [a, b],
        [b, a],
      ] as const) {
        if (alcanzables.has(y) && !alcanzables.has(x)) {
          alcanzables.add(x);
          cambio = true;
        }
      }
    }
  }
  const noConectados = [...new Set(m.assets.map((a) => a.frame))].filter(
    (f) => !alcanzables.has(f),
  );
  return { alcanzables, noConectados };
}

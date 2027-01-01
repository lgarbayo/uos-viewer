/**
 * El render, entero, detrás de un constructor y un `dispose`.
 *
 * ⚠️ **React pinta la interfaz y NADA del render.** `Escena`, `Splats` y `Apariencia` siguen
 * siendo las clases imperativas de siempre —sin react-three-fiber—, y esta clase es la
 * única costura entre los dos mundos: React la crea en un efecto y la libera en la limpieza
 * de ese efecto. Lo que se dibuja y cómo se dibuja no cambia por estar dentro de React.
 *
 * ⚠️ **El lienzo lo crea ESTA clase, no JSX.** El modo estricto de React monta, desmonta y
 * vuelve a montar cada efecto en desarrollo, y el `<canvas>` de un JSX sería el mismo nodo
 * las dos veces. Un lienzo cuyo contexto se perdió —que es como `Escena.dispose` lo
 * suelta— devuelve a `getContext` ese mismo contexto perdido, así que el segundo montaje
 * arrancaría sobre un contexto muerto. Un lienzo por montaje evita la trampa entera.
 */

import { Box3, Vector3 } from 'three';

import type { Asset } from '../uos/Manifest';
import type { DescriptorVolumen } from '../uos/Serie';
import type { UosLoader } from '../uos/UosLoader';
import { visitasDe } from '../uos/Visitas';
import { leeEtiquetas } from '../uos/Etiquetas';
import { leeGlb } from '../uos/Glb';
import { leePly, type CampoPly } from '../uos/Ply';
import { campoDesdeSplats, plyDesdeCampo } from '../uos/SplatsKhr';
import { Apariencia, UMBRAL_ALFA_255 } from './Apariencia';
import { clasificaCapa, type ColumnaGS, type DescriptorGS } from './Capas';
import { DienteEntero } from './DienteEntero';
import { Escena } from './Escena';
import {
  campoDelEscaner, campoDeMalla, cuentaConPieza, indicesDelEscaner, leeNormalesGlb, motivoSinCorrespondencia,
  motivoSinNormales, posicionesEnCanonico,
} from './Escaner';
import { mideCortes, type Cortes } from './Espaciado';
import { coloca, marcosDe, type Colocacion, type MarcosDeVisita } from './Marcos';
import { compruebaApariencia, escalaDe, Splats, type Composicion } from './Splats';
import { Superficie, type InfoSuperficie } from './Superficie';

/** Falso color por capa del campo de DENSIDAD. NO significa tejido: distingue capas. */
const TONOS: Record<string, [number, number, number]> = {
  'asset.field': [0.35, 0.62, 0.95],
  'asset.composite': [0.95, 0.72, 0.35],
  'asset.gs': [0.55, 0.9, 0.65],
  'asset.apariencia': [1.0, 1.0, 1.0],
};

export type Tema = 'claro' | 'oscuro';

/**
 * La apariencia del render en cada tema. SÓLO display: nada de esto viaja al `.uos`.
 *
 * - **Fondo**: casi negro en oscuro, beige en claro, con la luz suave en el centro (ver
 *   `Escena.ponFondo`). Casi negro y no negro: el negro puro recorta lo translúcido.
 * - **Hueso**: gris translúcido, como de cristal. En oscuro, EMITE (se suma); en claro,
 *   ABSORBE (multiplica). Ver `Composicion`. El gris es falso color: el CBCT no trae color.
 * - **Coronas**: no aparecen aquí a propósito. Son el color de la apariencia 3DGS, el del
 *   propio contenedor, y el tema no lo toca.
 */
export const TEMA_3D: Record<Tema, {
  readonly centro: number;
  readonly borde: number;
  readonly hueso: Composicion;
  readonly tonoHueso: [number, number, number];
  readonly raiz: Composicion;
  /**
   * Las raíces del CBCT. En oscuro son un VELO marfil: sumando luz como el hueso, donde se cruzan
   * varias salía una mancha blanca. En claro ABSORBEN casi por igual, con algo más de azul: salen gris
   * cálido. Falso color, como el del hueso: es densidad medida separada por un modelo, no esmalte ni
   * dentina.
   *
   * ⚠️ **En claro no pueden absorber sobre todo el azul.** Así estaba, y sobre el beige del
   * fondo las raíces salían ámbar —amarillo donde se acumulan, rojizo donde saturan—: el
   * color que la leyenda reserva al conducto nervioso. Una capa que no lo es no puede
   * llevarlo.
   */
  readonly tonoRaiz: [number, number, number];
  /**
   * El brillo del gris de las piezas NO seleccionadas, respecto a su luminancia. Ver
   * `Apariencia.ponBrilloGris`. En oscuro, 0,55: las vecinas salen claras y la pulsada sigue
   * siendo la más luminosa. En claro, 1 —desaturar sin oscurecer—: con 0,55 salían gris
   * marengo y con 0,85 gris medio, y sobre el beige pesaban más que la pieza pulsada. Ahí la
   * distingue el color, no el brillo.
   */
  readonly brilloGris: number;
}> = {
  oscuro: { centro: 0x16191d, borde: 0x040506, hueso: 'emision', tonoHueso: [0.62, 0.66, 0.70],
    raiz: 'velo', tonoRaiz: [0.95, 0.88, 0.72], brilloGris: 0.55 },
  claro: { centro: 0xf5f0e6, borde: 0xdcd4c3, hueso: 'absorcion', tonoHueso: [0.50, 0.50, 0.48],
    raiz: 'absorcion', tonoRaiz: [0.46, 0.48, 0.56], brilloGris: 1.0 },
};

/**
 * Ganancia de display de las raíces, por milímetro de tejido. Más alta que la del hueso a
 * propósito: son la misma densidad medida y tienen que leerse DENTRO del cristal, no fundirse
 * con él.
 */
const GANANCIA_RAIZ = 0.2;

/** Las raíces del CBCT: las gaussianas del campo que su `derived_seg` numera. */
export interface InfoRaices {
  /** La capa de donde salen: el campo, o el compuesto de un contenedor antiguo que sólo numere ése. */
  readonly id: string;
  /** El `derived_seg` que las separa del hueso. */
  readonly de: string;
  readonly modelo: string | null;
  readonly n: number;
  readonly piezas: readonly number[];
}

/**
 * Ganancia de display del hueso, por milímetro de tejido. Más baja que la del resto del campo a
 * propósito: el cristal se lee por lo que deja ver a través, y con la ganancia por defecto el
 * tejido denso satura y tapa las raíces.
 */
const GANANCIA_HUESO = 0.05;

/** Lo que la interfaz necesita para decir qué es la capa de hueso y cómo se colocó. */
export interface InfoHueso {
  readonly id: string;
  readonly rol: string;
  readonly medida: boolean;
  readonly marco: string;
  readonly colocacion: Colocacion;
  readonly dibujadas: number;
  readonly total: number;
  /** Cómo llegan los cortes del CBCT, o `null` si sus centros no caen en rejilla. */
  readonly cortes: Cortes | null;
  /**
   * Si la capa sale encendida. Apagada si la colocación es PROVISIONAL (§6: automática y sin
   * firmar) o si al CBCT le faltan cortes (ver `Cortes`). Sin verificar sí se enciende, y
   * se dice al lado.
   */
  readonly encendidaDeSalida: boolean;
}

/** Lo que declara de sí misma la capa de apariencia que se dibuja. */
export interface InfoApariencia {
  readonly id: string;
  readonly rol: string;
  readonly medida: boolean;
  readonly nota: string;
}

/**
 * Las coronas pintadas desde las gaussianas del ESCÁNER, cuando el contenedor no trae apariencia. Ver
 * `Escaner.ts`.
 */
export interface InfoEscaner {
  /** De dónde salen: el compuesto o, si no viaja, la malla del escaneo. */
  readonly id: string;
  readonly n: number;
  readonly colocacion: Colocacion;
  /** De dónde sale el relieve, o por qué no lo hay. */
  readonly relieve: { readonly de: string } | { readonly sinRelieve: string };
  /** Ganancia de display del tamaño: cuántas se dibujan más grandes y desde qué σ. */
  readonly espaciado: number;
  readonly infladas: number;
  readonly sigmaMinima: number;
  /** Lo que numera las coronas, y lo que dice de ellas el `derived_seg` del compuesto. */
  readonly numeracion: NumeracionEscaner;
}

/**
 * De dónde sale la numeración FDI de las coronas pintadas desde el escáner.
 *
 * ⚠️ **Por orden, y decidido por el responsable:** primero el `derived_seg` del compuesto,
 * si numera alguna gaussiana del escáner; si no, el de la malla del escáner, unido por la
 * correspondencia uno a uno MEDIDA entre sus vértices y esas gaussianas. El visor no infiere
 * nada: sólo une un código que el contenedor ya trae.
 */
export interface NumeracionEscaner {
  /** Lo que el `derived_seg` del compuesto numera, contado por modalidad, o `null`. */
  readonly delCompuesto: {
    readonly id: string;
    /** Gaussianas del ESCÁNER con pieza. */
    readonly escaner: number;
    /** Gaussianas del resto del compuesto (el CBCT) con pieza. */
    readonly resto: number;
  } | null;
  /** La numeración que se usa para seleccionar, o `null` si no hay ninguna utilizable. */
  readonly usada: {
    readonly id: string;
    readonly modelo: string | null;
    readonly vocabulario: string | null;
    /** `compuesto`: indexa el compuesto. `malla`: indexa los vértices de `malla`. */
    readonly via: 'compuesto' | 'malla';
    readonly malla: string | null;
    /** Gaussianas del escáner con pieza. */
    readonly conPieza: number;
  } | null;
  /** Por qué no se pudo usar la de la malla, si se intentó. */
  readonly motivo: string | null;
}

/** Una capa de densidad ya colocada, con lo que la numera: el campo del CBCT o el compuesto con el escáner. */
interface CapaNumerada {
  readonly id: string;
  readonly campo: CampoPly;
  readonly colocacion: Colocacion;
  /** El `derived_seg` que lo numera, si alguno. */
  readonly etiquetas: { readonly id: string; readonly modelo: string | null;
    readonly vocabulario: string | null } | null;
}

/** Lo que una carga deja dicho para la interfaz. */
export interface ResultadoCapas {
  readonly marcos: MarcosDeVisita;
  readonly avisos: string[];
  readonly region: ColumnaGS | null;
  readonly apariencia: InfoApariencia | null;
  readonly hueso: InfoHueso | null;
  readonly escaner: InfoEscaner | null;
  /** El compuesto o la malla cuyas gaussianas del escáner no se pudieron pintar, y por qué. */
  readonly escanerFallido: { readonly id: string; readonly motivo: string } | null;
  /** Las raíces del CBCT separadas por su `derived_seg`, o `null`. */
  readonly raices: InfoRaices | null;
  /** Si la encía va en escenas propias y por tanto se puede ocultar. */
  readonly encia: boolean;
  /** El `derived_seg` cuyas etiquetas dan la selección y el odontograma, o `null`. */
  readonly etiquetas: string | null;
  /** La malla del escaneo que se puede enseñar con luz, o `null` si no viaja. Ver `Superficie`. */
  readonly malla: string | null;
}

/**
 * Cómo llegan los cortes del CBCT del que sale un campo.
 *
 * ⚠️ **A lo largo de qué eje van lo dice el descriptor del volumen (§5.2), no el campo.** El campo sólo
 * trae tejido duro, así que a lo ancho de la cara también tiene tramos vacíos. Buscar el mayor hueco en
 * los tres ejes los tomaba por cortes que faltan, y un CBCT entero salía apagado y con un aviso falso.
 *
 * Y a lo alto puede pasar lo mismo, entre dos arcadas separadas: si las alturas que declara la serie
 * van seguidas, no falta ninguno.
 */
async function cortesDe(uos: UosLoader, campo: Asset, { columnas }: CampoPly): Promise<Cortes | null> {
  // Sin descriptor, z: es donde DICOM pone la altura del paciente, y un CBCT dental se corta en axial.
  const normal = new Vector3(0, 0, 1);
  let enteras = false;
  try {
    const volumenes = uos.de('volume');
    const d = await Promise.all(volumenes.map((v) => uos.sidecar<DescriptorVolumen>(v)));
    // Con dos CBCT no consta de cuál sale el campo: sólo se calla si no le faltan a ninguno.
    enteras = d.length > 0 && d.every((x) => mideCortes(x?.slice_positions_mm ?? [])?.incompleto === false);
    const alCampo = d[0]?.orientation && coloca(uos.manifiesto, volumenes[0]!.frame, campo.frame);
    if (alCampo) normal.fromArray(d[0]!.orientation[2]!).transformDirection(alCampo.matriz);
  } catch {
    // De un descriptor o una registración que no se pueden leer avisa quien los necesita.
  }
  const [x, y, z] = normal.toArray().map(Math.abs) as [number, number, number];
  const cortes = mideCortes(columnas[x > y && x > z ? 'x' : y > z ? 'y' : 'z'] ?? []);
  return cortes && { ...cortes, incompleto: cortes.incompleto && !enteras };
}

/** Se lanza cuando el visor se desmontó con una carga en vuelo. No es un fallo del `.uos`. */
export class VisorLiberado extends Error {
  constructor() {
    super('el visor se desmontó durante la carga');
    this.name = 'VisorLiberado';
  }
}

export class Visor {
  readonly lienzo: HTMLCanvasElement;
  readonly escena: Escena;
  readonly splats: Splats;
  /**
   * El paso de GS del §11.2 con el rasterizador que el spec nombra.
   *
   * ⚠️ **Convive con `Splats`, y cada uno hace una cosa distinta.** `Apariencia` DIBUJA la
   * capa de apariencia —splats elípticos, ordenados por profundidad, que es lo que un 3DGS
   * necesita—. `Splats` dibuja el campo de DENSIDAD, donde la composición es aditiva y
   * ordenar no haría nada, y además guarda la geometría de la apariencia **invisible**
   * para resolver el picking por `region_id`: el rasterizador reordena las gaussianas por
   * dentro, así que preguntarle a él por un índice no devolvería el nuestro.
   */
  readonly apariencia = new Apariencia();
  /** La superficie del escaneo con luz. Se prepara al cargar y sólo se ve si se pide con `ponLuz`. */
  private readonly superficie: Superficie;
  /** Lo que el CBCT ve de la pieza elegida, debajo de su corona. */
  private readonly diente: DienteEntero;
  private conLuz = false;
  /** La caja de esa superficie, desde que se carga: para encuadrar un caso que sólo traiga eso. */
  private cajaMalla: Box3 | null = null;
  private fotograma = 0;
  private tema: Tema = 'oscuro';
  private huesoId: string | null = null;
  private raicesId: string | null = null;
  private liberado = false;
  /** Cada `vacia` incrementa esto; una carga vieja que despierte ve que ya no es la suya. */
  private generacion = 0;

  constructor(contenedor: HTMLElement) {
    this.lienzo = document.createElement('canvas');
    this.lienzo.className = 'lienzo';
    contenedor.appendChild(this.lienzo);
    this.escena = new Escena(this.lienzo);
    this.splats = new Splats(this.escena.scene);
    this.superficie = new Superficie(this.escena.scene);
    this.diente = new DienteEntero(this.escena.scene);
    this.bucle();
  }

  private readonly bucle = (): void => {
    if (this.liberado) return;
    // La escala de los splats depende del alto del lienzo y del `fov`, y los dos cambian
    // en vivo: al redimensionar y al aplicar una vista guardada.
    this.splats.sincroniza(this.lienzo.height || 1, this.escena.camera);
    this.diente.sincroniza(this.escena.camera, ...escalaDe(this.lienzo.height || 1, this.escena.camera));
    this.escena.dibuja();
    if (this.conLuz) this.apariencia.ordena(this.escena.renderer, this.escena.camera);
    this.fotograma = requestAnimationFrame(this.bucle);
  };

  /**
   * Suelta TODO: el bucle, el rasterizador de splats y sus workers, la geometría, el
   * destino del picking, los controles, el vigía del tamaño, el contexto WebGL y el
   * lienzo. Es la limpieza del efecto de React.
   *
   * ⚠️ El contexto se suelta DESPUÉS de que el `DropInViewer` termine de liberarse: su
   * `dispose` es asíncrono —espera a la ordenación en vuelo— y libera texturas de la GPU;
   * perder el contexto antes lo dejaría liberando contra un renderer muerto.
   */
  dispose(): Promise<void> {
    if (this.liberado) return Promise.resolve();
    this.liberado = true;
    this.generacion++;
    cancelAnimationFrame(this.fotograma);
    this.lienzo.remove();
    return this.apariencia.dispose().finally(() => {
      this.splats.dispose();
      this.superficie.dispose();
      this.diente.dispose();
      this.escena.dispose();
    });
  }

  /** Deja la escena vacía para abrir otra cosa. Lo que devuelve se le da a `carga`. */
  async vacia(): Promise<number> {
    const gen = ++this.generacion;
    this.huesoId = null;
    this.raicesId = null;
    this.conLuz = false;
    this.cajaMalla = null;
    this.superficie.limpia();
    this.diente.limpia();
    this.splats.limpia();
    await this.apariencia.limpia();
    return gen;
  }

  private sigueSiendo(gen: number): void {
    if (this.liberado || gen !== this.generacion) throw new VisorLiberado();
  }

  /**
   * Carga las capas de gaussianas que el contenedor declare.
   *
   * ⚠️ **Se elige por el sidecar, y el perfil se comprueba contra él.** Un `.ply` de 3DGS
   * de facto comparte nombres de columna con éste y no su semántica: allí `density` es
   * opacidad aprendida y las escalas van en logaritmo. Pintarlo con este shader daría una
   * imagen plausible y falsa, así que si el perfil no es el que se espera la capa se salta
   * **diciéndolo**.
   *
   * ⚠️ **La apariencia se busca PRIMERO dentro del glTF.** El contenedor la lleva como
   * primitiva `KHR_gaussian_splatting`, que es lo que el §5.1 pide: un visor glTF conforme
   * la dibuja sin saber nada de UOS. Sólo se cae al `.ply` suelto cuando no la trae.
   *
   * ⚠️ **De una visita cada vez.** Dos visitas dibujadas juntas parecen un cambio, y casi siempre
   * son dos escaneos sin alinear. Para verlas a la vez hacen falta dos visores. `gen` es lo que
   * devolvió `vacia`: si entre medias se pidió otra cosa, esta carga ya no pinta nada encima.
   */
  async carga(uos: UosLoader, gen: number): Promise<ResultadoCapas> {
    if (uos.visita === null && visitasDe(uos.manifiesto).length > 1) {
      throw new Error('el contenedor trae varias visitas y nunca se dibujan juntas: hay que pedir una');
    }
    const marcos = await marcosDe(uos), marco = marcos.escena;
    this.sigueSiendo(gen);
    /** El rasterizador no sabe mover gaussianas: una apariencia de otro marco saldría fuera de sitio. */
    const enSuMarco = (a: Asset): void => {
      if (a.frame !== marco) throw new Error(`su marco \`${a.frame}\` no es el de la escena, \`${marco}\``);
    };
    const avisos: string[] = [];
    let region: ColumnaGS | null = null;
    let apariencia: InfoApariencia | null = null;
    let hueso: InfoHueso | null = null;
    let escaner: InfoEscaner | null = null;
    let etiquetas: string | null = null;
    /** El compuesto CBCT + escáner, por si hace falta para las coronas o para las raíces. */
    let compuesto: CapaNumerada | null = null;
    /** Las coronas del escáner que había y no se pintaron, y por qué. */
    let escanerFallido: { id: string; motivo: string } | null = null;
    let compuestoDescartado: { id: string; motivo: string } | null = null;
    /** El primer GLB con triángulos en el marco de la escena: la superficie que midió el escáner. */
    let malla: Asset | null = null;
    let vertices: Float32Array = new Float32Array(0);
    // ⚠️ **Las raíces: la densidad MEDIDA del CBCT, separada del hueso por un modelo.** No se inventa
    // nada: la densidad y la posición son las medidas; lo que es Capa 3 es el corte, y la interfaz lo dice.
    let raices: InfoRaices | null = null;
    const raicesDe = (capa: CapaNumerada): void => {
      try {
        raices ??= this.pintaRaices(capa);
      } catch (e) {
        avisos.push(`${capa.id}: las raíces del CBCT no se pudieron separar: ` +
          (e instanceof Error ? e.message : String(e)));
      }
    };

    let deGlb = false;
    for (const escena of uos.de('mesh_gs_scene').filter(
      (a) => !a.external && a.media_type === 'model/gltf-binary')) {
      try {
        const glb = leeGlb(await uos.bytes(escena), true);
        this.sigueSiendo(gen);
        if (!malla && glb.primitivas.length && escena.frame === marco) {
          malla = escena;
          vertices = glb.posiciones;
          this.cajaMalla = new Box3().setFromArray(vertices);
        }
        if (glb.splats) {
          enSuMarco(escena);
          // ⚠️ `KHR_gaussian_splatting` transporta gaussianas; no tiene dónde decir que
          // `region_id` es inferencia con vocabulario ISO-3950. Eso lo dice el sidecar.
          const d = await uos.sidecar<DescriptorGS>(escena);
          let campo = campoDesdeSplats(glb.splats);
          const inferred = await leeEtiquetas(uos, escena, campo.n, glb.splats.posiciones);
          this.sigueSiendo(gen);
          if (inferred) campo = { ...campo, columnas: { ...campo.columnas,
            region_id: Float32Array.from(inferred.labels) } };
          compruebaApariencia(escena.id, campo);
          await this.apariencia.añade(escena.id, plyDesdeCampo(campo), UMBRAL_ALFA_255);
          this.sigueSiendo(gen);
          this.splats.añadeApariencia(
            escena.id, 'apariencia inferida (KHR_gaussian_splatting)', campo,
            { medida: false, nota: '', soloSeleccion: true },
          );
          // ⚠️ **Se anota DESPUÉS de pintarse, no antes.** Una apariencia declarada que no
          // llega a la pantalla no es apariencia: si se anotara antes, un fallo al pintarla
          // dejaría al visor creyendo que la hay y saltándose las coronas del escáner.
          deGlb = true;
          apariencia ??= { id: escena.id, rol: d?.role ?? 'apariencia (KHR_gaussian_splatting)',
            medida: d?.measured === true, nota: d?.note ?? '' };
          region ??= d?.columns?.find((c) => c.name === 'region_id') ?? null;
          if (inferred) {
            region = { name: 'region_id', measured: false,
              derived_from: inferred.meta.model?.name ?? inferred.asset.id,
              vocabulary: inferred.meta.encoding?.vocabulary ?? null };
            etiquetas = inferred.asset.id;
            avisos.push('Selección dental basada en segmentación inferida; las fronteras requieren revisión.');
          } else if (!glb.splats.regionId) avisos.push(
            `${escena.id}: apariencia sin etiquetas FDI; no permite aislar piezas.`);
        }
      } catch (e) {
        if (e instanceof VisorLiberado) throw e;
        avisos.push(
          `la capa \`KHR_gaussian_splatting\` de la escena no se pudo leer, se usa el ` +
            `\`.ply\` si viaja: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }

    for (const a of uos.de('mesh_gs_scene')) {
      // ⚠️ La autoridad sobre qué es cada asset es su SIDECAR, no un tipo MIME: el
      // manifiesto declara los `.ply` como `application/octet-stream`.
      if (a.media_type === 'model/gltf-binary') continue;
      const d = await uos.sidecar<DescriptorGS>(a);
      this.sigueSiendo(gen);
      if (!d?.profile) continue;
      const clase = clasificaCapa(d, uos.canonico);
      if (clase === null) {
        avisos.push(
          `${a.id}: perfil \`${d.profile}\`, que no es de los que este visor lee en un ` +
            `contenedor ${uos.manifiesto.uos_version} (\`uos-twin/1.0\`, ` +
            '`uos-twin-fitted/1.0`, `uos-gs-appearance/1.0`). No se pinta: sus columnas se ' +
            'llaman igual y no significan lo mismo.',
        );
        continue;
      }
      // Un compuesto CBCT + escáner que falle ANTES de llegar a ser `compuesto` tiene que
      // decirse igual: el contenedor sí trae esas gaussianas aunque no se pinten.
      const esCompuesto = clase.compuesto;
      try {
        let campo = leePly(await uos.bytes(a));
        const inferred = await leeEtiquetas(uos, a, campo.n);
        this.sigueSiendo(gen);
        if (inferred) campo = { ...campo, columnas: { ...campo.columnas,
          region_id: Float32Array.from(inferred.labels) } };
        const o = campo.comentarios['origin']?.split(/[\s,]+/).map(Number);
        const origen = o && o.length === 3 && o.every(Number.isFinite)
          ? [o[0]!, o[1]!, o[2]!] as [number, number, number]
          : undefined;
        if (clase.apariencia) {
          // El sidecar se lee IGUAL aunque la capa venga del glTF: es donde se declara que
          // `region_id` es inferencia y no medida.
          region ??= d.columns?.find((c) => c.name === 'region_id') ?? null;
          if (deGlb) continue;
          enSuMarco(a);
          compruebaApariencia(a.id, campo);
          await this.apariencia.añade(a.id, plyDesdeCampo(campo), UMBRAL_ALFA_255);
          this.sigueSiendo(gen);
          this.splats.añadeApariencia(a.id, d.role ?? a.id, campo, {
            origen,
            medida: d.measured === true,
            nota: d.note ?? '',
            // Invisible SIEMPRE: quien la dibuja es el rasterizador. Esta geometría existe
            // para la caja de encuadre y el pase de selección contra `region_id`.
            soloSeleccion: true,
          });
          // Anotada DESPUÉS de pintarse: ver el camino del glTF.
          apariencia ??= { id: a.id, rol: d.role ?? a.id, medida: d.measured === true,
            nota: d.note ?? '' };
          if (inferred) etiquetas ??= inferred.asset.id;
        } else {
          // ⚠️ **El campo se coloca con las registraciones DECLARADAS, o no se coloca.** Viaja
          // en el marco del CBCT y la apariencia en el del escáner: sin la matriz del
          // manifiesto el hueso aparece a centímetros de los dientes. El marco que declara
          // el asset manda sobre el comentario `origin` del PLY, que era el apaño de antes.
          const colocacion = coloca(uos.manifiesto, a.frame, marco);
          if (!colocacion) {
            const motivo = `su marco \`${a.frame}\` no conecta con el de la escena, \`${marco}\``;
            avisos.push(`${a.id}: ${motivo}, por ninguna registración declarada. No se dibuja: ` +
              'colocarlo a ojo sería inventar un alineamiento.');
            if (esCompuesto && compuesto === null) compuestoDescartado ??= { id: a.id, motivo };
            continue;
          }
          const numerada: CapaNumerada = { id: a.id, campo, colocacion, etiquetas: inferred
            ? { id: inferred.asset.id, modelo: inferred.meta.model?.name ?? null,
              vocabulario: inferred.meta.encoding?.vocabulary ?? null } : null };
          if (compuesto === null && esCompuesto) {
            // ⚠️ **Sólo el gemelo MEDIDO.** Las coronas se rotulan «forma medida del escáner»,
            // y eso sólo es verdad si el sidecar lo declara (`measured: true`) con un perfil
            // de medida. Un compuesto ajustado (`*-fitted`) trae escalas de un ajuste, y no se
            // pinta como si fueran del escáner.
            if (clase.medida) {
              compuesto = numerada;
            } else {
              compuestoDescartado ??= { id: a.id, motivo: `perfil \`${d.profile}\`` +
                (d.measured === true ? '' : ', sin `measured: true`') +
                ': no declara forma medida' };
            }
          }
          const esHueso = hueso === null && clase.hueso;
          const tema = TEMA_3D[this.tema];
          this.splats.añade(a.id, d.role ?? a.id, campo,
            esHueso ? tema.tonoHueso : TONOS[a.id] ?? [0.8, 0.8, 0.8], {
              origen: a.frame === uos.manifiesto.canonical_frame.id ? origen : undefined,
              matriz: colocacion.matriz,
              medida: d.measured === true,
              nota: d.note ?? '',
              ganancia: esHueso ? GANANCIA_HUESO : undefined,
              composicion: esHueso ? tema.hueso : 'emision',
              alFondo: esHueso,
            });
          if (esHueso) {
            const capa = this.splats.capas.find((c) => c.id === a.id)!;
            const cortes = await cortesDe(uos, a, campo);
            this.sigueSiendo(gen);
            // Encendido aunque la colocación sea PROVISIONAL (§6: automática y sin firmar): el
            // formato pide decirlo, no esconderlo, y se dice al lado.
            // Apagado si faltan cortes: sale como una persiana, y se dice por qué.
            const encendidaDeSalida = !cortes?.incompleto;
            hueso = { id: a.id, rol: d.role ?? a.id, medida: d.measured === true,
              marco: a.frame, colocacion, dibujadas: capa.dibujadas, total: capa.n, cortes,
              encendidaDeSalida };
            this.splats.enciende(a.id, encendidaDeSalida);
            this.huesoId = a.id;
            raicesDe(numerada);
          }
        }
      } catch (e) {
        if (e instanceof VisorLiberado) throw e;
        const motivo = e instanceof Error ? e.message : String(e);
        avisos.push(`${a.id}: ${motivo}`);
        if (esCompuesto && compuesto === null) compuestoDescartado ??= { id: a.id, motivo };
      }
    }

    // ⚠️ **Las coronas, por orden de preferencia.** Con apariencia, ya se pintaron con su
    // color real. Sin apariencia pero con compuesto, se pintan sus gaussianas de ESCÁNER:
    // forma medida, color de visualización. Si el contenedor no trae compuesto, las mismas
    // sacadas de la malla. Sin nada de eso, sólo queda el CBCT, y la interfaz lo dice.
    const coronas: CapaNumerada | null = apariencia ? null : compuesto
      ?? (!malla || compuestoDescartado ? null : { id: malla.id, campo: campoDeMalla(vertices),
        colocacion: coloca(uos.manifiesto, marco, marco)!, etiquetas: null });
    if (coronas) {
      try {
        escaner = await this.pintaEscaner(uos, coronas, malla, marco, gen);
        const { usada, delCompuesto, motivo } = escaner.numeracion;
        if (usada) {
          etiquetas = usada.id;
          region = { name: 'region_id', measured: false,
            derived_from: usada.modelo ?? usada.id, vocabulary: usada.vocabulario };
          avisos.push('Selección dental basada en segmentación inferida; las fronteras requieren revisión.');
        } else {
          avisos.push('Las coronas del escáner no se pueden aislar: ' + (motivo
            ?? (delCompuesto ? `${delCompuesto.id} no numera ninguna gaussiana del escáner`
              : 'ningún `derived_seg` las numera')) + '.');
        }
      } catch (e) {
        if (e instanceof VisorLiberado) throw e;
        const motivo = e instanceof Error ? e.message : String(e);
        escanerFallido = { id: coronas.id, motivo };
        avisos.push(`${coronas.id}: las gaussianas del escáner no se pudieron pintar: ${motivo}`);
      }
    } else if (apariencia === null && compuestoDescartado) {
      escanerFallido = compuestoDescartado;
      avisos.push(`${compuestoDescartado.id}: no se pintan sus gaussianas del escáner: ` +
        compuestoDescartado.motivo);
    }

    // Un contenedor antiguo puede numerar sólo el compuesto, que lleva esas mismas gaussianas del CBCT.
    if (compuesto?.campo.columnas['source_modality']) raicesDe(compuesto);

    // ⚠️ **La encía, oculta de salida si se puede separar.** Es lo que deja ver los dientes
    // solos dentro del cristal. El corte es la numeración (Capa 3): el código 0 es «sin
    // asignar», que es la encía y todo lo que el modelo no asignó. La interfaz lo dice.
    const encia = this.apariencia.separaEncia;
    if (encia) this.enciendeEncia(false);

    if (this.apariencia.sinAislar.length) avisos.push(
      `Las piezas ${[...this.apariencia.sinAislar].sort((a, b) => a - b).join(', ')} se dibujan ` +
      'con la encía y no se pueden aislar: no caben como escena propia en el rasterizador.');

    // ⚠️ Un fallo de los de arriba puede ser justo que se abrió otra cosa: sin esto, la superficie
    // de este caso se prepararía encima de la del nuevo.
    this.sigueSiendo(gen);
    // El grupo del rasterizador se cuelga DESPUÉS de cargar: se crea perezosamente y un
    // `.uos` sin apariencia no lo llega a instanciar.
    const gs = this.apariencia.grupo;
    if (gs && gs.parent !== this.escena.scene) this.escena.scene.add(gs);
    if (malla) {
      const { renderer, scene } = this.escena;
      this.superficie.prepara(uos, malla, apariencia?.id ?? null,
        // El shader se compila ya: si no, el primer clic se llevaría la espera.
        (m) => renderer.compile(m, this.escena.camera, scene));
    }
    return { marcos, avisos, region, apariencia, hueso, escaner, escanerFallido, raices, encia,
      etiquetas, malla: malla?.id ?? null };
  }

  /** Pinta las raíces del CBCT como capa de densidad aparte, si algo las numera. Ver `carga`. */
  private pintaRaices({ id: de, campo, colocacion, etiquetas }: CapaNumerada): InfoRaices | null {
    const region = campo.columnas['region_id'];
    if (!region || !etiquetas) return null;
    // En el compuesto van también las del escáner, que no son del CBCT. El campo no trae esa columna.
    const modalidad = campo.columnas['source_modality'];
    const idx: number[] = [];
    for (let i = 0; i < campo.n; i++) if (region[i]! > 0 && !modalidad?.[i]) idx.push(i);
    if (idx.length === 0) return null;
    const columnas: Record<string, Float32Array> = {};
    for (const k of ['x', 'y', 'z', 'density', 'scale_0'] as const) {
      const c = campo.columnas[k];
      if (c) columnas[k] = Float32Array.from(idx, (i) => c[i]!);
    }
    const sub: CampoPly = { n: idx.length, columnas, comentarios: {} };
    const id = `${de}#raices`;
    const t = TEMA_3D[this.tema];
    this.splats.añade(id, 'raíces del CBCT', sub, t.tonoRaiz, {
      matriz: colocacion.matriz, medida: true, ganancia: GANANCIA_RAIZ, composicion: t.raiz,
      nota: 'densidad medida del CBCT; el corte lo hace un modelo (Capa 3)',
      piezas: idx.map((i) => region[i]!),
    });
    this.splats.ponBrilloGris(t.brilloGris);
    this.splats.enciende(id, true);
    this.raicesId = id;
    const piezas = [...new Set(idx.map((i) => region[i]!))].sort((a, b) => a - b);
    return { id: de, de: etiquetas.id, modelo: etiquetas.modelo, n: idx.length, piezas };
  }

  /**
   * Pinta las gaussianas de escáner de `capa`, que es el compuesto o sale de la malla, con el MISMO
   * rasterizador que la apariencia: son splats elípticos con escala y rotación, y el escáner es
   * superficie opaca, que es lo que ese rasterizador compone bien. La geometría para la selección va
   * a `Splats`, invisible, igual que con la apariencia. `leida` es la malla que `carga` pudo leer.
   */
  private async pintaEscaner(
    uos: UosLoader,
    capa: CapaNumerada,
    leida: Asset | null,
    marco: string,
    gen: number,
  ): Promise<InfoEscaner> {
    const { id, campo, colocacion } = capa;
    const idx = indicesDelEscaner(campo);
    if (idx.length === 0) throw new Error('el compuesto no trae gaussianas con `source_modality = 1`');

    // ⚠️ **La malla del escáner indexa dos cosas que sirven a estas gaussianas** si, y sólo
    // si, sus vértices SON ellas: sus normales (el relieve) y, si el compuesto no numera el
    // escáner, su `derived_seg`. La correspondencia se mide aquí.
    let normales: Float32Array | null = null;
    let relieve: InfoEscaner['relieve'] = { sinRelieve: 'el contenedor no trae la malla del escáner' };
    let posMalla: Float32Array | null = null;
    let correspondencia: string | null = 'el contenedor no trae la malla del escáner';
    const malla = leida ?? uos.de('mesh_gs_scene').find((a) => !a.external
      && a.media_type === 'model/gltf-binary' && a.frame === marco);
    if (malla) {
      // ⚠️ La malla es OPCIONAL para las coronas: si no se puede leer, se pierden el relieve
      // y la numeración por malla, no las coronas, que no necesitan nada de ella.
      try {
        const bytes = await uos.bytes(malla);
        this.sigueSiendo(gen);
        const pos = posicionesEnCanonico(campo, idx, colocacion.matriz);
        posMalla = leeGlb(bytes).posiciones;
        correspondencia = motivoSinCorrespondencia(pos, posMalla);
        const leidas = leeNormalesGlb(bytes);
        const sinNormales = motivoSinNormales(pos, posMalla, leidas);
        if (sinNormales) relieve = { sinRelieve: sinNormales };
        else { normales = leidas; relieve = { de: malla.id }; }
      } catch (e) {
        if (e instanceof VisorLiberado) throw e;
        const m = `la malla \`${malla.id}\` no se pudo leer: ` +
          (e instanceof Error ? e.message : String(e));
        posMalla = null; normales = null;
        correspondencia = m; relieve = { sinRelieve: m };
      }
    }

    // La numeración: primero la del compuesto, contada por modalidad; si no numera el
    // escáner, la de la malla, sólo con la correspondencia medida.
    const region = campo.columnas['region_id'];
    let delCompuesto: NumeracionEscaner['delCompuesto'] = null;
    if (capa.etiquetas && region) {
      const deEscaner = cuentaConPieza(region, idx);
      delCompuesto = { id: capa.etiquetas.id, escaner: deEscaner,
        resto: cuentaConPieza(region) - deEscaner };
    }
    let usada: NumeracionEscaner['usada'] = null;
    let motivo: string | null = null;
    // ⚠️ **Las etiquetas de las coronas son SÓLO las del `derived_seg` elegido.** Una columna
    // `region_id` que el compuesto trajera por su cuenta, sin sidecar que diga qué modelo la
    // produjo, no se usa: haría seleccionables unas coronas cuya numeración nadie declara.
    let numeracionElegida: ArrayLike<number> | null = null;
    if (capa.etiquetas && region && delCompuesto && delCompuesto.escaner > 0) {
      numeracionElegida = Array.from(idx, (i) => region[i]!);
      usada = { id: capa.etiquetas.id, modelo: capa.etiquetas.modelo,
        vocabulario: capa.etiquetas.vocabulario, via: 'compuesto', malla: null,
        conPieza: delCompuesto.escaner };
    } else if (malla && posMalla && correspondencia === null) {
      try {
        // `leeEtiquetas` exige el mismo marco y los hashes, y comprueba el orden contra el
        // sha de posiciones que declare el sidecar.
        const r = await leeEtiquetas(uos, malla, posMalla.length / 3, posMalla);
        this.sigueSiendo(gen);
        if (!r) motivo = `ningún \`derived_seg\` numera \`${malla.id}\``;
        else {
          const conPieza = cuentaConPieza(Float32Array.from(r.labels));
          if (conPieza === 0) motivo = `${r.asset.id} no numera ningún vértice`;
          else {
            numeracionElegida = r.labels;
            usada = { id: r.asset.id, modelo: r.meta.model?.name ?? null,
              vocabulario: r.meta.encoding?.vocabulary ?? null, via: 'malla', malla: malla.id,
              conPieza };
          }
        }
      } catch (e) {
        if (e instanceof VisorLiberado) throw e;
        motivo = `la numeración de \`${malla.id}\` no se pudo unir: ` +
          (e instanceof Error ? e.message : String(e));
      }
    } else if (correspondencia !== null) {
      motivo = `la numeración de la malla no se puede unir: ${correspondencia}`;
    }

    const { campo: escaner, espaciado, infladas, sigmaMinima } =
      campoDelEscaner(campo, idx, colocacion.matriz, normales, numeracionElegida);
    const dibujada = `${id}#escaner`;
    await this.apariencia.añade(dibujada, plyDesdeCampo(escaner), UMBRAL_ALFA_255);
    this.sigueSiendo(gen);
    this.splats.añadeApariencia(dibujada, 'gaussianas del escáner', escaner, {
      medida: true, nota: 'forma medida del escáner; color de visualización', soloSeleccion: true,
    });
    return { id, n: idx.length, colocacion, relieve, espaciado, infladas, sigmaMinima,
      numeracion: { delCompuesto, usada, motivo } };
  }

  /** El tema de la interfaz llega también a la escena: el fondo 3D cambia con él. */
  ponTema(tema: Tema): void {
    this.tema = tema;
    const t = TEMA_3D[tema];
    this.escena.ponFondo(t.centro, t.borde);
    this.apariencia.ponBrilloGris(t.brilloGris);
    this.superficie.ponBrilloGris(t.brilloGris);
    this.splats.ponBrilloGris(t.brilloGris);
    if (this.huesoId) this.splats.ponComposicion(t.hueso, t.tonoHueso, this.huesoId);
    if (this.raicesId) this.splats.ponComposicion(t.raiz, t.tonoRaiz, this.raicesId);
  }

  /** Enciende o apaga la capa de hueso. */
  enciendeHueso(si: boolean): void {
    if (this.huesoId) this.splats.enciende(this.huesoId, si);
  }

  /** Enciende o apaga las raíces del CBCT. */
  enciendeRaices(si: boolean): void {
    if (this.raicesId) this.splats.enciende(this.raicesId, si);
  }

  /** Enciende o apaga la encía: las gaussianas de código 0 y los vértices de código 0. */
  enciendeEncia(si: boolean): void {
    this.splats.encia = si;
    this.apariencia.enciendeEncia(si);
    this.superficie.enciendeEncia(si);
  }

  /** Cuando la superficie con luz se pueda enseñar, y de dónde sale. Ver `Superficie.espera`. */
  luzLista(): Promise<InfoSuperficie> {
    return this.superficie.espera();
  }

  /**
   * Cambia las coronas y la encía entre sus gaussianas y la superficie del escaneo con luz. Las
   * raíces y el hueso son gaussianas del CBCT en los dos modos.
   *
   * La cámara, la pieza elegida y las capas no se tocan: las dos las llevan puestas a la vez.
   */
  ponLuz(si: boolean): void {
    this.conLuz = this.superficie.enseña(si);
    const gs = this.apariencia.grupo;
    if (gs) gs.visible = !this.conLuz;
  }

  /** La caja de la apariencia, o la de la primera capa si no la hay. Sin ninguna, la de la malla. */
  get caja(): Box3 | null {
    const cual = this.splats.apariencia?.id ?? this.splats.capas[0]?.id;
    return cual ? this.splats.caja(cual) : this.cajaMalla;
  }

  encuadra(): void {
    const { caja } = this;
    if (caja) this.escena.encuadraCaja(caja);
  }

  /**
   * Enciende una pieza y apaga el resto. `null` las devuelve todas.
   *
   * A todos: `splats` guarda el estado y apaga las demás raíces; `apariencia` es quien de verdad
   * se ve, y aísla la pieza apagando las demás escenas; y `diente` enseña la suya entera, también
   * con la capa de raíces quitada.
   */
  resalta(fdi: number | null): void {
    this.splats.resalta(fdi);
    this.apariencia.resalta(fdi);
    this.superficie.resalta(fdi);
    this.diente.pon(fdi === null || !this.raicesId ? null : this.splats.piezaDe(this.raicesId, fdi));
  }

  /** El centro de una pieza en el marco de la escena, o `null` si nada de lo dibujado la numera. */
  centroDe(fdi: number): Vector3 | null {
    return this.splats.centroDe(fdi);
  }

  /** El de la pieza entera, raíz incluida, que es lo que se ve al elegirla. `null` si el CBCT no la trae. */
  centroEntero(fdi: number): Vector3 | null {
    return this.raicesId ? this.splats.centroDe(fdi, this.raicesId) : null;
  }

  /**
   * Picking semántico (§11.3) SOBRE LAS GAUSSIANAS, en coordenadas de cliente.
   *
   * El spec lo define contra los vértices de `scene.glb`, que no todos los casos traen: aquí se
   * resuelve con un pase de selección contra `region_id`, también mientras se ve la superficie
   * con luz. Ver `Splats.piezaEn`.
   */
  piezaEn(clientX: number, clientY: number): number | null {
    const r = this.lienzo.getBoundingClientRect();
    // A píxeles del buffer de dibujo: el lienzo tiene `pixelRatio` y el destino de 1x1 se
    // recorta sobre esa rejilla, no sobre la de CSS.
    const k = this.lienzo.width / Math.max(r.width, 1);
    const fdi = this.splats.piezaEn(
      this.escena.renderer, this.escena.camera,
      Math.round((clientX - r.left) * k), Math.round((clientY - r.top) * k),
      this.lienzo.width, this.lienzo.height,
    );
    // Una pieza fundida con la encía (tope de escenas del rasterizador) se dibuja pero no se
    // puede aislar: ofrecerla sería encender la encía entera.
    return fdi !== null && this.apariencia.sinAislar.includes(fdi) ? null : fdi;
  }
}

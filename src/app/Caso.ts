/**
 * Abrir un `.uos` y dejar lo que la interfaz necesita como DATOS, no como HTML.
 *
 * ⚠️ **Es lo que hacía `abre()` en el `main.ts` de antes, separado de cómo se pinta.** Antes
 * el mismo bucle leía el manifiesto y escribía `innerHTML`; ahora lee y devuelve, y React
 * pinta. El orden de lectura y lo que se comprueba no cambian: se cargan las capas, se
 * aplica la primera vista guardada, se lee la capa clínica si viaja, y lo que falle al
 * pintar se acumula junto a los reparos del loader.
 */

import type { CapaClinica, Pieza } from '../uos/Clinico';
import { leeClinico, porPieza } from '../uos/Clinico';
import { EXTENSIONES_CONOCIDAS, type Lectura } from '../uos/Identificadores';
import { leeInferencias, type InferenciaClinica } from '../uos/Inferencia';
import type { Manifiesto } from '../uos/Manifest';
import { BlobReader } from '../uos/Reader';
import { UosLoader, type Reparo } from '../uos/UosLoader';
import { colocaEnCanonico, type Colocacion } from './Marcos';
import { leeSegmentaciones, type Margen, type FronteraPieza, type Segmentacion } from './Segmentacion';
import type { InfoApariencia, InfoEscaner, InfoHueso, InfoRaices, Visor } from './Visor';

export interface VistaJSON {
  id: string;
  label: string;
  visit: string;
  camera: { position: number[]; target: number[]; up: number[]; fov?: number };
}

/** Lo que el registro de fidelidad declara de un asset. Declaración del emisor, no prueba. */
export interface FidelidadAsset {
  readonly id: string;
  readonly origen: string;
  readonly fuentes: string;
  readonly historiaDeclarada: boolean;
  readonly perdidas: number;
  readonly repetibilidad: string;
}

/** Con qué versión y qué extensiones viene el contenedor, y cómo lo ha leído este visor. */
export interface Formato {
  readonly version: string;
  readonly lectura: Lectura;
  readonly extensiones: readonly {
    readonly nombre: string;
    readonly version: string | null;
    readonly leida: boolean;
  }[];
  /** Nombres antiguos que se leyeron con el de la 0.4: `[como venía, nombre 0.4]`. */
  readonly traducciones: readonly (readonly [string, string])[];
}

/** El CBCT que declara el contenedor, y cómo se llega a él desde la escena. */
export interface VolumenCaso {
  readonly id: string;
  readonly marco: string;
  /** Cuántos cortes declara, uno a uno. */
  readonly cortes: number;
  /** No viaja dentro: sólo se puede ver si alguien abre su carpeta. */
  readonly externo: boolean;
  /** `null` si ninguna registración declarada une su marco con el canónico. */
  readonly colocacion: Colocacion | null;
}

export interface Caso {
  /** El propio fichero: el lector de cortes lo vuelve a abrir en su Worker. */
  readonly fichero: File;
  readonly uos: UosLoader;
  readonly manifiesto: Manifiesto;
  readonly formato: Formato;
  readonly vistas: readonly VistaJSON[];
  /**
   * Las vistas POR PIEZA, plegadas en su diente del odontograma: la del 24 se busca en el
   * 24, no en una lista de dieciocho botones donde catorce dicen «Pieza NN».
   */
  readonly vistaDePieza: ReadonlyMap<number, VistaJSON>;
  /** Las que NO son de una pieza: oclusal, frontal, vestibulares. Van siempre a la vista. */
  readonly generales: readonly VistaJSON[];
  readonly reparos: readonly Reparo[];
  readonly clinico: CapaClinica | null;
  readonly piezas: ReadonlyMap<string, Pieza>;
  /** Lo clínico que propuso un modelo. Capa 3, y nunca mezclado con `piezas`. */
  readonly inferencias: readonly InferenciaClinica[];
  /** Las piezas que se pueden seleccionar: las que SE DIBUJAN con `region_id`. */
  readonly segmentadas: readonly number[];
  readonly segmentador: string;
  readonly hayEtiquetas: boolean;
  readonly fidelidad: readonly FidelidadAsset[] | null;
  /** La capa de apariencia que se dibuja, con lo que su sidecar dice de ella. */
  readonly apariencia: InfoApariencia | null;
  /** El campo del CBCT que se dibuja como hueso, y con qué registraciones se colocó. */
  readonly hueso: InfoHueso | null;
  /** Las coronas desde el escáner del compuesto, cuando no hay apariencia. */
  readonly escaner: InfoEscaner | null;
  /** Un compuesto con gaussianas del escáner que no se pintaron, y por qué. */
  readonly escanerFallido: { readonly id: string; readonly motivo: string } | null;
  /** Las raíces del CBCT separadas por el `derived_seg` del compuesto, o `null`. */
  readonly raices: InfoRaices | null;
  /** Si la encía se puede ocultar (va en escenas propias). Sale oculta. */
  readonly encia: boolean;
  /** Piezas fundidas con la encía por el tope de escenas: se dibujan con ella. */
  readonly sinAislar: readonly number[];
  /** El `derived_seg` que da la selección y el odontograma, o `null`. */
  readonly etiquetas: string | null;
  readonly volumen: VolumenCaso | null;
  /** Lo que declara cada segmentación de `derived/`. Ver `Segmentacion.ts`. */
  readonly segmentaciones: readonly Segmentacion[];
  /** De qué segmentación sale el criterio de frontera por pieza, si alguna lo declara. */
  readonly frontera: { readonly id: string; readonly piezas: ReadonlyMap<number, FronteraPieza> } | null;
  /** De qué segmentación sale el margen gingival, si alguna lo ejecutó. */
  readonly margen: { readonly id: string; readonly margen: Margen } | null;
}

export async function abreCaso(fichero: File, visor: Visor): Promise<Caso> {
  await visor.vacia();
  const uos = await UosLoader.abrir(new BlobReader(fichero));
  const vistas = await uos.vistas<VistaJSON>();

  // ⚠️ **Las capas GAUSSIANAS son lo único que se dibuja, y son EL MODELO.** El contenedor
  // lleva sólo el campo gaussiano y el manifiesto —el escaneo original viaja fuera,
  // nombrado por su sha256—, así que no hay malla que enseñar mientras.
  const { avisos, region, apariencia, hueso, escaner, escanerFallido, raices, encia, etiquetas } =
    await visor.carga(uos);

  if (vistas[0]) visor.escena.aplicaVista(vistas[0].camera);
  else visor.encuadra();

  // La capa clínica, si el contenedor la trae. ⚠️ Es una extensión, no el núcleo: un `.uos`
  // de otro emisor puede no traerla y tiene que abrirse igual.
  const docClinico = uos
    .de('document')
    .find((a) => a.uri.startsWith('clinical/') && a.media_type === 'application/json');
  let clinico: CapaClinica | null = null;
  let piezas = new Map<string, Pieza>();
  if (docClinico) {
    try {
      clinico = leeClinico(
        JSON.parse(new TextDecoder().decode(await uos.bytes(docClinico))), uos.canonico);
      piezas = porPieza(clinico);
    } catch (e) {
      avisos.push(`No se pudo interpretar la capa clínica: ${String(e)}`);
    }
  }
  const { inferencias, fallos } = await leeInferencias(uos);
  avisos.push(...fallos);
  const volumen = volumenDe(uos, avisos);

  // `reparos` del loader es de sólo lectura a propósito —es lo que el contenedor
  // incumple—, así que lo que falle AL PINTAR se acumula aparte y se muestra junto.
  const reparos: Reparo[] = [...uos.reparos, ...avisos.map((t) => ({ grave: false, texto: t }))];

  let fidelidad: FidelidadAsset[] | null = null;
  const asset = uos.porPrioridad.find((a) => a.id === 'asset.fidelity_provenance');
  if (asset) {
    try {
      const audit = JSON.parse(new TextDecoder().decode(await uos.bytes(asset))) as {
        assets?: Record<string, { origin?: string; source_status?: string;
          prior_history_unknown?: boolean; introduced_losses?: unknown[];
          inherited_losses?: unknown[]; process?: { repeatability?: { state?: string } } }>;
      };
      fidelidad = Object.entries(audit.assets ?? {}).map(([id, a]) => ({
        id,
        origen: a.origin ?? 'unknown',
        fuentes: a.source_status ?? 'unresolved',
        historiaDeclarada: a.prior_history_unknown === false,
        perdidas: (a.introduced_losses?.length ?? 0) + (a.inherited_losses?.length ?? 0),
        repetibilidad: a.process?.repeatability?.state ?? 'unknown',
      }));
    } catch (e) {
      reparos.push({ grave: false, texto: `Fidelidad no interpretable: ${String(e)}` });
    }
  }

  let segmentaciones: Segmentacion[] = [];
  try {
    segmentaciones = await leeSegmentaciones(uos);
  } catch (e) {
    reparos.push({ grave: false, texto: `Sidecar de segmentación no interpretable: ${String(e)}` });
  }
  // ⚠️ **La frontera y el margen, primero de la segmentación que NUMERA lo que se ve.** Si
  // ella no los declara, de la que sí lo haga —es lo que pasa cuando la apariencia hereda la
  // numeración del modelo del escáner, que es quien mide recortes y margen—, y la interfaz
  // nombra SIEMPRE de qué `derived_seg` salen: nunca quedan atribuidos al que numera.
  const numeradora = segmentaciones.find((s) => s.id === etiquetas) ?? null;
  const conFrontera = numeradora?.frontera ? numeradora : segmentaciones.find((s) => s.frontera);
  const conMargen = numeradora?.margen ? numeradora : segmentaciones.find((s) => s.margen);

  const vistaDePieza = new Map<number, VistaJSON>();
  for (const v of vistas) {
    const n = /^view\.pieza_(\d+)$/.exec(v.id);
    if (n) vistaDePieza.set(Number(n[1]), v);
  }
  const generales = vistas.filter(
    (v) => !vistaDePieza.has(Number(/\d+$/.exec(v.id)?.[0] ?? -1)));

  // Si el contenedor no trae `region_id`, no hay selección y la interfaz no promete una
  // que no existe.
  const capaFdi = visor.splats.capas.find((c) => c.conFdi && c.conPieza > 0) ?? null;

  return {
    fichero,
    uos,
    manifiesto: uos.manifiesto,
    // ⚠️ Al final: las traducciones se apuntan según se leen los sidecars.
    formato: {
      version: uos.manifiesto.uos_version,
      lectura: uos.lectura,
      extensiones: (uos.manifiesto.extensions_used ?? []).map((nombre) => ({
        nombre,
        version: uos.manifiesto.extensions?.[nombre]?.version ?? null,
        leida: EXTENSIONES_CONOCIDAS.has(uos.canonico(nombre)),
      })),
      traducciones: uos.traducciones,
    },
    vistas,
    vistaDePieza,
    generales,
    reparos,
    clinico,
    piezas,
    inferencias,
    // Sin las fundidas con la encía: se dibujan, pero no se pueden aislar.
    segmentadas: (capaFdi?.piezas ?? []).filter((f) => !visor.apariencia.sinAislar.includes(f)),
    // ⚠️ **La autoridad es la columna, no `derived/`.** Lo que decide si se puede
    // seleccionar algo es que haya una capa dibujada con `region_id`.
    // Y quien la numera es lo que dice la columna o, si las etiquetas viajan aparte, el modelo
    // que declara su `derived_seg`.
    segmentador: region?.derived_from ?? numeradora?.modelo ?? '',
    hayEtiquetas: visor.splats.hayFdi,
    fidelidad,
    apariencia,
    hueso,
    escaner,
    escanerFallido,
    raices,
    encia,
    sinAislar: [...visor.apariencia.sinAislar].sort((a, b) => a - b),
    etiquetas,
    volumen,
    segmentaciones,
    frontera: conFrontera?.frontera ? { id: conFrontera.id, piezas: conFrontera.frontera } : null,
    margen: conMargen?.margen ? { id: conMargen.id, margen: conMargen.margen } : null,
  };
}

function volumenDe(uos: UosLoader, avisos: string[]): VolumenCaso | null {
  const v = uos.de('volume')[0];
  if (!v) return null;
  let colocacion: Colocacion | null = null;
  try {
    colocacion = colocaEnCanonico(uos.manifiesto, v.frame);
  } catch (e) {
    avisos.push(`${v.id}: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { id: v.id, marco: v.frame, cortes: v.parts?.length ?? 0, externo: v.external === true,
    colocacion };
}

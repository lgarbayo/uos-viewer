/**
 * Abrir un `.uos` y dejar lo que la interfaz necesita como DATOS, no como HTML.
 *
 * ⚠️ **Es lo que hacía `abre()` en el `main.ts` de antes, separado de cómo se pinta.** Antes
 * el mismo bucle leía el manifiesto y escribía `innerHTML`; ahora lee y devuelve, y React
 * pinta. El orden de lectura y lo que se comprueba no cambian: se cargan las capas, se
 * aplica la primera vista guardada, se lee la capa clínica si viaja, y lo que falle al
 * pintar se acumula junto a los reparos del loader.
 */

import { Vector3, type Box3 } from 'three';

import type { CapaClinica, Pieza } from '../uos/Clinico';
import { leeClinico, porPieza } from '../uos/Clinico';
import { leeFicha, reparosDeFicha, RUTA_FICHA, type FichaLeida } from '../uos/FichaCaso';
import { EXTENSIONES_CONOCIDAS, type Lectura } from '../uos/Identificadores';
import { leeInferencias, type InferenciaClinica } from '../uos/Inferencia';
import type { Manifiesto, Visita } from '../uos/Manifest';
import type { Reparo, UosLoader } from '../uos/UosLoader';
import { visitasDe } from '../uos/Visitas';
import { densidadDe, type Densidad, type DescriptorGS } from './Capas';
import { FOV_GRADOS, type Camara } from './Escena';
import { coloca, mueveCamara, type Colocacion, type MarcosDeVisita } from './Marcos';
import { leeSegmentaciones, type Margen, type FronteraPieza, type Segmentacion } from './Segmentacion';
import type { InfoApariencia, InfoEscaner, InfoHueso, InfoRaices, Visor } from './Visor';

/** Un contenedor abierto y cuál de sus visitas se enseña. */
export interface Abierto {
  readonly fichero: File;
  readonly uos: UosLoader;
  /** `null` sólo si el manifiesto no declara ninguna. */
  readonly visita: Visita | null;
}

export interface VistaJSON {
  readonly id: string;
  readonly label: string;
  readonly visit: string;
  readonly camera: Camara;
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
  /** `null` si ninguna registración declarada une su marco con el de la escena. */
  readonly colocacion: Colocacion | null;
}

/** Lo que se enseña de UNA visita. */
export interface Caso extends Abierto {
  /** El contenedor, dando sólo lo de esta visita. `uos` lo da entero. */
  readonly deVisita: UosLoader;
  /** El de la escena es también el de las cámaras de `vistas`, y al que se lleva el CBCT. */
  readonly marcos: MarcosDeVisita;
  readonly manifiesto: Manifiesto;
  readonly formato: Formato;
  readonly vistas: readonly VistaJSON[];
  /**
   * Las vistas POR PIEZA, plegadas en su diente del odontograma: la del 24 se busca en el
   * 24, no en una lista de dieciocho botones donde catorce dicen «Pieza NN». Ver `entreVecinas`.
   */
  readonly vistaDePieza: ReadonlyMap<number, VistaJSON>;
  /** Las que NO son de una pieza: oclusal, frontal, vestibulares. Van siempre a la vista. */
  readonly generales: readonly VistaJSON[];
  readonly reparos: readonly Reparo[];
  readonly clinico: CapaClinica | null;
  readonly piezas: ReadonlyMap<string, Pieza>;
  /** Lo clínico que propuso un modelo. Capa 3, y nunca mezclado con `piezas`. */
  readonly inferencias: readonly InferenciaClinica[];
  /** La ficha que rellenó una persona, o `null` si el contenedor no la trae. Es una por contenedor. */
  readonly ficha: FichaLeida | null;
  /** Las piezas que se pueden seleccionar: las que SE DIBUJAN con `region_id`. */
  readonly segmentadas: readonly number[];
  readonly segmentador: string;
  readonly hayEtiquetas: boolean;
  readonly fidelidad: readonly FidelidadAsset[] | null;
  /** La capa de apariencia que se dibuja, con lo que su sidecar dice de ella. */
  readonly apariencia: InfoApariencia | null;
  /** El campo del CBCT que se dibuja como hueso, y con qué registraciones se colocó. */
  readonly hueso: InfoHueso | null;
  /** Las coronas desde el escáner, sea del compuesto o de su malla, cuando no hay apariencia. */
  readonly escaner: InfoEscaner | null;
  /** El compuesto o la malla cuyas gaussianas del escáner no se pudieron pintar, y por qué. */
  readonly escanerFallido: { readonly id: string; readonly motivo: string } | null;
  /** Las raíces del CBCT, separadas del hueso por las etiquetas de su campo, o `null`. */
  readonly raices: InfoRaices | null;
  /** Si la encía se puede ocultar (va en escenas propias). Sale oculta. */
  readonly encia: boolean;
  /** Piezas fundidas con la encía por el tope de escenas: se dibujan con ella. */
  readonly sinAislar: readonly number[];
  /** El `derived_seg` que da la selección y el odontograma, o `null`. */
  readonly etiquetas: string | null;
  /** La malla del escaneo que se puede enseñar con luz, o `null` si no viaja. */
  readonly malla: string | null;
  /** Cómo se lee la densidad de cada capa que la lleva, por su id. De todas las visitas. */
  readonly densidades: ReadonlyMap<string, Densidad>;
  readonly volumen: VolumenCaso | null;
  /** Lo que declara cada segmentación de `derived/`. Ver `Segmentacion.ts`. */
  readonly segmentaciones: readonly Segmentacion[];
  /** De qué segmentación sale el criterio de frontera por pieza, si alguna lo declara. */
  readonly frontera: { readonly id: string; readonly piezas: ReadonlyMap<number, FronteraPieza> } | null;
  /** De qué segmentación sale el margen gingival, si alguna lo ejecutó. */
  readonly margen: { readonly id: string; readonly margen: Margen } | null;
}

export async function abreCaso(abierto: Abierto, visor: Visor): Promise<Caso> {
  const { uos: entero, visita } = abierto;
  const gen = await visor.vacia();
  // Con una sola visita no se filtra: un asset que la nombre mal se sigue enseñando, como siempre.
  const uos = visita && visitasDe(entero.manifiesto).length > 1 ? entero.deVisita(visita.id) : entero;

  // ⚠️ **Las capas GAUSSIANAS son EL MODELO, y lo que se ve al abrir.** La malla del escaneo,
  // si viaja, se prepara por detrás y sólo se enseña cuando alguien la pide. Ver `Superficie`.
  const { marcos, avisos, region, apariencia, hueso, escaner, escanerFallido, raices, encia,
    etiquetas, malla } = await visor.carga(uos, gen);

  const vistas = await vistasDe(uos, marcos.escena, visor.caja);
  if (vistas[0]) visor.escena.aplicaVista(vistas[0].camera);
  else visor.encuadra();

  // La capa clínica, si el contenedor la trae. ⚠️ Es una extensión, no el núcleo: un `.uos`
  // de otro emisor puede no traerla y tiene que abrirse igual.
  const docClinico = uos
    .de('document')
    .find((a) => a.uri.startsWith('clinical/') && a.uri !== RUTA_FICHA && a.media_type === 'application/json');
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
  const ficha = await leeFicha(entero);
  const volumen = volumenDe(uos, marcos.escena, avisos);

  // `reparos` del loader es de sólo lectura a propósito —es lo que el contenedor
  // incumple—, así que lo que falle AL PINTAR se acumula aparte y se muestra junto.
  const reparos: Reparo[] = [...uos.reparos, ...avisos.map((t) => ({ grave: false, texto: t })),
    ...(ficha ? reparosDeFicha(ficha, uos.manifiesto) : [])];

  let fidelidad: FidelidadAsset[] | null = null;
  const asset = entero.porPrioridad.find((a) => a.id === 'asset.fidelity_provenance');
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

  const densidades = new Map<string, Densidad>();
  for (const a of entero.de('mesh_gs_scene')) {
    const d = await entero.sidecar<DescriptorGS>(a).catch(() => null), suya = d && densidadDe(d, entero.canonico);
    if (!suya) continue;
    densidades.set(a.id, suya);
    if (suya.contradice !== null) reparos.push({ grave: false, texto: `${a.id}: su descriptor dice que la densidad ` +
      `se lee como \`${suya.contradice}\`, y con el perfil \`${d!.profile}\` se lee como \`${suya.lectura}\`` });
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

  // La convención del spec es `view.pieza_24`. En la segunda visita de un contenedor ese id ya
  // está cogido, y no hay convención para el suyo: se acepta con lo que lleve delante o detrás.
  const vistaDePieza = new Map<number, VistaJSON>();
  const generales: VistaJSON[] = [];
  for (const v of vistas) {
    const fdi = Number(/pieza_(\d\d)(?!\d)/.exec(v.id)?.[1]);
    if (fdi && !vistaDePieza.has(fdi)) {
      vistaDePieza.set(fdi, { ...v, camera: entreVecinas(v.camera, visor.centroEntero(fdi)) });
    } else generales.push(v);
  }

  // Si el contenedor no trae `region_id`, no hay selección y la interfaz no promete una
  // que no existe.
  const capaFdi = visor.splats.capas.find((c) => c.conFdi && c.conPieza > 0) ?? null;

  return {
    ...abierto,
    deVisita: uos,
    marcos,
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
    ficha,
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
    malla,
    densidades,
    volumen,
    segmentaciones,
    frontera: conFrontera?.frontera ? { id: conFrontera.id, piezas: conFrontera.frontera } : null,
    margen: conMargen?.margen ? { id: conMargen.id, margen: conMargen.margen } : null,
  };
}

/**
 * Lo menos que abarca de alto la vista de una pieza, en mm.
 *
 * ⚠️ El emisor la encuadra al ras del diente: de 11 a 21 mm en los casos de prueba. Así de cerca cada
 * gaussiana ocupa decenas de píxeles y el diente sale borroso. A 40 mm se ve nítido y entre sus vecinos.
 */
const ALTO_PIEZA = 40;

/**
 * La cámara guardada de una pieza, más atrás si se pega demasiado. Mira lo mismo y desde el mismo lado.
 *
 * `entera`: el centro de la pieza con su raíz, si se va a ver. El emisor mira a la corona, y la punta se
 * saldría de la pantalla: la cámara sube o baja hasta él.
 */
export function entreVecinas(c: Camara, entera: Vector3 | null = null): Camara {
  const mira = new Vector3().fromArray(c.target), atras = new Vector3().fromArray(c.position).sub(mira);
  const arriba = new Vector3().fromArray(c.up).normalize();
  if (entera) mira.addScaledVector(arriba, entera.clone().sub(mira).dot(arriba));
  const minima = ALTO_PIEZA / 2 / Math.tan((c.fov ?? FOV_GRADOS) * Math.PI / 360);
  return { ...c, target: mira.toArray(),
    position: mira.add(atras.setLength(Math.max(atras.length(), minima))).toArray() };
}

/**
 * Las vistas guardadas de lo que da `uos`, con sus cámaras en el marco de la escena.
 *
 * El spec las escribe en el canónico (§7). ⚠️ Si la visita no conecta con él, su cámara no puede
 * estar ahí: no enseñaría nada de esa visita. Se lee entonces en el marco de la escena, tal como
 * viene, y sólo vale si mira a algo que esté dibujado (`caja`).
 */
export async function vistasDe(
  uos: UosLoader, marco: string, caja: Box3 | null,
): Promise<VistaJSON[]> {
  const suyas = (await uos.vistas<VistaJSON>())
    .filter((v) => uos.visita === null || v.visit === uos.visita);
  const c = coloca(uos.manifiesto, uos.manifiesto.canonical_frame.id, marco);
  if (!c) return suyas.filter((v) => caja?.containsPoint(new Vector3().fromArray(v.camera.target)));
  return c.pasos.length ? suyas.map((v) => ({ ...v, camera: mueveCamara(v.camera, c) })) : suyas;
}

function volumenDe(uos: UosLoader, marco: string, avisos: string[]): VolumenCaso | null {
  const v = uos.de('volume')[0];
  if (!v) return null;
  let colocacion: Colocacion | null = null;
  try {
    colocacion = coloca(uos.manifiesto, v.frame, marco);
  } catch (e) {
    avisos.push(`${v.id}: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { id: v.id, marco: v.frame, cortes: v.parts?.length ?? 0, externo: v.external === true,
    colocacion };
}

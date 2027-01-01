/**
 * El caso sintético entero: una arcada inventada con todas las capas que el visor sabe leer.
 *
 * Se genera en memoria cada vez. En el repositorio no hay ningún `.uos`: quien quiera abrir
 * uno en el visor lo escribe con `npm run sintetico` (ver `escribe.ts`).
 */

import { Euler, Matrix4, Vector3 } from 'three';

import type { Registro, Visita } from '../../src/uos/Manifest';
import { Arcada, type OpcionesArcada, type Vec3 } from './arcada';
import {
  escribeUos, NOMBRES, sha256, type AssetSintetico, type DescripcionUos, type Nombres,
} from './contenedor';
import { descriptorDe, serieSintetica, type OpcionesSerie } from './dicom';
import { assetFicha, EXTENSION_FICHA } from './ficha';
import { apariencia, campoCbct, compuesto, type CapaSintetica } from './gaussianas';
import { escanea, splatsEnGlb } from './glb';

export const MARCO_ESCANER = 'frame.ios_master';
export const MARCO_CBCT = 'frame.ct_001';
export const MARCO_ESCANER_2 = 'frame.ios_v2';
export const MARCO_CBCT_2 = 'frame.ct_v2';

/** Del CBCT al escáner: un giro y un desplazamiento cualesquiera, para que nada coincida. */
export const CBCT_A_ESCANER: Matrix4 = new Matrix4()
  .makeRotationFromEuler(new Euler(0.09, -0.05, 0.21))
  .setPosition(12, -7, 31);

/**
 * Lo mismo en la segunda visita, con el escáner en otra postura: cada escaneo tiene sus ejes, y dos
 * del mismo paciente no se parecen en nada mientras nadie los registre.
 */
export const CBCT_A_ESCANER_2: Matrix4 = new Matrix4()
  .makeRotationFromEuler(new Euler(-1.1, 0.4, 2))
  .setPosition(-20, 45, 5);

export interface OpcionesSegunda {
  readonly arcada?: OpcionesArcada;
  /** Si una registración une su escaneo con el de la primera. */
  readonly unida: boolean;
  /** Si esa visita trae también su CBCT. Lo normal en una revisión es que no. */
  readonly conCbct?: boolean;
}

export interface OpcionesCaso {
  /** Lo que declara `uos_version`. */
  readonly version?: string;
  /** Con qué generación de nombres se escriben los perfiles, los esquemas y las extensiones. */
  readonly nombres?: keyof typeof NOMBRES;
  readonly arcada?: OpcionesArcada;
  /** Si lleva la apariencia. Sin ella las coronas salen del compuesto o, si no lo hay, de la malla. */
  readonly conApariencia?: boolean;
  /** La apariencia en un GLB, que es como la escribe hoy el emisor, y no en un `.ply`. */
  readonly enGlb?: boolean;
  /** Con el color entero en el grado 0 y sin `color_gain`, como se escribía antes. */
  readonly sinGanancia?: boolean;
  /** La oclusión que lleva cada una de esas gaussianas, de 0 a 1. Sin ella no viaja. */
  readonly sombra?: number;
  /** El color de cada diente, en `derived/` como lo escribe hoy el emisor, o con el informe como antes. Sin ella no viaja. */
  readonly color?: 'derived' | 'clinical';
  /** La malla del escaneo en `scene/scene.glb`, con estas filas de caras por corona. Sin ella no viaja. */
  readonly malla?: number;
  /** Gaussianas por corona y paso de la rejilla del CBCT, en mm. Pocas bastan en los tests. */
  readonly porCorona?: number;
  readonly paso?: number;
  /** Si declara la serie DICOM del CBCT, y si viaja dentro o sólo su huella. */
  readonly cbct?: 'dentro' | 'fuera';
  readonly serie?: OpcionesSerie;
  readonly visita?: Visita;
  /** La postura del escáner: del marco en el que se define la arcada al suyo. */
  readonly aEscaner?: Matrix4;
  readonly seudonimo?: string;
  readonly caso?: string;
  /** `clinical/record.json`: un objeto, o el texto tal cual si lo que se prueba es que esté roto. */
  readonly ficha?: object | string;
  /** Una segunda visita dentro del mismo contenedor. */
  readonly segunda?: OpcionesSegunda;
  /** Para romper algo a propósito justo antes de escribir. */
  readonly cambia?: (d: DescripcionUos) => DescripcionUos;
}

/** Lo que hay en una visita: una arcada, vista por un escáner y quizá por un CBCT. */
interface Toma {
  readonly visita: Visita;
  readonly arcada: Arcada;
  readonly escaner: string;
  readonly cbct: string | null;
  readonly aEscaner: Matrix4;
  /** Va detrás de cada id y cada ruta: dentro de un contenedor no se pueden repetir. */
  readonly sufijo: string;
}

export async function casoSintetico(o: OpcionesCaso = {}): Promise<Uint8Array> {
  const n = NOMBRES[o.nombres ?? 'uos'];
  const a = new Arcada(o.arcada);
  const primera: Toma = { arcada: a, sufijo: '', escaner: MARCO_ESCANER, cbct: MARCO_CBCT,
    aEscaner: o.aEscaner ?? CBCT_A_ESCANER,
    visita: o.visita ?? { id: 'v1', date: '2026-01-15', label: 'visita sintética' } };
  const s = o.segunda;
  const segunda: Toma | null = s ? { arcada: new Arcada(s.arcada), sufijo: '_v2', escaner: MARCO_ESCANER_2,
    cbct: s.conCbct ? MARCO_CBCT_2 : null, aEscaner: CBCT_A_ESCANER_2,
    visita: { id: 'v2', date: '2026-12-10', label: 'revisión sintética' } } : null;
  const tomas = segunda ? [primera, segunda] : [primera];
  const deSegundaAPrimera = primera.aEscaner.clone().multiply(CBCT_A_ESCANER_2.clone().invert());
  const d: DescripcionUos = {
    version: o.version ?? '0.4',
    seudonimo: o.seudonimo ?? 'paciente-sintetico',
    ...(o.caso ? { caso: o.caso } : {}),
    visitas: tomas.map((t) => t.visita),
    marcos: tomas.flatMap((t) => (t.cbct ? [t.escaner, t.cbct] : [t.escaner])),
    registros: [
      ...tomas.flatMap((t) => t.cbct
        ? [registro(`reg.ct_to_ios${t.sufijo}`, t.cbct, t.escaner, t.aEscaner)] : []),
      ...(s?.unida ? [registro('reg.ios_v2_to_ios', MARCO_ESCANER_2, MARCO_ESCANER, deSegundaAPrimera)] : []),
    ],
    // El spec escribe las cámaras en el canónico. Sin registrar no hay cómo llevarlas a él, y las
    // de la segunda van en el marco de su escaneo, que es lo único que su emisor tendría.
    vistas: tomas.flatMap((t) => vistasDe(t.arcada, t.visita.id,
      t === segunda && s?.unida ? primera.aEscaner : t.aEscaner, t.sufijo)),
    extensiones: [
      { name: n.extClinica, version: '2.0', uri: 'clinical/observations.json', schema_id: n.clinico,
        description: 'lo que dice el informe de cada pieza' },
      { name: n.extInferencia, version: '1.0', schema_id: n.inferencia,
        description: 'lo que propuso un modelo' },
      { name: n.extCampo, version: '1.0', description: 'el descriptor de cada capa de gaussianas' },
      ...(o.ficha ? [EXTENSION_FICHA] : []),
    ],
    assets: [
      ...tomas.flatMap((t) => [...capasDeGaussianas(t, n, o), ...clinicos(t, n, o.color)]),
      ...(o.cbct ? [volumen({ ...o.serie, arcada: a }, primera.visita.id, o.cbct === 'fuera')] : []),
      ...(o.ficha ? [assetFicha(o.ficha, primera.visita.id, MARCO_ESCANER)] : []),
    ],
  };
  return escribeUos(o.cambia ? o.cambia(d) : d);
}

export function registro(
  id: string, source_frame: string, target_frame: string, m: Matrix4,
): Registro {
  return { id, source_frame, target_frame, method: 'icp_surface', rms_error_mm: 0.4,
    operator: 'auto:caso-sintetico',
    // three guarda por columnas y el manifiesto por filas.
    transform_4x4_row_major: new Matrix4().copy(m).transpose().toArray() };
}

/** El centro de la corona de una pieza en el marco del CBCT y en el canónico. */
export function centroDe(fdi: number, a = new Arcada()): { cbct: Vec3; canonico: Vec3 } {
  const cbct = a.diente(fdi).centro;
  return { cbct, canonico: new Vector3(...cbct).applyMatrix4(CBCT_A_ESCANER).toArray() };
}

function capasDeGaussianas(
  { arcada: a, escaner, cbct, aEscaner, sufijo, visita: { id: visit } }: Toma, n: Nombres, o: OpcionesCaso,
): AssetSintetico[] {
  const paso = o.paso ?? 1.5, porCorona = o.porCorona ?? 60;
  const capa = (nombre: string, c: CapaSintetica, frame: string, prioridad: number): AssetSintetico => {
    const id = nombre + sufijo;
    return { id: `asset.${id}`, kind: 'mesh_gs_scene', uri: `scene/${id}.ply`, datos: c.ply,
      tipo: 'application/octet-stream', frame, visit, prioridad, capa: 2,
      sidecar: { uri: `scene/${id}.gs.json`, json: c.descriptor } };
  };
  const etiquetas = (nombre: string, c: Pick<CapaSintetica, 'etiquetas'>, frame: string,
    posiciones?: Float32Array): AssetSintetico => {
    const id = nombre + sufijo;
    return { id: `asset.seg_${id}`, kind: 'derived_seg', uri: `derived/seg_${id}.bin`,
    datos: new Uint8Array(c.etiquetas.buffer), tipo: 'application/octet-stream', frame, visit,
    prioridad: 40, capa: 3,
    sidecar: { uri: `derived/seg_${id}.meta.json`, json: {
      model: { name: 'etiquetas-sinteticas', version: null, weights_sha256: null },
      source_assets: [`asset.${id}`],
      regulatory: { layer: 3, clearances: [{ jurisdiction: 'EU', regime: 'MDR',
        status: 'investigational', reference: null }] },
      generated: '2026-01-15T00:00:00+00:00',
      encoding: { dtype: 'int16-le', count: c.etiquetas.length,
        indexes: `un código por ${nombre === 'scene' ? 'vértice' : 'gaussiana'}, en su orden`, vocabulary: 'ISO-3950 (FDI)',
        ...(posiciones ? { source_positions_sha256: sha256(new Uint8Array(posiciones.buffer)) } : {}) },
      labels: { present: [...new Set(c.etiquetas)].filter(Boolean).sort((x, y) => x - y),
        n_labelled: c.etiquetas.filter(Boolean).length, n_total: c.etiquetas.length },
    } } };
  };
  const delCbct = (marco: string): AssetSintetico[] => {
    const campo = campoCbct(a, paso, marco, n.gemelo), ajustado = campoCbct(a, paso, marco, n.ajustado);
    const mezcla = compuesto(a, paso, porCorona, marco, n.gemelo, o.malla);
    return [
      capa('field', campo, marco, 25),
      etiquetas('field', campo, marco),
      capa('field_fit', { ...ajustado, descriptor: { ...ajustado.descriptor, measured: false,
        density: { ...ajustado.descriptor['density'] as object, reading: 'sum' } } }, marco, 26),
      capa('composite', mezcla, marco, 27),
      etiquetas('composite', mezcla, marco),
    ];
  };
  const piel = apariencia(a, porCorona, aEscaner, escaner, n.apariencia, o.sinGanancia);
  const conPiel = (): AssetSintetico[] => {
    if (!o.enGlb) return [capa('appearance', piel, escaner, 24), etiquetas('appearance', piel, escaner)];
    const { glb, posiciones } = splatsEnGlb(piel.ply, o.sombra), id = `appearance${sufijo}`;
    return [{ ...capa('appearance', piel, escaner, 10), uri: `derived/${id}.glb`, datos: glb, capa: 3,
      tipo: 'model/gltf-binary', sidecar: { uri: `derived/${id}.gs.json`, json: piel.descriptor } },
    etiquetas('appearance', piel, escaner, posiciones)];
  };
  const escaneo = o.malla ? escanea(a, o.malla, aEscaner) : null;
  return [
    ...(escaneo ? [{ id: `asset.scene${sufijo}`, kind: 'mesh_gs_scene' as const, uri: `scene/scene${sufijo}.glb`,
      datos: escaneo.glb, tipo: 'model/gltf-binary', frame: escaner, visit, prioridad: 10 },
    etiquetas('scene', escaneo, escaner, escaneo.posiciones)] : []),
    ...(cbct ? delCbct(cbct) : []),
    ...(o.conApariencia === false ? [] : conPiel()),
  ];
}

function volumen(serie: OpcionesSerie, visit: string, externo: boolean): AssetSintetico {
  return { id: 'asset.ct_001', kind: 'volume', uri: 'volume/ct_001/', datos: '', externo,
    tipo: 'application/dicom', frame: MARCO_CBCT, visit, prioridad: 30, partes: serieSintetica(serie),
    sidecar: { uri: 'volume/ct_001.volume.json', json: descriptorDe(serie, MARCO_CBCT) } };
}

/** El tercio medio de cada diente con color, en CIELAB. A los segundos molares no les llega ninguna foto. */
export const TONO_SINTETICO = [90, 0.5, 13];

/** El informe transcrito y dos valores que propuso un modelo: uno con fuente y otro sin ella. Y el color, si va. */
function clinicos(
  { arcada, visita: { id: visit }, escaner, sufijo }: Toma, n: Nombres, color: OpcionesCaso['color'],
): AssetSintetico[] {
  const informe = `sha256:${sha256(`informe sintético${sufijo}`)}`;
  const valor = (value: unknown, extra: object = {}) => ({ value, regulatory: { layer: 1 },
    derivation: 'deterministic', confidence: 0.9, agent: 'sintetico@1', source_ref: informe, ...extra });
  const doc = (teeth: unknown[], measurements: unknown[], layer: number) => JSON.stringify({
    schema: n.clinico, vocabulary: { body_site: 'ISO-3950 (FDI)' },
    regulatory: { layer, note: 'caso sintético' }, teeth, measurements,
    review: { note: 'motivos de revisión', reasons: [] },
  });
  const deModelo = (i: string, teeth: unknown[], measurements: unknown[], fuentes: string[],
    modelo = 'lector-sintetico'): AssetSintetico => ({
    id: `asset.clinical_inferred_${i}${sufijo}`, kind: 'document', uri: `derived/clinical_${i}${sufijo}.json`,
    datos: doc(teeth, measurements, 3), tipo: 'application/json', frame: escaner, visit,
    prioridad: 45, capa: 3,
    sidecar: { uri: `derived/clinical_${i}${sufijo}.meta.json`, json: {
      schema: n.inferencia, model: { name: modelo, weights_sha256: null },
      source_assets: fuentes, source_status: fuentes.length ? 'resolved' : 'unresolved',
      encoding: { format: 'json', schema: n.clinico },
    } },
  });
  const inferido = { derivation: 'inferred', regulatory: { layer: 3 } };
  const foto = `sha256:${sha256(`foto sintética${sufijo}`)}`, segmentacion = `asset.seg_scene${sufijo}`;
  const colores = arcada.dientes.filter((d) => d.fdi % 10 < 7).map((d) => ({ fdi: String(d.fdi), color: {
    value: { space: 'CIELAB', cervical: [86, 2, 18], middle: TONO_SINTETICO, incisal: [87, 0, 9], from_photo: foto,
      n_pixels: 900, measured: true, note: 'color inventado: no es el de nadie' },
    regulatory: { layer: color === 'derived' ? 3 : 2 }, derivation: 'deterministic',
    derived_from: color === 'derived' ? [foto, segmentacion] : [foto], observed: null } }));
  return [
    { id: `asset.clinical${sufijo}`, kind: 'document', uri: `clinical/observations${sufijo}.json`,
      datos: doc([
        { fdi: '11', n_roots: valor(1), findings: { ...valor([
          { system: null, code: null, display: 'hallazgo inventado', provenance: { source_ref: informe } }]) } },
        { fdi: '16', n_roots: valor(2), ph: valor(sufijo ? 7.1 : 6.8) },
        ...(color === 'clinical' ? colores : []),
      ], [{ name: 'índice inventado', value: 1.5, unit: 'mm', side: null, normal_min: 0,
        normal_max: 3, out_of_range: false, text: 'medida inventada' }], 1),
      tipo: 'application/json', frame: escaner, visit, prioridad: 15 },
    ...(color === 'derived' ? [deModelo('020', colores, [], [segmentacion], 'etiquetas-sinteticas')] : []),
    deModelo('000', [{ fdi: '16', n_canals: valor(4, inferido) }], [], [`asset.clinical${sufijo}`]),
    deModelo('001', [], [{ name: 'medida que propuso un modelo', value: 7, unit: 'mm', side: null,
      normal_min: null, normal_max: null, out_of_range: false, text: '',
      error: { kind: 'precision', value: 0.4, method: 'dos formas de medirla, inventadas' } }], []),
  ];
}

/** Para `cambia`: el mismo contenedor sin esos assets. */
export const sin = (...ids: readonly string[]) => (d: DescripcionUos): DescripcionUos =>
  ({ ...d, assets: d.assets.filter((a) => !ids.includes(a.id)) });

/** Para `cambia`: añade claves al `.meta.json` de unas etiquetas, como las que dicen quién las corrigió. */
export const enEtiquetas = (id: string, claves: object) => (d: DescripcionUos): DescripcionUos => ({ ...d,
  assets: d.assets.map((a) => (a.id !== id ? a
    : { ...a, sidecar: { uri: a.sidecar!.uri, json: { ...a.sidecar!.json as object, ...claves } } })) });

/** Las vistas que guardaría el emisor: la arcada entera, de frente, y una por pieza. */
export function vistasDe(a: Arcada, visit: string, aCanonico: Matrix4, sufijo = ''): object[] {
  const giro = new Matrix4().extractRotation(aCanonico);
  const vista = (id: string, label: string, mira: Vec3, desde: Vec3, arriba: Vec3) => {
    const lleva = (p: Vec3, m: Matrix4): number[] => new Vector3(...p).applyMatrix4(m).toArray();
    return { id: `view.${id}${sufijo}`, label, visit, camera: {
      position: lleva([mira[0] + desde[0], mira[1] + desde[1], mira[2] + desde[2]], aCanonico),
      target: lleva(mira, aCanonico), up: lleva(arriba, giro), fov: 35 } };
  };
  const medio: Vec3 = [0, -2, 6];
  return [
    vista('oclusal', 'Oclusal', medio, [0, 0, -120], [0, -1, 0]),
    vista('frontal', 'Frontal', medio, [0, -120, 0], [0, 0, 1]),
    ...a.dientes.map((d) => vista(`pieza_${d.fdi}`, `Pieza ${d.fdi}`, d.centro,
      [d.fuera[0] * 45, d.fuera[1] * 45, 0], [0, 0, 1])),
  ];
}

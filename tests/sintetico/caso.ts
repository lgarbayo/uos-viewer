/**
 * El caso sintético entero: una arcada inventada con todas las capas que el visor sabe leer.
 *
 * Se genera en memoria cada vez. En el repositorio no hay ningún `.uos`: quien quiera abrir
 * uno en el visor lo escribe con `npm run sintetico` (ver `escribe.ts`).
 */

import { Euler, Matrix4, Vector3 } from 'three';

import type { Registro } from '../../src/uos/Manifest';
import { Arcada, type OpcionesArcada, type Vec3 } from './arcada';
import {
  escribeUos, NOMBRES, sha256, type AssetSintetico, type DescripcionUos, type Nombres,
} from './contenedor';
import { descriptorDe, serieSintetica, type OpcionesSerie } from './dicom';
import { apariencia, campoCbct, compuesto, type CapaSintetica } from './gaussianas';

export const MARCO_ESCANER = 'frame.ios_master';
export const MARCO_CBCT = 'frame.ct_001';

/** Del CBCT al escáner: un giro y un desplazamiento cualesquiera, para que nada coincida. */
export const CBCT_A_ESCANER: Matrix4 = new Matrix4()
  .makeRotationFromEuler(new Euler(0.09, -0.05, 0.21))
  .setPosition(12, -7, 31);

export interface OpcionesCaso {
  /** Lo que declara `uos_version`. */
  readonly version?: string;
  /** Con qué generación de nombres se escriben los perfiles, los esquemas y las extensiones. */
  readonly nombres?: keyof typeof NOMBRES;
  readonly arcada?: OpcionesArcada;
  /** Si lleva la apariencia. Sin ella las coronas salen del escáner del compuesto. */
  readonly conApariencia?: boolean;
  /** Gaussianas por corona y paso de la rejilla del CBCT, en mm. Pocas bastan en los tests. */
  readonly porCorona?: number;
  readonly paso?: number;
  /** Si declara la serie DICOM del CBCT, y si viaja dentro o sólo su huella. */
  readonly cbct?: 'dentro' | 'fuera';
  readonly serie?: OpcionesSerie;
  /** Para romper algo a propósito justo antes de escribir. */
  readonly cambia?: (d: DescripcionUos) => DescripcionUos;
}

export async function casoSintetico(o: OpcionesCaso = {}): Promise<Uint8Array> {
  const n = NOMBRES[o.nombres ?? 'uos'];
  const a = new Arcada(o.arcada);
  const visit = 'v1';
  const d: DescripcionUos = {
    version: o.version ?? '0.4',
    seudonimo: 'paciente-sintetico',
    visitas: [{ id: visit, date: '2026-01-15', label: 'visita sintética' }],
    marcos: [MARCO_ESCANER, MARCO_CBCT],
    registros: [registro('reg.ct_to_ios', MARCO_CBCT, MARCO_ESCANER, CBCT_A_ESCANER)],
    vistas: vistasDe(a, visit, CBCT_A_ESCANER),
    extensiones: [
      { name: n.extClinica, version: '2.0', uri: 'clinical/observations.json', schema_id: n.clinico,
        description: 'lo que dice el informe de cada pieza' },
      { name: n.extInferencia, version: '1.0', schema_id: n.inferencia,
        description: 'lo que propuso un modelo' },
      { name: n.extCampo, version: '1.0', description: 'el descriptor de cada capa de gaussianas' },
    ],
    assets: [
      ...capasDeGaussianas(a, n, visit, o),
      ...clinicos(n, visit),
      ...(o.cbct ? [volumen({ ...o.serie, arcada: a }, visit, o.cbct === 'fuera')] : []),
    ],
  };
  return escribeUos(o.cambia ? o.cambia(d) : d);
}

export function registro(
  id: string, source_frame: string, target_frame: string, m: Matrix4,
): Registro {
  return { id, source_frame, target_frame, method: 'icp_surface', rms_error_mm: 0.4,
    // three guarda por columnas y el manifiesto por filas.
    transform_4x4_row_major: new Matrix4().copy(m).transpose().toArray() };
}

/** El centro de la corona de una pieza en el marco del CBCT y en el canónico. */
export function centroDe(fdi: number, a = new Arcada()): { cbct: Vec3; canonico: Vec3 } {
  const cbct = a.diente(fdi).centro;
  return { cbct, canonico: new Vector3(...cbct).applyMatrix4(CBCT_A_ESCANER).toArray() };
}

function capasDeGaussianas(
  a: Arcada, n: Nombres, visit: string, o: OpcionesCaso,
): AssetSintetico[] {
  const paso = o.paso ?? 1.5, porCorona = o.porCorona ?? 60;
  const campo = campoCbct(a, paso, MARCO_CBCT, n.gemelo);
  const ajustado = campoCbct(a, paso, MARCO_CBCT, n.ajustado);
  const mezcla = compuesto(a, paso, porCorona, MARCO_CBCT, n.gemelo);
  const piel = apariencia(a, porCorona, CBCT_A_ESCANER, MARCO_ESCANER, n.apariencia);
  const capa = (id: string, c: CapaSintetica, frame: string, prioridad: number): AssetSintetico => ({
    id: `asset.${id}`, kind: 'mesh_gs_scene', uri: `scene/${id}.ply`, datos: c.ply,
    tipo: 'application/octet-stream', frame, visit, prioridad, capa: 2,
    sidecar: { uri: `scene/${id}.gs.json`, json: c.descriptor },
  });
  const etiquetas = (id: string, c: CapaSintetica, frame: string): AssetSintetico => ({
    id: `asset.seg_${id}`, kind: 'derived_seg', uri: `derived/seg_${id}.bin`,
    datos: new Uint8Array(c.etiquetas.buffer), tipo: 'application/octet-stream', frame, visit,
    prioridad: 40, capa: 3,
    sidecar: { uri: `derived/seg_${id}.meta.json`, json: {
      model: { name: 'etiquetas-sinteticas', version: null, weights_sha256: null },
      source_assets: [`asset.${id}`],
      regulatory: { layer: 3, status: 'investigational', jurisdictions: [] },
      generated: '2026-01-15T00:00:00+00:00',
      encoding: { dtype: 'int16-le', count: c.etiquetas.length,
        indexes: 'un código por gaussiana, en su orden', vocabulary: 'ISO-3950 (FDI)' },
      labels: { present: [...new Set(c.etiquetas)].filter(Boolean).sort((x, y) => x - y),
        n_labelled: c.etiquetas.filter(Boolean).length, n_total: c.etiquetas.length },
    } },
  });
  return [
    capa('field', campo, MARCO_CBCT, 25),
    capa('field_fit', { ...ajustado, descriptor: { ...ajustado.descriptor, measured: false } },
      MARCO_CBCT, 26),
    capa('composite', mezcla, MARCO_CBCT, 27),
    etiquetas('composite', mezcla, MARCO_CBCT),
    ...(o.conApariencia === false ? [] : [
      capa('appearance', piel, MARCO_ESCANER, 24),
      etiquetas('appearance', piel, MARCO_ESCANER),
    ]),
  ];
}

function volumen(serie: OpcionesSerie, visit: string, externo: boolean): AssetSintetico {
  return { id: 'asset.ct_001', kind: 'volume', uri: 'volume/ct_001/', datos: '', externo,
    tipo: 'application/dicom', frame: MARCO_CBCT, visit, prioridad: 30, partes: serieSintetica(serie),
    sidecar: { uri: 'volume/ct_001.volume.json', json: descriptorDe(serie, MARCO_CBCT) } };
}

/** El informe transcrito y dos valores que propuso un modelo: uno con fuente y otro sin ella. */
function clinicos(n: Nombres, visit: string): AssetSintetico[] {
  const informe = `sha256:${sha256('informe sintético')}`;
  const valor = (value: unknown, extra: object = {}) => ({ value, regulatory: { layer: 1 },
    derivation: 'deterministic', confidence: 0.9, agent: 'sintetico@1', source_ref: informe, ...extra });
  const doc = (teeth: unknown[], measurements: unknown[], layer: number) => JSON.stringify({
    schema: n.clinico, vocabulary: { body_site: 'ISO-3950 (FDI)' },
    regulatory: { layer, note: 'caso sintético' }, teeth, measurements,
    review: { note: 'motivos de revisión', reasons: [] },
  });
  const deModelo = (i: number, teeth: unknown[], measurements: unknown[], fuentes: string[]): AssetSintetico => ({
    id: `asset.clinical_inferred_00${i}`, kind: 'document', uri: `derived/clinical_00${i}.json`,
    datos: doc(teeth, measurements, 3), tipo: 'application/json', frame: MARCO_ESCANER, visit,
    prioridad: 45, capa: 3,
    sidecar: { uri: `derived/clinical_00${i}.meta.json`, json: {
      schema: n.inferencia, model: { name: 'lector-sintetico', weights_sha256: null },
      source_assets: fuentes, source_status: fuentes.length ? 'resolved' : 'unresolved',
      encoding: { format: 'json', schema: n.clinico },
    } },
  });
  const inferido = { derivation: 'inferred', regulatory: { layer: 3 } };
  return [
    { id: 'asset.clinical', kind: 'document', uri: 'clinical/observations.json',
      datos: doc([
        { fdi: '11', n_roots: valor(1), findings: { ...valor([
          { system: null, code: null, display: 'hallazgo inventado', provenance: { source_ref: informe } }]) } },
        { fdi: '16', n_roots: valor(2), ph: valor(6.8) },
      ], [{ name: 'índice inventado', value: 1.5, unit: 'mm', side: null, normal_min: 0,
        normal_max: 3, out_of_range: false, text: 'medida inventada' }], 1),
      tipo: 'application/json', frame: MARCO_ESCANER, visit, prioridad: 15 },
    deModelo(0, [{ fdi: '16', n_canals: valor(4, inferido) }], [], ['asset.clinical']),
    deModelo(1, [], [{ name: 'medida que propuso un modelo', value: 7, unit: 'mm', side: null,
      normal_min: null, normal_max: null, out_of_range: false, text: '' }], []),
  ];
}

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

/**
 * Una ficha del caso inventada (`clinical/record.json`), con los cuatro estados, blancos, un texto sin
 * revisar y los huecos que le apuntaría el escritor de referencia para una segunda opinión.
 *
 * ⚠️ Los convenios van copiados del spec y no importados del lector: si alguien los cambia allí, los
 * tests tienen que enterarse.
 */

import type { Extension } from '../../src/uos/Manifest';
import { escribeUos, type AssetSintetico, type DescripcionUos } from './contenedor';

export const CONVENIOS_DEL_SPEC = {
  gingival_margin: 'millimetres from the cement-enamel junction to the gum margin: positive when the gum has receded and the root shows, negative when the gum covers the junction',
  overjet: 'positive when the upper teeth are ahead of the lower ones, negative when behind',
  overbite: 'positive when the upper teeth cover the lower ones, negative for an open bite',
  tooth: 'ISO 3950 (FDI)',
};

type Json = Readonly<Record<string, unknown>>;

/** Una entrada. Sin `status`, consta. Las del programa no llevan fecha: nadie ha leído la suya. */
export const dato = (field: string, resto: Json = {}): Json => ({
  field, status: 'known', author: 'dentist',
  ...(resto['author'] === 'software' ? {} : { observed: '2026-01-15' }), ...resto,
});
const texto = (field: string, value: string, resto: Json = {}): Json =>
  dato(field, { value, reviewed: true, ...resto });
const en = (tooth: string, resto: Json = {}): Json => ({ target: { tooth, ...resto } });
const porPunto = (field: string, tooth: string, mm: Readonly<Record<string, number>>): Json[] =>
  Object.entries(mm).map(([site, value]) => dato(field, { value, unit: 'mm', ...en(tooth, { site }) }));

const ARRIBA = ['17', '16', '15', '14', '13', '12', '11', '21', '22', '23', '24', '25', '26', '27'];
const ABAJO = ['48', '47', '46', '45', '44', '43', '42', '41', '31', '32', '33', '34', '35', '36', '37', '38'];

const ENTRADAS: Json[] = [
  dato('birth_year', { value: 1961 }),
  dato('sex', { value: 'female' }),
  texto('visit_reason', 'Se me mueve una muela de arriba'),
  dato('concern_teeth', { value: ['16'] }),
  dato('pain', { status: 'absent' }),
  dato('symptoms', { value: 'Le sangra la encía al cepillarse', reviewed: false }),
  texto('condition', 'Hipertensión'),
  dato('allergy', { status: 'absent' }),
  texto('medication', 'Enalapril'),
  texto('medication_dose', '10 mg al día'),
  texto('medication', 'Acenocumarol', { target: { item: 2 } }),
  dato('medication_dose', { status: 'unknown', target: { item: 2 } }),
  dato('bleeding_drug', { value: ['vitamin_k_antagonist'] }),
  dato('inr', { value: 2.4, observed: '2026-01-13' }),
  dato('diabetes', { status: 'not_asked' }),
  dato('tobacco', { value: 'former' }),
  dato('tobacco_quit', { value: '2019' }),
  ...ARRIBA.map((d) => dato('tooth_status', { value: 'present', author: 'software', ...en(d) })),
  ...['18', '28'].map((d) => dato('tooth_status', { value: 'missing', author: 'software', ...en(d) })),
  dato('caries', { status: 'absent' }),
  dato('restoration_type', { value: 'filling', ...en('16', { surface: 'O' }) }),
  dato('restoration_material', { value: 'amalgam', ...en('16', { surface: 'O' }) }),
  ...porPunto('probing_depth', '16', { MB: 6, B: 4, DB: 7, ML: 5, L: 4, DL: 6 }),
  ...porPunto('gingival_margin', '16', { MB: 2, B: 3, DB: 2, L: -1 }),
  dato('bleeding_on_probing', { value: true, ...en('16', { site: 'DB' }) }),
  dato('mobility', { value: '2', scale: 'Miller', ...en('16') }),
  dato('gum_screening', { value: '4', scale: 'BPE', target: { sextant: 'upper_right' } }),
  dato('gum_screening', { value: '2', scale: 'BPE', target: { sextant: 'upper_front' } }),
  dato('gum_screening', { status: 'not_asked', target: { arch: 'lower' } }),
  texto('diagnosis', 'Periodontitis'),
  dato('diagnosis_certainty', { value: 'provisional' }),
  dato('procedure', { status: 'absent' }),
  dato('request_type', { value: 'second_opinion' }),
  dato('specialty', { value: 'periodontics' }),
  texto('question', '¿Se puede conservar la 16?'),
  dato('pending_decision', { value: 'confirm_plan' }),
  dato('priority', { value: 'routine' }),
];

const PERIO = 'https://www.england.nhs.uk/south/wp-content/uploads/sites/6/2025/11/Perio-Referral-Form-Nov25.docx';
const DIENTES = 'https://koodistopalvelu.kanta.fi/codeserver/csapi/v6/classifications/1.2.246.537.6.12.2002.901/versions/1.2.246.537.6.12.2002.901.202301/conceptcodes';
const HUESO = 'https://www.sdcep.org.uk/media/5cnbsel5/sdcep-mronj-guidance-extant-2024.pdf';

/** Un hueco. Sin más, avisa de un campo en blanco. */
export const hueco = (fields: string[], source: string, resto: Json = {}): Json =>
  ({ action: 'warn', fields, state: 'blank', source: [source], ...resto });
const bloquea = { action: 'block' };

// Revueltos a propósito: el orden lo pone el visor.
const HUECOS: Json[] = [
  hueco(['bone_drug'], HUESO, { state: 'unchecked', values: ['bone_drug_route', 'bone_drug_start'] }),
  hueco(['diabetes'], PERIO, { state: 'not_asked' }),
  hueco(['tooth_status'], DIENTES, { ...bloquea, targets: ABAJO.map((tooth) => ({ tooth })) }),
  hueco(['alcohol'], PERIO),
  hueco(['problem_onset', 'pain_onset'],
    'https://hl7.org/fhir/us/dental-data-exchange/StructureDefinition-dental-referral-note.html', bloquea),
  hueco(['gum_screening'], PERIO, { targets: [{ sextant: 'upper_left' }] }),
  hueco(['probing_depth'], PERIO, { ...bloquea, targets: ['17', '15', '14'].flatMap((tooth) =>
    ['MB', 'B', 'DB', 'ML', 'L', 'DL'].map((site) => ({ tooth, site }))) }),
];

/** La ficha entera. `cambia` rompe o añade algo justo antes de escribirla. */
export function fichaSintetica(cambia: Json = {}): Json {
  const { entries, notices, ...resto } = { entries: ENTRADAS, notices: HUECOS, ...cambia } as {
    entries: Json[]; notices: Json[] };
  return {
    schema: 'uos-record/1.0',
    purpose: 'second_opinion',
    conventions: CONVENIOS_DEL_SPEC,
    vocabulary: { mapping: 'proposed: no terminologist has reviewed these equivalences', systems: {},
      codes: [], attribution: [] },
    notices,
    entries: entries.map((e, i) =>
      ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, ...e })),
    ...resto,
  };
}

export const EXTENSION_FICHA: Extension = { name: 'uos_record', version: '1.0', uri: 'clinical/record.json',
  schema_id: 'uos-record/1.0', description: 'lo que una persona escribió del caso' };

/** La ficha como asset. Un texto va tal cual, para probar uno que esté roto. */
export const assetFicha = (ficha: object | string, visit = 'v1', frame = 'frame.a'): AssetSintetico => ({
  id: 'asset.record', kind: 'document', uri: 'clinical/record.json', tipo: 'application/json', frame, visit,
  datos: typeof ficha === 'string' ? ficha : JSON.stringify(ficha), prioridad: 15 });

/** Un contenedor con la ficha y nada más: para probar cómo se lee no hace falta inventar una arcada. */
export const soloFicha = (
  ficha: object | string, cambia: (d: DescripcionUos) => DescripcionUos = (d) => d,
): Promise<Uint8Array> => escribeUos(cambia({
  version: '0.4', seudonimo: 'paciente-sintetico', destino: 'second_opinion', marcos: ['frame.a'],
  visitas: [{ id: 'v1', date: '2026-01-15' }], registros: [], vistas: [], extensiones: [EXTENSION_FICHA],
  assets: [assetFicha(ficha)],
}));

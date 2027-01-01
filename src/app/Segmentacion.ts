/**
 * Lo que DECLARA cada segmentación de `derived/`: qué modelo, con qué pesos, bajo qué
 * régimen, qué hizo el margen gingival pieza a pieza y qué bordes corrigió una persona.
 *
 * ⚠️ **El visor no sabe nada de ningún modelo: lee lo que el emisor escribió.** Desde agosto
 * el segmentador FDI del escáner cambió (un modelo congelado con filtro de terceros molares,
 * un margen gingival opcional, motivos de revisión nuevos), y nada de eso se escribe aquí:
 * si un contenedor declara `model.version` y `weights_sha256`, se enseñan; si los trae a
 * `null`, se dice «no declarado». Rellenar un hueco con lo que «sabemos» que se usó
 * convertiría una inferencia nuestra en una afirmación del contenedor.
 *
 * Todo es Capa 3 e `investigational` cuando el sidecar lo dice, y viaja en `derived/`, que
 * es desmontable por diseño.
 */

import type { UosLoader } from '../uos/UosLoader';
import type { Idioma } from './ui/idioma';

export interface FronteraPieza {
  readonly mesiodistal_mm: number;
  readonly table_mm: number;
  readonly excess_mm: number;
  readonly within_expert_range: boolean;
}

export interface MargenPieza {
  readonly moved: number;
  readonly moved_fraction: number | null;
  readonly declined: boolean;
  readonly reason: string | null;
}

export interface Margen {
  readonly method: string;
  readonly applied: boolean;
  readonly criterion: string | null;
  readonly thresholds: Readonly<Record<string, number>>;
  readonly teeth: ReadonlyMap<number, MargenPieza>;
}

/** Quién puede corregir un borde, por su papel: el formato no admite nombres. */
const PAPELES = ['dentist', 'hygienist', 'technician'] as const;

/** Una persona corrigió dónde acaba un diente. Su número sigue siendo del modelo. */
export interface BordeCorregido {
  /** `null`: no trae ninguno de los tres. Lo que traiga no se enseña: puede ser un nombre. */
  readonly por: (typeof PAPELES)[number] | null;
  readonly fecha: string | null;
  /** De dónde sale el borde nuevo. Texto libre de quien lo corrigió. */
  readonly origen: string | null;
  readonly vertices: number | null;
}

export interface Segmentacion {
  readonly id: string;
  readonly uri: string;
  readonly fuentes: readonly string[];
  readonly modelo: string | null;
  readonly version: string | null;
  readonly pesos: string | null;
  readonly capa: number | null;
  /** Lo que dice cada regulador, `investigational (EU · MDR)`. Vacío: el emisor no lo declara. */
  readonly regimen: readonly string[];
  readonly generado: string | null;
  readonly indexa: string | null;
  readonly vocabulario: string | null;
  readonly piezas: readonly number[];
  readonly etiquetadas: number | null;
  readonly total: number | null;
  /** Por pieza, si el recorte cae dentro del rango de experto. Ausente = no se midió. */
  readonly frontera: ReadonlyMap<number, FronteraPieza> | null;
  readonly criterioFrontera: string | null;
  /** Ausente significa «no se ejecutó», no «no movió nada». */
  readonly margen: Margen | null;
  /**
   * Si las etiquetas son las que escribió el modelo: `unchanged`, `changed` o `unverifiable`, que es
   * que no hay con qué comprobarlo. `null`: nadie lo ha comprobado.
   */
  readonly salida: string | null;
  /** Por diente. Vacío significa «nadie lo ha declarado», no «nadie corrigió nada». */
  readonly bordes: ReadonlyMap<number, BordeCorregido>;
}

const obj = (x: unknown): Record<string, unknown> =>
  x !== null && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {};
const texto = (x: unknown): string | null => (typeof x === 'string' && x ? x : null);
const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/** Un estado por regulador, o el estado suelto con su lista de países de los sidecars anteriores. */
function regimenDe(reg: Record<string, unknown>): string[] {
  const lista = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  const dichos: [unknown, unknown[]][] = Array.isArray(reg['clearances'])
    ? reg['clearances'].map(obj).map((c) => [c['status'], [c['jurisdiction'], c['regime']]])
    : [[reg['status'], lista(reg['jurisdictions'])]];
  return dichos.flatMap(([estado, ante]) => {
    const donde = ante.filter(texto).join(' · ');
    return texto(estado) ? [`${estado}${donde && ` (${donde})`}`] : [];
  });
}

/** Interpreta un sidecar de `derived_seg`. Tolerante: lo que falta queda en `null`. */
export function interpretaSegmentacion(id: string, uri: string, raw: unknown): Segmentacion {
  const d = obj(raw);
  const modelo = obj(d['model']);
  const reg = obj(d['regulatory']);
  const enc = obj(d['encoding']);
  const etq = obj(d['labels']);

  let frontera: Map<number, FronteraPieza> | null = null;
  const ptb = obj(d['per_tooth_boundary']);
  if (Object.keys(obj(ptb['teeth'])).length) {
    frontera = new Map();
    for (const [k, v] of Object.entries(obj(ptb['teeth']))) {
      const t = obj(v);
      const md = num(t['mesiodistal_mm']); const tb = num(t['table_mm']);
      const ex = num(t['excess_mm']);
      if (md === null || tb === null || ex === null || typeof t['within_expert_range'] !== 'boolean') continue;
      frontera.set(Number(k), { mesiodistal_mm: md, table_mm: tb, excess_mm: ex,
        within_expert_range: t['within_expert_range'] });
    }
  }

  let margen: Margen | null = null;
  if (d['gingival_margin'] !== undefined) {
    const g = obj(d['gingival_margin']);
    const teeth = new Map<number, MargenPieza>();
    for (const [k, v] of Object.entries(obj(g['teeth']))) {
      const t = obj(v);
      teeth.set(Number(k), {
        moved: num(t['moved']) ?? 0,
        moved_fraction: num(t['moved_fraction']),
        declined: t['declined'] === true,
        reason: texto(t['reason']),
      });
    }
    const umbrales: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj(g['thresholds']))) {
      const n = num(v);
      if (n !== null) umbrales[k] = n;
    }
    margen = { method: texto(g['method']) ?? '—', applied: g['applied'] === true,
      criterion: texto(g['criterion']), thresholds: umbrales, teeth };
  }

  const bordes = new Map<number, BordeCorregido>();
  for (const [k, v] of Object.entries(obj(d['corrections']))) {
    if (!/^\d\d$/.test(k)) continue;
    const c = obj(v);
    bordes.set(Number(k), { por: PAPELES.find((p) => p === c['by']) ?? null, fecha: texto(c['date']),
      origen: texto(c['source']), vertices: num(c['vertices_changed']) });
  }

  return {
    id, uri,
    fuentes: Array.isArray(d['source_assets']) ? d['source_assets'].map(String) : [],
    modelo: texto(modelo['name']),
    version: texto(modelo['version']),
    pesos: texto(modelo['weights_sha256']),
    capa: num(reg['layer']),
    regimen: regimenDe(reg),
    generado: texto(d['generated']),
    indexa: texto(enc['indexes']),
    vocabulario: texto(enc['vocabulary']),
    piezas: Array.isArray(etq['present'])
      ? etq['present'].map(Number).filter(Number.isFinite).sort((a, b) => a - b) : [],
    etiquetadas: num(etq['n_labelled']),
    total: num(etq['n_total']),
    frontera,
    criterioFrontera: texto(ptb['criterion']),
    margen,
    salida: texto(d['model_output']),
    bordes,
  };
}

/**
 * Qué consta de la corrección de una pieza: su borde o, si alguien cambió las etiquetas y nadie
 * dice cuáles, `borde: null`. Devuelve `null` si no hay nada que decir.
 *
 * ⚠️ **Primero, la segmentación que numera lo que se ve; si ella no dice nada, cualquier otra.** La
 * apariencia copia los códigos del escáner, y el formato declara la corrección sólo en las
 * etiquetas en las que se hizo. Por eso va con el `id` de quien la declara.
 */
export function correccionDe(segmentaciones: readonly Segmentacion[], numera: string | null, fdi: number): {
  readonly id: string; readonly borde: BordeCorregido | null;
} | null {
  const enOrden = [...segmentaciones].sort((a, b) => Number(b.id === numera) - Number(a.id === numera));
  for (const { id, bordes } of enOrden) {
    const borde = bordes.get(fdi);
    if (borde) return { id, borde };
  }
  // Con correcciones declaradas, lo que no está en ellas es del modelo.
  const sinDeclarar = enOrden.find((s) => s.salida === 'changed' && s.bordes.size === 0);
  return sinDeclarar ? { id: sinDeclarar.id, borde: null } : null;
}

/** Todas las segmentaciones que viajan dentro, con su sidecar. Las externas no se leen. */
export async function leeSegmentaciones(uos: UosLoader): Promise<Segmentacion[]> {
  const fuera: Segmentacion[] = [];
  for (const a of uos.de('derived_seg')) {
    if (a.external) continue;
    const meta = await uos.sidecar<unknown>(a);
    if (meta) fuera.push(interpretaSegmentacion(a.id, a.uri, meta));
  }
  return fuera;
}

/**
 * Lo que la ficha de UNA pieza tiene que decir del margen gingival, o `null`.
 *
 * ⚠️ Tres estados distintos y no dos: anclado al surco, declinado (sin surco claro, la
 * frontera se queda como la dio el modelo) y propuesto sin aplicar. Un «sin cambios» que no
 * distinguiera «no se intentó» de «se intentó y no había surco» perdería justo lo que el
 * revisor necesita saber.
 *
 * La frase sale en el idioma de la interfaz; el motivo (`reason`) es del emisor y va tal cual.
 */
export function margenDePieza(m: Margen | null, fdi: number, idioma: Idioma = 'es'): string | null {
  const t = m?.teeth.get(fdi);
  if (!m || !t) return null;
  const x = TEXTOS_MARGEN[idioma];
  if (t.declined) return x.declinado(t.reason ? ` (${t.reason})` : '');
  const pct = t.moved_fraction !== null ? ` (${(t.moved_fraction * 100).toFixed(0)} %)` : '';
  // `toLocaleString(idioma)` y no `numero` de `ui/idioma`: este módulo no depende de React.
  const n = t.moved.toLocaleString(idioma);
  return m.applied ? x.anclado(n, pct) : x.propuesto(n, pct);
}

const TEXTOS_MARGEN: Record<Idioma, {
  declinado: (motivo: string) => string;
  anclado: (n: string, pct: string) => string;
  propuesto: (n: string, pct: string) => string;
}> = {
  es: {
    declinado: (motivo) => `margen gingival: sin surco claro, frontera sin corregir${motivo}`,
    anclado: (n, pct) => `margen gingival: anclado al surco cervical · ${n} vértices cedidos a la encía${pct}`,
    propuesto: (n, pct) => `margen gingival: propuesto, NO aplicado · movería ${n} vértices${pct}`,
  },
  en: {
    declinado: (motivo) => `gingival margin: no clear sulcus, boundary left uncorrected${motivo}`,
    anclado: (n, pct) => `gingival margin: anchored to the cervical sulcus · ${n} vertices reassigned to the gingiva${pct}`,
    propuesto: (n, pct) => `gingival margin: proposed, NOT applied · would move ${n} vertices${pct}`,
  },
};

import { describe, expect, it } from 'vitest';

import { correccionDe, interpretaSegmentacion, margenDePieza } from '../src/app/Segmentacion';

/** Con la forma que escribe `uos.derivados.meta_segmentacion` del emisor. */
const completo = {
  model: { name: 'segmentador', version: 'v1', weights_sha256: 'ab'.repeat(32) },
  source_assets: ['asset.scene'],
  regulatory: { layer: 3, clearances: [
    { jurisdiction: 'EU', regime: 'MDR', status: 'investigational', reference: null }] },
  generated: '2026-11-20T12:25:02+00:00',
  encoding: { dtype: 'int16-le', count: 10, indexes: 'un código por vértice', vocabulary: 'ISO-3950 (FDI)' },
  per_tooth_boundary: { criterion: 'p95', note: '', teeth: {
    '11': { mesiodistal_mm: 9.8, table_mm: 8.5, excess_mm: 1.3, within_expert_range: true },
    '16': { mesiodistal_mm: 12.9, table_mm: 10, excess_mm: 2.9, within_expert_range: false },
  } },
  gingival_margin: { method: 'ancla_al_pliegue', applied: true, criterion: 'metodo',
    thresholds: { crease_strength: 1.5, crease_coverage: 0.75 },
    teeth: {
      '11': { moved: 0, moved_fraction: 0, declined: true, reason: 'weak_crease' },
      '13': { moved: 1308, moved_fraction: 0.3262, declined: false, reason: null },
    } },
  labels: { present: [16, 11], n_labelled: 7, n_total: 10 },
};

describe('lo que declara una segmentación de derived/', () => {
  it('lee modelo, pesos, régimen y piezas tal cual', () => {
    const s = interpretaSegmentacion('asset.seg', 'derived/seg.bin', completo);
    expect(s.modelo).toBe('segmentador');
    expect(s.version).toBe('v1');
    expect(s.pesos).toHaveLength(64);
    expect(s.capa).toBe(3);
    expect(s.regimen).toEqual(['investigational (EU · MDR)']);
    expect(s.piezas).toEqual([11, 16]);
    expect(s.frontera?.get(16)?.within_expert_range).toBe(false);
  });

  it('dice lo de cada regulador por separado, y sigue leyendo la forma anterior', () => {
    const de = (regulatory: unknown) => interpretaSegmentacion('a', 'x', { regulatory }).regimen;
    expect(de({ clearances: [{ jurisdiction: 'EU', regime: 'MDR', status: 'investigational' },
      { jurisdiction: 'US', regime: 'FDA-510k', status: 'cleared' }] }))
      .toEqual(['investigational (EU · MDR)', 'cleared (US · FDA-510k)']);
    expect(de({ status: 'investigational', jurisdictions: ['EU'] })).toEqual(['investigational (EU)']);
    expect(de({ status: 'investigational', jurisdictions: [] })).toEqual(['investigational']);
    // Una lista vacía es «no declarado», no «autorizado».
    expect(de({ clearances: [] })).toEqual([]);
  });

  it('lo que el emisor deja a null se queda en null: no se rellena con lo que «sabemos»', () => {
    const s = interpretaSegmentacion('asset.seg', 'x', {
      model: { name: 'm', version: null, weights_sha256: null } });
    expect(s.version).toBeNull();
    expect(s.pesos).toBeNull();
    expect(s.frontera).toBeNull();
    // Sin `gingival_margin` el margen NO se ejecutó: no es lo mismo que «no movió nada».
    expect(s.margen).toBeNull();
  });

  it('distingue margen anclado, declinado y propuesto sin aplicar', () => {
    const s = interpretaSegmentacion('a', 'x', completo);
    expect(margenDePieza(s.margen, 13)).toMatch(/anclado al surco.*1\.?308 vértices.*33 %/);
    expect(margenDePieza(s.margen, 11)).toMatch(/sin surco claro.*weak_crease/);
    expect(margenDePieza(s.margen, 22)).toBeNull();
    const propuesto = interpretaSegmentacion('a', 'x', {
      ...completo, gingival_margin: { ...completo.gingival_margin, applied: false } });
    expect(margenDePieza(propuesto.margen, 13)).toMatch(/propuesto, NO aplicado/);
  });

  it('el español es el idioma por omisión y sale igual que antes', () => {
    const s = interpretaSegmentacion('a', 'x', completo);
    expect(margenDePieza(s.margen, 13, 'es')).toBe(margenDePieza(s.margen, 13));
    expect(margenDePieza(s.margen, 13)).toBe(
      'margen gingival: anclado al surco cervical · 1308 vértices cedidos a la encía (33 %)');
    expect(margenDePieza(s.margen, 11)).toBe(
      'margen gingival: sin surco claro, frontera sin corregir (weak_crease)');
  });

  it('dice lo mismo en inglés, con el motivo del emisor tal cual', () => {
    const s = interpretaSegmentacion('a', 'x', completo);
    expect(margenDePieza(s.margen, 13, 'en')).toBe(
      'gingival margin: anchored to the cervical sulcus · 1,308 vertices reassigned to the gingiva (33 %)');
    expect(margenDePieza(s.margen, 11, 'en')).toBe(
      'gingival margin: no clear sulcus, boundary left uncorrected (weak_crease)');
    expect(margenDePieza(s.margen, 22, 'en')).toBeNull();
    const propuesto = interpretaSegmentacion('a', 'x', {
      ...completo, gingival_margin: { ...completo.gingival_margin, applied: false } });
    expect(margenDePieza(propuesto.margen, 13, 'en')).toBe(
      'gingival margin: proposed, NOT applied · would move 1,308 vertices (33 %)');
  });
});

describe('lo que una persona corrigió de esas etiquetas', () => {
  const de16 = { by: 'dentist', date: '2026-11-04', source: 'Curvas trazadas sobre el escaneo', vertices_changed: 932 };
  const lee = (claves: object, id = 'asset.seg_teeth') => interpretaSegmentacion(id, 'x', { ...completo, ...claves });
  const corregida = lee({ model_output: 'changed', corrections: { 16: de16 } });

  it('se lee por diente: quién, por su papel, cuándo, de dónde sale y cuántos vértices', () => {
    expect(corregida.salida).toBe('changed');
    expect([...corregida.bordes]).toEqual([[16,
      { por: 'dentist', fecha: '2026-11-04', origen: 'Curvas trazadas sobre el escaneo', vertices: 932 }]]);
  });

  it('sin las claves, nadie lo ha comprobado ni declarado', () => {
    expect([lee({}).salida, lee({}).bordes.size]).toEqual([null, 0]);
  });

  it('un papel que no es de los tres no se guarda: puede ser un nombre', () => {
    const con = (c: unknown) => lee({ corrections: { 16: c } }).bordes.get(16);
    expect(con({ ...de16, by: 'Alguien Con Nombre' })).toMatchObject({ por: null, vertices: 932 });
    expect(con({ ...de16, by: 'constructor' })?.por).toBeNull();
    expect(con('roto')).toEqual({ por: null, fecha: null, origen: null, vertices: null });
    expect(lee({ corrections: { 'Alguien Con Nombre': de16 } }).bordes.size).toBe(0);
  });

  it('dice el diente corregido. Lo que no está entre lo declarado es del modelo', () => {
    expect(correccionDe([corregida], 'asset.seg_teeth', 16)).toMatchObject({ id: 'asset.seg_teeth', borde: { por: 'dentist' } });
    expect(correccionDe([corregida], 'asset.seg_teeth', 11)).toBeNull();
  });

  it('si alguien las cambió y no dice cuáles, lo dice de todas', () => {
    const sinDecir = lee({ model_output: 'changed' });
    expect(correccionDe([sinDecir], null, 11)).toEqual({ id: 'asset.seg_teeth', borde: null });
    for (const salida of ['unchanged', 'unverifiable', undefined]) {
      expect(correccionDe([lee({ model_output: salida })], null, 11)).toBeNull();
    }
  });

  it('manda la segmentación que numera, y si calla vale la que lo declare', () => {
    const callada = lee({}, 'asset.seg_appearance');
    expect(correccionDe([callada, corregida], 'asset.seg_appearance', 16)?.id).toBe('asset.seg_teeth');
    const otra = lee({ corrections: { 16: { ...de16, by: 'technician' } } }, 'asset.seg_appearance');
    expect(correccionDe([corregida, otra], 'asset.seg_appearance', 16)).toMatchObject({ borde: { por: 'technician' } });
    // Un borde con nombre pesa más que un «alguien cambió algo» de otra.
    const sinDecir = lee({ model_output: 'changed' }, 'asset.seg_appearance');
    expect(correccionDe([sinDecir, corregida], 'asset.seg_appearance', 16)?.id).toBe('asset.seg_teeth');
  });
});

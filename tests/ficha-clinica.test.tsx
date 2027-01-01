import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { Caso } from '../src/app/Caso';
import { Ficha } from '../src/app/ui/Ficha';
import { Odontograma } from '../src/app/ui/Odontograma';
import { ProveedorIdioma, type Idioma } from '../src/app/ui/idioma';
import { leeClinico, type Pieza } from '../src/uos/Clinico';
import type { InferenciaClinica } from '../src/uos/Inferencia';
import type { Asset } from '../src/uos/Manifest';
import { pintaFicha, texto } from './pinta-ficha';

function pieza(extra: Partial<Pieza> = {}): Pieza {
  return { fdi: '26', findings: [], ...extra };
}

/** Las huellas de tres originales, y el manifiesto que los declara. */
const [INFORME, FOTO, PERIAPICAL] = ['a', 'b', 'c'].map((x) => `sha256:${x.repeat(64)}`) as [string, string, string];
const asset = (id: string, kind: Asset['kind'], sha: string, extra: Partial<Asset> = {}): Asset => ({ id, kind, visit: 'v1',
  uri: sha, media_type: 'application/pdf', sha256: sha.slice(7), bytes: 1, frame: 'f', load_priority: 1,
  regulatory: { layer: 1 }, ...extra });
const ASSETS = [asset('asset.doc_000', 'document', INFORME),
  asset('asset.img_000', 'image2d', FOTO, { media_type: 'image/jpeg', projection: { type: 'intraoral_photo' } }),
  asset('asset.img_001', 'image2d', PERIAPICAL, { media_type: 'image/png', projection: { type: 'periapical' } }),
  asset('asset.record', 'document', `sha256:${'d'.repeat(64)}`, { uri: 'clinical/record.json', media_type: 'application/json' }),
  asset('asset.seg_teeth', 'derived_seg', `sha256:${'e'.repeat(64)}`, { uri: 'derived/seg_teeth.bin' })];

/** Como lo escribe el emisor: cada valor, con lo suyo. */
const DEL_INFORME = { regulatory: { layer: 1 }, derivation: 'deterministic', confidence: 0.9, agent: 'report-agent@0.3.1',
  source_ref: INFORME, observed: null };
/** La tarjeta del 23 con esos valores. */
const ficha = (valores: object, idioma: Idioma = 'es'): string => pintaFicha(23,
  leeClinico({ schema: 'uos-clinical/2.0', teeth: [{ fdi: '23', ...valores }] }, (x) => x).teeth[0], { idioma, assets: ASSETS });
/** Lo que se lee al abrir de dónde sale el primer valor, línea a línea. */
const lineas = (html: string, cual = 0): string[] => [...html.split('<details class="origen">')[cual + 1]!.split('</details>')[0]!
  .matchAll(/<div><dt[^>]*>(.*?)<\/dt><dd>(.*?)<\/dd><\/div>/g)].map(([, dt, dd]) => `${texto(dt!)}: ${texto(dd!)}`);

describe('de dónde sale cada valor', () => {
  it('va pegado a él y en palabras, en los dos idiomas', () => {
    const html = ficha({ n_roots: { value: 1, ...DEL_INFORME } }), en = ficha({ n_roots: { value: 1, ...DEL_INFORME } }, 'en');
    expect(texto(html)).toMatch(/^Pieza 23 raíces 1 de dónde sale /);
    expect(lineas(html)).toEqual([
      'Sale de: el informe · asset.doc_000 · sha256:aaaaaaaaaaaa…',
      'Lo leyó o calculó: report-agent · versión 0.3.1 · con una regla fija',
      'Qué es: copiado de un documento · Capa 1',
      'Cuánto se fía de que sea de este diente: 0,90 de 1',
      'De qué día es: no consta',
    ]);
    expect(texto(en)).toMatch(/^Tooth 23 roots 1 where it comes from /);
    expect(lineas(en)).toEqual([
      'Comes from: the report · asset.doc_000 · sha256:aaaaaaaaaaaa…',
      'Read or computed by: report-agent · version 0.3.1 · by a fixed rule',
      'What it is: copied from a document · Layer 1',
      'How sure it is that it belongs to this tooth: 0.90 out of 1',
      'Date: not on record',
    ]);
    for (const h of [html, en]) expect(texto(h)).not.toMatch(/[{}"]|n_roots|deterministic/);
  });

  it('la huella entera sale al pasar por encima', () => {
    expect(ficha({ ph: { value: 6.8, ...DEL_INFORME } })).toContain(`<code title="${INFORME}">sha256:aaaaaaaaaaaa…</code>`);
  });

  it('distingue lo que propuso un modelo, lo que calculó un programa y de qué originales', () => {
    const de = (extra: object) => lineas(ficha({ n_canals: { value: 2, ...DEL_INFORME, ...extra } }));
    expect(de({ derivation: 'inferred', regulatory: { layer: 3 }, confidence: 0.6 })).toEqual(expect.arrayContaining([
      'Lo leyó o calculó: report-agent · versión 0.3.1 · con un modelo', 'Qué es: propuesto por un modelo · Capa 3',
      'Cuánto se fía de que sea de este diente: 0,60 de 1 · por debajo de 0,7: hay que revisarlo']));
    expect(de({ regulatory: { layer: 2 } })).toContain('Qué es: calculado por un programa · Capa 2');
    expect(de({ regulatory: { layer: 3 }, source_ref: undefined, derived_from: [FOTO, 'asset.seg_teeth', PERIAPICAL] }))
      .toEqual(expect.arrayContaining(['Qué es: calculado por un programa con lo que dijo un modelo · Capa 3',
        'Sale de: una foto · asset.img_000 · sha256:bbbbbbbbbbbb… los números de diente que puso un modelo · asset.seg_teeth '
        + 'una imagen (periapical) · asset.img_001 · sha256:cccccccccccc…']));
    expect(de({ source_refs: [INFORME, `sha256:${'d'.repeat(64)}`, `sha256:${'9'.repeat(64)}`], observed: '2026-01-15' }))
      .toEqual(expect.arrayContaining(['Sale de: el informe · asset.doc_000 · sha256:aaaaaaaaaaaa… la ficha del caso · '
        + 'asset.record · sha256:dddddddddddd… un original que el caso no declara · sha256:999999999999…', 'De qué día es: 15 ene 2026']));
  });

  it('lo que no viene se dice, y lo que no se conoce o no se entiende sale tal cual', () => {
    expect(lineas(ficha({ ph: { value: 7 } }))).toEqual(['Sale de: no consta',
      'Lo leyó o calculó: no consta · no consta si con una regla o con un modelo', 'Qué es: no consta · su Capa no consta',
      'Cuánto se fía de que sea de este diente: no consta', 'De qué día es: no consta']);
    expect(lineas(ficha({ ph: { value: 7, ...DEL_INFORME, agent: 'lector', page: 2, confidence: 'alta', derivation: 'a ojo',
      regulatory: { layer: 1, note: 'algo' } } }))).toEqual(['Sale de: el informe · asset.doc_000 · sha256:aaaaaaaaaaaa…',
      'Lo leyó o calculó: lector · su versión no consta · no consta si con una regla o con un modelo',
      'Qué es: copiado de un documento · Capa 1', 'Cuánto se fía de que sea de este diente: no consta', 'De qué día es: no consta',
      'derivation: "a ojo"', 'confidence: "alta"', 'page: 2', 'regulatory.note: "algo"']);
  });

  it('si se leyó más de un valor, los demás salen también con lo suyo', () => {
    const html = ficha({ n_roots: { value: 2, ...DEL_INFORME, selection: 'last-observation-unreviewed',
      alternatives: [{ value: 1, ...DEL_INFORME, agent: 'otro@1' }] } });
    expect(texto(html)).toMatch(/raíces 2 de dónde sale .* raíces · otro valor 1 de dónde sale .* otro · versión 1/);
    expect(lineas(html)).toContain('Por qué este valor: hay más de uno: se enseña el último leído, y nadie lo ha revisado');
    expect(lineas(html, 1).join()).not.toContain('Por qué este valor');
  });

  it('cada hallazgo lleva lo suyo, y los de antes, que no lo traen, salen igual', () => {
    const html = ficha({ findings: { value: [{ display: 'caries', provenance: DEL_INFORME },
      { display: 'restauracion', provenance: { ...DEL_INFORME, agent: 'otro@2' } }] } });
    expect(texto(html)).toMatch(/hallazgos caries de dónde sale .* restauración de dónde sale /);
    expect([lineas(html)[1], lineas(html, 1)[1]]).toEqual(['Lo leyó o calculó: report-agent · versión 0.3.1 · con una regla fija',
      'Lo leyó o calculó: otro · versión 2 · con una regla fija']);
    expect(texto(ficha({ findings: ['caries', 'fractura'], n_roots: 1 }))).toBe('Pieza 23 raíces 1 hallazgos caries fractura');
  });

  it('cada hallazgo se lee con su nombre, con el código al pasar por encima; el que no se conoce, tal cual', () => {
    const findings = ['ausente', 'caries', 'restauracion', 'calculo_pulpar', 'perdida_osea_periodontal', 'aparato_ortodoncico',
      'fractura_vertical', 'constructor'];
    const nombres = (idioma: Idioma): string[] => [...ficha({ findings }, idioma).matchAll(/<li><span title="(.*?)">(.*?)<\/span><\/li>/g)]
      .map(([, codigo, nombre], i) => { expect(codigo).toBe(findings[i]); return nombre!; });
    expect(nombres('es')).toEqual(['ausente', 'caries', 'restauración', 'cálculo pulpar', 'pérdida ósea periodontal',
      'aparato de ortodoncia', 'fractura_vertical', 'constructor']);
    expect(nombres('en')).toEqual(['missing', 'caries', 'restoration', 'pulp stone', 'periodontal bone loss',
      'orthodontic appliance', 'fractura_vertical', 'constructor']);
    const punto = (idioma: Idioma): string => /class="hall" title="(.*?)"/.exec(renderToStaticMarkup(createElement(ProveedorIdioma,
      { value: idioma }, createElement(Odontograma, { seleccionada: null, alPulsar() {}, casos: [
        { piezas: new Map([['26', pieza({ findings: ['caries', 'perdida_osea_periodontal'] })]]), segmentadas: [26], inferencias: [] } as never] }))))![1]!;
    expect([punto('es'), punto('en')]).toEqual(['caries, pérdida ósea periodontal', 'caries, periodontal bone loss']);
  });

  it('el del color va debajo de sus tonos, con la luz que se le ha quitado y sin repetirlos', () => {
    const value = { space: 'CIELAB', cervical: [74, 5, 24], middle: [76, 3, 22], incisal: [72, 2, 19], from_photo: FOTO,
      n_pixels: 26282, measured: true, note: 'lo que NO es', illumination_slope: [0.811, 0.776, 0.93] };
    const html = ficha({ color: { value, regulatory: { layer: 2 }, derivation: 'deterministic', derived_from: [FOTO], observed: null } });
    expect(texto(html)).toContain('CIELAB · 26.282 px · sha256:bbbbbbbbbbbb… ⚠️ lo que NO es de dónde sale');
    expect(lineas(html)).toEqual(['Sale de: una foto · asset.img_000 · sha256:bbbbbbbbbbbb…', 'Lo leyó o calculó: no consta · con una regla fija',
      'Qué es: calculado por un programa · Capa 2', 'Cuánto se fía de que sea de este diente: no consta', 'De qué día es: no consta',
      'Luz del flash que se le ha descontado, por canal: 0,81 · 0,78 · 0,93']);
    expect(lineas(ficha({ color: { value: { ...value, measured: false } } }))).toContain('measured: false');
  });
});

describe('la ficha de una pieza', () => {
  it('en inglés traduce las etiquetas y deja los datos del contenedor tal cual', () => {
    const html = pintaFicha(26, pieza({ findings: ['caries'], n_roots: 3, confidence: 0.62, agent: 'clinical-agent' }), { idioma: 'en' });
    expect(texto(html)).toBe('Tooth 26 roots 3 findings caries clinical-agent · '
      + 'How sure it is that it belongs to this tooth: 0.62 out of 1 · below 0.7: it needs review');
  });

  it('dice qué falta', () => {
    expect(texto(pintaFicha(18, undefined, { idioma: 'en', segmentada: false })))
      .toBe('Tooth 18 the report does not mention this tooth the segmentation did not find it');
  });
});

describe('lo que propuso un modelo, en la ficha de la pieza', () => {
  const inferida = (extra: Partial<InferenciaClinica> = {}): InferenciaClinica => ({
    id: 'asset.clinical_inferred_000', capa: 3, modelo: 'lector', pesos: null,
    fuentes: ['asset.doc_000'], sinResolver: false, medidas: [],
    piezas: new Map([['26', pieza({ n_canals: 4 })]]), ...extra,
  });
  const pinta = (inferencias: InferenciaClinica[], piezas = new Map([['26', pieza({ n_roots: 3 })]])) =>
    renderToStaticMarkup(createElement(ProveedorIdioma, { value: 'es' }, createElement(Ficha, {
      seleccion: { tipo: 'pieza', fdi: 26 }, alCerrar: () => {},
      caso: { hayEtiquetas: true, piezas, inferencias, segmentadas: [26], segmentador: 'x', etiquetas: null,
        segmentaciones: [], frontera: null, margen: null, manifiesto: { assets: ASSETS } } as unknown as Caso,
    })));

  it('va en su propio bloque, con su Capa, su modelo y su fuente, después de lo transcrito', () => {
    const html = pinta([inferida()]);
    const [informe, modelo] = html.split('class="inferida"');
    expect(texto(informe!)).toContain('raíces 3');
    expect(texto(informe!)).not.toContain('conductos');
    expect(texto(`<${modelo}`)).toMatch(/Capa 3 lo propuso un modelo.*conductos 4.*modelo lector · sale de asset\.doc_000/);
  });

  it('dice cuándo no se sabe de qué documento sale, y no toca las demás piezas', () => {
    expect(texto(pinta([inferida({ sinResolver: true, fuentes: [] })])))
      .toContain('el emisor no identifica de qué documento sale');
    expect(pinta([inferida({ piezas: new Map([['11', pieza()]]) })])).not.toContain('inferida');
  });
});

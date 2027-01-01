import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { Caso } from '../src/app/Caso';
import { leeSegmentaciones, type Segmentacion } from '../src/app/Segmentacion';
import { Ficha } from '../src/app/ui/Ficha';
import { ProveedorIdioma, type Idioma } from '../src/app/ui/idioma';
import { PanelClinico } from '../src/app/ui/PanelClinico';
import { PanelContenedor } from '../src/app/ui/PanelContenedor';
import { leeClinico, type Medida } from '../src/uos/Clinico';
import { leeInferencias } from '../src/uos/Inferencia';
import { NodeFileReader } from '../src/uos/NodeReader';
import { BlobReader } from '../src/uos/Reader';
import { UosLoader } from '../src/uos/UosLoader';
import { casoSintetico, enEtiquetas } from './sintetico/caso';

/**
 * Cuánto puede fallar una medida y quién corrigió el borde de un diente, desde el contenedor hasta lo
 * que se lee. Lo que guardan estos tests: que lo que no se sabe, lo que nadie ha declarado y el cero
 * no se confundan, y que lo que hizo una persona no salga a nombre del modelo, ni al revés.
 */

const abre = async (claves?: object): Promise<UosLoader> => UosLoader.abrir(new BlobReader(new Blob([
  await casoSintetico({ porCorona: 4, paso: 6,
    ...(claves ? { cambia: enEtiquetas('asset.seg_appearance', claves) } : {}) }) as BlobPart])));
const pinta = <P extends object>(que: ComponentType<P>, props: P, idioma: Idioma = 'es'): string =>
  renderToStaticMarkup(createElement(ProveedorIdioma, { value: idioma }, createElement(que, props)));
/** El texto que se lee, sin etiquetas. */
const texto = (h: string): string => h.replace(/<[^>]+>/g, ' ').replaceAll('&lt;', '<').replaceAll('&gt;', '>')
  .replaceAll('&quot;', '"').replaceAll('&amp;', '&').replace(/\s+/g, ' ').replaceAll(' .', '.').trim();

describe('el error de una medida', () => {
  const medida = (extra: object = {}) => ({ name: 'resalte', value: 2.5, unit: 'mm', side: null,
    normal_min: null, normal_max: null, out_of_range: false, text: '', ...extra });
  const error = { kind: 'precision', value: 0.42, method: 'con un solo incisivo' };
  const clinico = (...measurements: object[]) => leeClinico(
    { schema: 'uos-clinical/2.0', teeth: [], measurements, vocabulary: 'v' }, (x) => x);
  const panel = (medidas: object[], idioma?: Idioma) =>
    pinta(PanelClinico, { clinico: clinico(...medidas), inferencias: [] }, idioma);
  /** El renglón de la primera medida. */
  const renglon = (extra: object, idioma?: Idioma) =>
    texto(/<ul class="medidas"><li[^>]*>(.*?)<\/li>/s.exec(panel([medida(extra)], idioma))![1]!);
  const NADIE = 'Donde no se dice el error, nadie lo ha declarado. No quiere decir que sea cero.';

  it('el de precisión dice qué es, y que no quiere decir que el número sea correcto', () => {
    expect(renglon({ error })).toBe('resalte 2.5mm —–— Error de precisión: 0.42mm. Es cuánto cambia el número al '
      + 'medirlo de otra forma. No dice si es correcto. Cómo se calculó: con un solo incisivo');
    expect(renglon({ error })).not.toContain('±');
  });

  it('el de exactitud es otra cosa, y un cero se dice', () => {
    expect(renglon({ error: { kind: 'accuracy', value: 0, method: 'contra un calibre' } }))
      .toContain('Error de exactitud: 0mm. Es cuánto se aparta el número de una medida de referencia independiente. '
        + 'Cómo se calculó: contra un calibre');
  });

  it('si se intentó y no se conoce, dice eso y por qué. No sale ningún número', () => {
    const t = renglon({ error: { kind: 'accuracy', value: null, method: 'no hay con qué compararla' } });
    expect(t).toMatch(/Error de exactitud: se intentó calcular y no se conoce, que no es lo mismo que cero\..* Por qué no se conoce: no hay con qué compararla$/);
    expect(t.replace('2.5mm', '')).not.toMatch(/\d/);
  });

  it('sin él sale como siempre', () => {
    const sin = panel([medida(), medida({ out_of_range: true, normal_min: 0, normal_max: 2 })]);
    expect(sin).toContain('<ul class="medidas"><li class="">resalte  <b>2.5mm</b> <span class="b">—–—</span> </li>'
      + '<li class="fuera">resalte  <b>2.5mm</b> <span class="b">0–2</span> <span class="l3">fuera</span></li></ul>');
    expect(sin).not.toMatch(/error|declarado/i);
  });

  it('si unas lo declaran y otras no, dice una vez qué quiere decir el silencio', () => {
    expect(texto(panel([medida({ error }), medida(), medida()])).split(NADIE)).toHaveLength(2);
    expect(texto(panel([medida({ error }), medida({ error: { ...error, value: null } })]))).not.toContain(NADIE);
  });

  it('uno que no se entiende no se confunde con que no lo haya', () => {
    expect(renglon({ error: { ...error, kind: 'tolerance' } }))
      .toMatch(/Trae un error escrito de una forma que este visor no entiende\.$/);
  });

  it('en inglés, con lo que escribió el emisor tal cual y como texto', () => {
    expect(renglon({ error: { ...error, method: '<b>a mano</b>' } }, 'en'))
      .toBe('resalte 2.5mm —–— Precision error: 0.42mm. It is how much the number changes when measured another way. '
        + 'It does not say whether it is right. How it was worked out: <b>a mano</b>');
    expect(renglon({ error: { ...error, kind: 'accuracy', value: null } }, 'en')).toMatch(
      /Accuracy error: someone tried to work it out and it is not known, which is not the same as zero\..*independent reference measurement\. Why it is not known:/);
  });

  it('el de una medida que propuso un modelo sale con ella, en su bloque', async () => {
    const { inferencias } = await leeInferencias(await abre());
    const [delInforme, delModelo] = pinta(PanelClinico, { clinico: clinico(medida()), inferencias }).split('class="inferida"');
    expect(delInforme).not.toContain('Error');
    expect(texto(`<${delModelo}`)).toMatch(/medida que propuso un modelo 7mm —–— Error de precisión: 0.4mm\..*modelo lector-sintetico/);
    // La del informe no lo declara, y eso se dice aunque estén en dos listas.
    expect(texto(`<${delModelo}`)).toContain(NADIE);
    expect(inferencias.flatMap((x) => x.medidas).map((m: Medida) => m.error?.kind)).toEqual(['precision']);
  });
});

describe('el borde que corrigió una persona', () => {
  const de16 = { by: 'dentist', date: '2026-11-04', source: 'Curvas <b>cerradas</b>', vertices_changed: 1932 };
  const corregida = { model_output: 'changed', corrections: { 16: de16 } };
  const segmentaciones = async (claves?: object) => leeSegmentaciones(await abre(claves));

  const ficha = (suyas: readonly Segmentacion[], fdi = 16, idioma?: Idioma) => pinta(Ficha, {
    seleccion: { tipo: 'pieza', fdi }, alCerrar: () => {},
    caso: { hayEtiquetas: true, piezas: new Map(), inferencias: [], segmentadas: [11, 16], segmentador: 'un-modelo',
      etiquetas: 'asset.seg_appearance', segmentaciones: suyas, frontera: null, margen: null } as unknown as Caso,
  }, idioma);

  it('lo dice su tarjeta: quién, cuándo y que el número sigue siendo del modelo', async () => {
    const t = texto(ficha(await segmentaciones(corregida)));
    expect(t).toMatch(/segmentada por un-modelo · Capa 3 Su borde en el escaneo lo corrigió una persona: dentista, 4 nov 2026\. El número del diente sigue siendo del modelo\./);
    expect(t).toMatch(/El borde nuevo sale de: Curvas <b>cerradas<\/b> · 1932 vértices cambiados · asset\.seg_appearance$/);
    expect(texto(ficha(await segmentaciones(corregida), 16, 'en'))).toMatch(
      /A person corrected its border in the scan: dentist, Nov 4, 2026\. The tooth number is still the model’s\. The new border comes from: Curvas <b>cerradas<\/b> · 1,932 vertices changed/);
  });

  it('si lo declaran dos, vale la que numera lo que se ve', async () => {
    const [suya] = (await segmentaciones(corregida)).filter((s) => s.id === 'asset.seg_appearance');
    const otra = { ...suya!, id: 'asset.seg_otra', bordes: new Map([[16, { ...suya!.bordes.get(16)!, por: 'technician' as const }]]) };
    for (const todas of [[otra, suya!], [suya!, otra]]) expect(texto(ficha(todas))).toContain('una persona: dentista');
  });

  it('no lo dice de los demás, ni de uno que la segmentación no trae', async () => {
    const [con, sin] = [await segmentaciones(corregida), await segmentaciones()];
    expect(ficha(con, 11)).toBe(ficha(sin, 11));
    const de26 = await segmentaciones({ ...corregida, corrections: { 26: de16 } });
    expect(ficha(de26, 26)).toBe(ficha(sin, 26));
  });

  it('no enseña un papel que no sea de los tres, ni se calla lo que falta', async () => {
    const t = texto(ficha(await segmentaciones({ corrections: { 16: { by: 'Alguien Con Nombre', vertices_changed: 1 } } })));
    expect(t).toMatch(/lo corrigió una persona: no dice su papel, sin fecha\. El número del diente sigue siendo del modelo\. · 1 vértice cambiado ·/);
    expect(t).not.toContain('Alguien Con Nombre');
  });

  it('si alguien cambió las etiquetas y no lo declara, lo dice de todas sin atribuirlo a nadie', async () => {
    const suyas = await segmentaciones({ model_output: 'changed' });
    for (const fdi of [11, 16]) {
      const t = texto(ficha(suyas, fdi));
      expect(t).toContain('Alguien cambió la segmentación después del modelo, y el contenedor no dice quién ni en qué dientes · asset.seg_appearance');
      expect(t).not.toContain('corrigió');
    }
    expect(texto(ficha(suyas, 11, 'en'))).toContain('Someone changed the segmentation after the model');
  });

  it('si no hay nada que decir de un diente, su tarjeta es la de siempre', async () => {
    const siempre = ficha(await segmentaciones());
    expect(siempre).not.toMatch(/corrigió|cambió/);
    for (const model_output of ['unchanged', 'unverifiable']) {
      expect(ficha(await segmentaciones({ model_output }))).toBe(siempre);
    }
  });

  describe('en «Contenedor»', () => {
    const hoja = async (claves?: object, idioma?: Idioma) => pinta(PanelContenedor, { caso: {
      uos: { porPrioridad: [] }, deVisita: {}, manifiesto: { registrations: [] }, reparos: [], fidelidad: null,
      formato: { version: '0.4', lectura: 'propia', extensiones: [], traducciones: [] },
      segmentaciones: (await segmentaciones(claves)).filter((s) => s.id === 'asset.seg_appearance'),
    } as unknown as Caso }, idioma);
    /** Las filas que van detrás de la del margen, que es la última de siempre. */
    const filas = async (claves?: object, idioma?: Idioma) =>
      texto((await hoja(claves, idioma)).split(/(?:no se ejecutó|not run)<\/span><\/dd>/)[1]!.split('</dl>')[0]!);

    it('salen todos los dientes corregidos, en orden', async () => {
      const dos = { model_output: 'changed', corrections: { 26: { ...de16, by: 'hygienist' }, 16: de16 } };
      expect(await filas(dos)).toBe('etiquetas alguien las cambió después del modelo borde corregido '
        + '16 · dentista, 4 nov 2026 · 1932 vértices cambiados · Curvas <b>cerradas</b> '
        + '26 · higienista, 4 nov 2026 · 1932 vértices cambiados · Curvas <b>cerradas</b>');
    });

    it.each([
      ['unchanged', 'las que escribió el modelo, comprobado con su hash'],
      ['unverifiable', 'no se puede comprobar si alguien las cambió: el modelo no dejó su hash'],
      ['changed', 'alguien las cambió después del modelo · no dice quién ni en qué dientes'],
      ['lo-que-venga', 'lo-que-venga'],
    ])('dice si son las del modelo: %s', async (model_output, dicho) => {
      expect(await filas({ model_output })).toBe(`etiquetas ${dicho}`);
    });

    it('sin las claves no hay filas de más, y en inglés dice lo mismo', async () => {
      expect(await filas()).toBe('');
      expect(await filas(corregida, 'en')).toBe('labels someone changed them after the model corrected border '
        + '16 · dentist, Nov 4, 2026 · 1,932 vertices changed · Curvas <b>cerradas</b>');
      expect(await filas({ model_output: 'unverifiable' }, 'en'))
        .toBe('labels it cannot be checked whether anyone changed them: the model left no hash');
    });
  });
});

/** El contenedor de prueba que escribe el exportador de referencia, si su repositorio está a mano. */
const FORMATO = process.env['UOS_FORMATO'];
const DE_PRUEBA = join(FORMATO ?? '', 'fixtures/uos-0.4/error-and-correction.uos');

describe.runIf(FORMATO && existsSync(DE_PRUEBA))('contra el repositorio del formato', () => {
  it('lee los errores y los bordes de su contenedor de prueba', async () => {
    const uos = await UosLoader.abrir(new NodeFileReader(DE_PRUEBA));
    const errores = (ms: readonly Medida[]) => ms.map((m) => m.error && [m.error.kind, m.error.value]);
    const suInforme = uos.de('document').find((a) => a.id === 'asset.clinical')!;
    const informe = leeClinico(JSON.parse(new TextDecoder().decode(await uos.bytes(suInforme))), uos.canonico);
    expect(errores(informe.measurements)).toEqual([['accuracy', null], undefined]);
    const { inferencias } = await leeInferencias(uos);
    expect(inferencias.map((x) => errores(x.medidas))).toEqual([[['precision', 0.42]]]);
    const [suya] = await leeSegmentaciones(uos);
    expect([suya!.salida, [...suya!.bordes].map(([fdi, b]) => [fdi, b.por, b.fecha, b.vertices])])
      .toEqual(['changed', [[16, 'dentist', '2026-12-30', 29], [26, 'dentist', '2026-12-30', 29]]]);
  });
});

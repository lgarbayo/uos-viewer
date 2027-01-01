import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Caso } from '../src/app/Caso';
import { Ficha } from '../src/app/ui/Ficha';
import { ProveedorIdioma, type Idioma } from '../src/app/ui/idioma';
import { EsquinaFicha, PanelFichaCaso } from '../src/app/ui/PanelFichaCaso';
import { CAMPOS, leeFicha, type FichaLeida } from '../src/uos/FichaCaso';
import type { InferenciaClinica } from '../src/uos/Inferencia';
import type { Manifiesto } from '../src/uos/Manifest';
import { BlobReader } from '../src/uos/Reader';
import { UosLoader } from '../src/uos/UosLoader';
import type { DescripcionUos } from './sintetico/contenedor';
import { CONVENIOS_DEL_SPEC, dato, fichaSintetica, hueco, soloFicha } from './sintetico/ficha';

/**
 * Lo que se LEE de la ficha del caso. Lo que guardan estos tests: que un hueco no se lea como un «no»,
 * que lo de una persona, lo del informe y lo de un modelo no se mezclen, y que nada del fichero llegue
 * a la página como HTML.
 */

interface Leida { ficha: FichaLeida; manifiesto: Manifiesto }
type Cambios = Parameters<typeof fichaSintetica>[0];
async function lee(cambios: Cambios, cambia?: (d: DescripcionUos) => DescripcionUos): Promise<Leida> {
  const uos = await UosLoader.abrir(new BlobReader(new Blob(
    [await soloFicha(fichaSintetica(cambios), cambia) as BlobPart])));
  return { ficha: (await leeFicha(uos))!, manifiesto: uos.manifiesto };
}
const html = (que: Parameters<typeof createElement>[0], props: object, idioma: Idioma): string =>
  renderToStaticMarkup(createElement(ProveedorIdioma, { value: idioma }, createElement(que, props)));
/** El texto que se lee, sin etiquetas. */
const texto = (h: string): string => h.replace(/<[^>]+>/g, ' ').replaceAll('&lt;', '<').replaceAll('&gt;', '>')
  .replaceAll('&quot;', '"').replaceAll('&amp;', '&').replace(/\s+/g, ' ').trim();

const panel = async (cambios: Cambios, idioma: Idioma = 'es', cambia?: (d: DescripcionUos) => DescripcionUos) =>
  html(PanelFichaCaso as never, { ...await lee(cambios, cambia), visita: 'v1' }, idioma);
/** El panel de una ficha que sólo lleva esas entradas. */
const conDatos = (entries: object[], idioma?: Idioma) => panel({ entries, notices: [] }, idioma);
/** El renglón de un campo. */
const renglon = (h: string, nombre: string): string =>
  texto(h.split('<li><span class="campo-ficha">').find((r) => texto(r.split('</span>')[0]!) === nombre) ?? '');

describe('los cuatro estados y el blanco', () => {
  const ENTRADAS = [dato('sex', { value: 'female' }), dato('pain', { status: 'absent' }),
    dato('hba1c', { status: 'unknown' }), dato('diabetes', { status: 'not_asked' })];

  it.each([['es', 'no lo tiene', 'no se sabe', 'no se preguntó', 'en blanco'],
    ['en', 'none', 'not known', 'not asked', 'blank']] as const)(
    'se distinguen por el signo, la palabra y el borde, y no sólo por el color (%s)', async (idioma, ...palabras) => {
      const h = await conDatos(ENTRADAS, idioma);
      const leyenda = h.split('class="leyenda-estados nota">')[1]!.split('</ul>')[0]!;
      const marcas = [...leyenda.matchAll(/class="estado-dato (\w+)"[^>]*><i aria-hidden="true">(.)<\/i> ([^<]+)</g)];
      expect(marcas.map(([, clase, , palabra]) => [clase, palabra])).toEqual(
        ['absent', 'unknown', 'not_asked', 'blank'].map((clase, i) => [clase, palabras[i]]));
      expect(new Set(marcas.map((m) => m[2])).size).toBe(4);
    });

  it('cada dato lleva el suyo', async () => {
    const h = await conDatos(ENTRADAS);
    expect(renglon(h, 'Sexo')).toContain('mujer dentista · 15 ene 2026');
    expect(renglon(h, 'Dolor')).toContain('∅ No le duele');
    expect(renglon(h, 'HbA1c, el azúcar medio en sangre')).toContain('? no se sabe');
    expect(renglon(h, 'Diabetes')).toContain('… no se preguntó');
  });

  it('lo que nadie ha contestado se dice en blanco, y no como que no lo hay', async () => {
    const h = await conDatos([dato('diabetes', { status: 'not_asked' })]);
    const [, salud = ''] = /<h4>Salud<\/h4>(.*?)<\/section>/s.exec(h) ?? [];
    expect(texto(salud)).toMatch(/□ en blanco \d+ preguntas más .*Alergia: a qué/);
    expect(renglon(h, 'Alergia: a qué')).toBe('');
    expect(texto(h)).toMatch(/□ en blanco Nadie ha contestado a nada de: La visita · Hábitos · Dientes/);
  });

  it('«no lo tiene» se dice con la frase de cada campo', async () => {
    expect(renglon(await conDatos([dato('allergy', { status: 'absent' })]), 'Alergia: a qué'))
      .toContain('∅ Ninguna alergia conocida');
    expect(renglon(await conDatos([dato('pain', { status: 'absent' })], 'en'), 'Pain')).toContain('∅ no ');
  });
});

describe('lo que falta', () => {
  it('primero lo que bloquea, luego lo que avisa y al final lo que no se pudo comprobar', async () => {
    const h = await panel({});
    const listas = h.split('<div class="huecos ').slice(1).map((x) =>
      [x.split('"')[0], x.split('</ul>')[0]!.match(/<li>/g)?.length]);
    expect(listas).toEqual([['block', 3], ['warn', 3], ['unchecked', 1]]);
    const t = texto(h);
    expect(t).toMatch(/^El caso se envía para: segunda opinión Bloquea · 3/);
    // Con a qué diente se refiere, y sin repetir los seis puntos de cada uno.
    expect(t).toContain('Sondaje : □ en blanco 17 15 14 (los seis puntos) Lo pide: NHS South West');
    expect(t).toContain('Cuándo empezó el problema o Desde cuándo le duele :');
    expect(t).toContain('Diabetes : … no se preguntó');
    expect(t).toMatch(/Fármaco que puede dañar el hueso de la mandíbula : no consta, y de eso depende si hace falta: Vía del/);
  });

  it('es una propuesta sin revisar, y encuentra huecos y no errores. También si está vacía', async () => {
    for (const notices of [undefined, []]) {
      const t = texto(await panel(notices ? { notices } : {}));
      expect(t).toContain('Esta lista es una propuesta, y ningún dentista la ha revisado todavía. Encuentra huecos, no errores');
    }
    expect(texto(await panel({ notices: [] }))).toContain('no apuntó que falte nada para ese envío');
    expect(texto(await panel({ notices: [], purpose: undefined }))).toContain('no se sabe si falta algo');
    expect(texto(await panel({}, 'en'))).toContain('no dentist has reviewed it yet. It finds gaps, not mistakes');
  });

  it('dice de qué encargo, qué opción falta y qué datos no llevan su fecha', async () => {
    const F = 'https://example.org/norma';
    const h = await panel({ notices: [
      hueco(['delivery_date'], F, { targets: [{ order: 2 }] }),
      hueco(['enclosure'], F, { action: 'block', values: ['lower_arch|bite'], targets: [{ order: 1 }] }),
      hueco(['observed'], F, { values: ['inr', 'hba1c'] }),
      hueco(['inr'], F, { state: 'outdated' }),
      hueco(['pain'], F, { state: 'unchecked' }),
      hueco([], F, { state: 'unusual', note: 'Algo que el catálogo no trae.' }),
      hueco(['campo_de_mañana'], F)] });
    const t = texto(h);
    expect(t).toContain('Fecha de entrega : □ en blanco encargo 2');
    expect(t).toContain('Qué se adjunta : falta arcada de abajo o mordida encargo 1');
    expect(t).toContain('no lo llevan: INR; HbA1c, el azúcar medio en sangre');
    expect(t).toContain('INR : consta, pero es antiguo');
    expect(t).toContain('Dolor : no consta Lo pide');
    expect(t).toContain('Algo que el catálogo no trae.');
    expect(t).toContain('campo_de_mañana : □ en blanco');
    // La dirección se nombra. No es un enlace: de esta página no se sale.
    expect(t).toContain(`Lo pide: ${F}`);
    expect(h).not.toContain('<a ');
  });

  it('con dos diagnósticos, el hueco dice de cuál es, y el dato también', async () => {
    const certeza = (item: number) => dato('diagnosis_certainty', { value: 'confirmed', target: { item } });
    const falta = (...targets: object[]) => [hueco(['diagnosis_certainty'], 'https://x.org', { action: 'block', targets })];
    const h = await panel({ entries: [certeza(1)], notices: falta({ item: 2 }) });
    expect(texto(h)).toContain('Certeza del diagnóstico : □ en blanco n.º 2 Lo pide');
    // En el dato, una sola vez: delante de su valor, tenga sitio o no.
    expect(renglon(h, 'Certeza del diagnóstico')).toMatch(/^Certeza del diagnóstico n\.º 1 confirmado dentista/);
    expect(renglon(await conDatos([dato('diagnosis_certainty', { value: 'confirmed', target: { tooth: '16', item: 2 } })]),
      'Certeza del diagnóstico')).toMatch(/^Certeza del diagnóstico n\.º 2 confirmado 16 dentista/);
    // Dos huecos del mismo diente son dos, y van con su diente.
    expect(texto(await panel({ entries: [], notices: falta({ tooth: '16' }, { tooth: '16', item: 2 }) })))
      .toContain('□ en blanco 16 · n.º 1; 16 · n.º 2 Lo pide');
    // Con uno solo no hace falta.
    expect(texto(await panel({ entries: [], notices: falta({ item: 1 }) }))).toContain('□ en blanco Lo pide');
  });

  it('una frase que no es de un campo sale en español, también la de un recordatorio', async () => {
    const h = await panel({ notices: [hueco(['request_type'], 'https://x.org', { state: 'unchecked',
      note: 'Pregnancy or breastfeeding is asked right before the exposure.' })] });
    expect(texto(h)).toMatch(/: no consta\. Embarazo o lactancia: se pregunta justo antes de la prueba\. Lo pide/);
    expect(h).not.toContain('Pregnancy');
  });

  it('para qué se envía lo dice sólo el contenedor. Si calla, el de la ficha no vale en su lugar', async () => {
    const calla = (cambios: Cambios, idioma?: Idioma) => panel(cambios, idioma, (d) => ({ ...d, destino: undefined }));
    expect(texto(await calla({}))).toMatch(
      /^El contenedor no dice para qué se envía\. La ficha se comprobó para segunda opinión\. Bloquea/);
    expect(texto(await calla({}, 'en'))).toMatch(
      /^The container does not say what it is sent for\. The record was checked for second opinion\. Blocks/);
    for (const h of [await calla({}), await calla({ purpose: undefined })]) {
      expect(texto(h)).not.toContain('El caso se envía para');
      expect(texto(h)).not.toContain('otro envío');
    }
    expect(texto(await calla({ purpose: undefined, notices: [] }))).toMatch(
      /^El contenedor no dice para qué se envía\. La ficha no dice para qué envío se comprobó/);
  });

  it('un destino que no conoce sale tal cual, y uno que no es un texto no rompe la página', async () => {
    for (const raro of ['__proto__', 'constructor', 'otro_uso']) {
      expect(texto(await panel({}, 'es', (d) => ({ ...d, destino: raro })))).toContain(`El caso se envía para: ${raro} `);
    }
    expect(texto(await panel({}, 'es', (d) => ({ ...d, destino: { uso: 'x' } as never }))))
      .toMatch(/^El contenedor no dice para qué se envía/);
    expect(renglon(await conDatos([dato('inr', { value: 2, unit: '__proto__', reviewed: true })]), 'INR')).toContain('2 __proto__');
  });

  it('si se calculó para otro envío, lo dice', async () => {
    const t = texto(await panel({}, 'es', (d) => ({ ...d, destino: 'treatment' })));
    expect(t).toMatch(/El caso se envía para: tratamiento Lo que falta se calculó para otro envío\. .*segunda opinión/);
    expect(texto(await panel({}))).not.toContain('otro envío');
  });
});

describe('lo que escribió una persona se pinta como texto', () => {
  const MALO = '<img src=x onerror=alert(1)><b>hola</b>';

  it('nunca como HTML, venga donde venga', async () => {
    const h = await panel({ entries: [dato('visit_reason', { value: MALO, reviewed: true }),
      dato(MALO, { value: MALO, reviewed: true }),
      dato('mobility', { value: '2', scale: MALO, reviewed: true, target: { tooth: '16' } })],
    notices: [hueco([MALO], `https://x.org/${'<b>'}`, { note: MALO, values: [MALO] })] });
    expect(h).not.toMatch(/<img|<b>hola|onerror=alert\(1\)>[^&]/);
    expect(h).toContain('&lt;img src=x onerror=alert(1)&gt;&lt;b&gt;hola&lt;/b&gt;');
    expect(renglon(h, 'Motivo de la visita, con palabras del paciente')).toContain(MALO);
  });

  it('el que nadie ha revisado sale plegado, y avisa de que puede nombrar a alguien', async () => {
    const h = await conDatos([dato('visit_reason', { value: 'texto revisado', reviewed: true }),
      dato('symptoms', { value: 'texto sin revisar', reviewed: false })]);
    expect(h).toContain('<details class="sin-revisar"><summary>Sin revisar: puede nombrar a alguien</summary>'
      + '<bdi class="valor">texto sin revisar</bdi></details>');
    expect(h.match(/texto sin revisar/g)).toHaveLength(1);
    expect(h.match(/sin-revisar/g)).toHaveLength(1);
    expect(h).not.toMatch(/<details[^>]* open/);
  });

  it('un campo que no conoce sale con su nombre tal cual', async () => {
    const h = await conDatos([dato('campo_de_mañana', { value: 3 })]);
    expect(h).toContain('<h4>Campos que este visor no conoce</h4>');
    expect(renglon(h, 'campo_de_mañana')).toContain('3 este visor no conoce el campo dentista · 15 ene 2026');
  });
});

describe('cómo se dice un dato', () => {
  it('con su sitio, su unidad y su signo, y junto lo que es la misma respuesta', async () => {
    const h = await panel({});
    expect(renglon(h, 'Estado de la pieza')).toContain(
      'presente 17 16 15 14 13 12 11 21 22 23 24 25 26 27 ausente 18 28 copiado por el programa');
    // El margen de la encía sin su signo no dice nada: +2 es retirada y -1, crecida.
    expect(renglon(h, 'Margen de la encía, positivo si está retirada')).toContain(
      '+2 mm 16 (mesiovestibular, distovestibular) +3 mm 16 (vestibular) -1 mm 16 (lingual)');
    expect(renglon(h, 'Caries')).toContain('∅ Sin caries toda la boca');
    // Cada dosis dice de qué medicamento es.
    expect(renglon(h, 'Dosis')).toContain('n.º 1 10 mg al día n.º 2 ? no se sabe');
    expect(renglon(h, 'Movilidad de la pieza')).toContain('2 · Miller 16');
  });

  it('cada respuesta dice quién la puso y cuándo, aunque sea del mismo campo', async () => {
    const h = await conDatos([dato('inr', { value: 2.4 }), dato('allergy', { status: 'absent' }),
      dato('tooth_status', { value: 'present', target: { tooth: '16' } }),
      dato('tooth_status', { value: 'present', target: { tooth: '15' }, author: 'hygienist', observed: '2025-11-03' }),
      dato('tooth_status', { value: 'present', target: { tooth: '14' }, author: undefined, observed: undefined })]);
    expect(renglon(h, 'Estado de la pieza')).toMatch(
      /presente 16 dentista · 15 ene 2026 presente 15 higienista · 3 nov 2025 presente 14 no dice quién · sin fecha/);
  });

  it('del diente entero y de una cara suya se dicen los dos', async () => {
    const caries = (target: object) => dato('caries', { status: 'absent', target: { tooth: '16', ...target } });
    const h = await conDatos([caries({}), caries({ surface: 'O' }), dato('caries', { value: true, target: { tooth: '15' } })]);
    expect(renglon(h, 'Caries')).toContain('∅ Sin caries 16 (el diente entero, cara oclusal) sí 15');
  });

  it('una fecha que no existe sale tal cual y marcada, y no como otra', async () => {
    const h = await conDatos([dato('image_date', { value: '2026-02-31', target: { image: '1' } })]);
    expect(renglon(h, 'Fecha de la imagen')).toMatch(/ 2026-02-31 el formato no admite esta respuesta aquí/);
    expect(h).not.toMatch(/mar 2026|sin-revisar/);
    expect(renglon(await conDatos([dato('image_date', { value: '2026-02-28', target: { image: '1' } })]),
      'Fecha de la imagen')).toContain('28 feb 2026');
  });

  it('un «no lo tiene» que no va ahí se marca, como un valor', async () => {
    const h = await conDatos([dato('diabetes', { status: 'absent', target: { tooth: '16' } })]);
    expect(renglon(h, 'Diabetes')).toMatch(/∅ .* 16 el formato no admite esta respuesta aquí/);
  });

  it('una nota sin su escala no enseña el número, y dice por qué', async () => {
    const h = await conDatos([dato('mobility', { value: '3', target: { tooth: '16' } })]);
    expect(renglon(h, 'Movilidad de la pieza')).toMatch(/^Movilidad de la pieza no se enseña 16 es una nota y no dice su escala/);
    expect(h).not.toContain('class="valor">3');
  });

  it('en inglés, la aclaración de la tabla va detrás del nombre', async () => {
    const margen = dato('gingival_margin', { value: 2, unit: 'mm', target: { tooth: '16', site: 'B' } });
    expect(texto(await conDatos([margen], 'en'))).toContain(
      'Gum margin to the cement-enamel junction · positive when the gum has receded +2 mm 16 (buccal)');
  });

  it('lo que la tabla le dice a quien rellena la ficha no se le dice a quien la lee', async () => {
    const h = texto(await conDatos([dato('tooth_status', { value: 'present', target: { tooth: '16' } }), dato('inr', { value: 2.4 }),
      dato('caries_extent', { value: 'enamel', target: { tooth: '16' } }), dato('shade', { value: 'A2', scale: 'VITA classical',
        target: { order: 1 } })], 'en'));
    for (const nombre of ['State of the tooth present', 'INR 2.4', 'Deepest tissue reached enamel', 'Body shade A2']) expect(h).toContain(nombre);
    for (const [field, c] of CAMPOS) expect(c.es + c.en, field).not.toMatch(/not_asked|absent is|the last three|date of the entry|the tab is|solo el número/);
  });

  it('un signo se explica sólo si el valor lo lleva, en los dos idiomas', async () => {
    const con = (value: string, idioma?: Idioma) => conDatos([dato('gum_screening', { value, scale: 'BPE',
      target: { sextant: 'upper_right' } })], idioma);
    expect(renglon(await con('3*'), 'Revisión rápida de encías')).toMatch(/^Revisión rápida de encías 3\* · BPE · \* es que hay furca arriba/);
    expect(renglon(await con('X'), 'Revisión rápida de encías')).toMatch(/ X · BPE · X es que no se puede puntuar arriba/);
    expect(renglon(await con('3'), 'Revisión rápida de encías')).toMatch(/ 3 · BPE arriba/);
    expect(texto(await con('3*', 'en'))).toContain('Gum screening 3* · BPE · * means there is furcation upper');
    expect(texto(await con('3', 'en'))).toContain('Gum screening 3 · BPE upper');
  });

  it('en inglés, no tenerlo dice lo que quiere decir en ese campo si la tabla lo trae', async () => {
    const h = texto(await conDatos([dato('probing_depth', { status: 'absent', target: { tooth: '16', site: 'B' } }),
      dato('caries', { status: 'absent', target: { tooth: '16' } })], 'en'));
    expect(h).toContain('Probing depth ∅ Probed and below what the chart records');
    expect(h).toContain('Caries ∅ no');
  });

  it('cada encargo va por separado', async () => {
    const h = await conDatos([dato('work_type', { value: 'crown', target: { order: 1 } }),
      dato('work_type', { value: 'bridge', target: { order: 2 } })]);
    expect(texto(h)).toMatch(/encargo 1 Tipo de trabajo corona .* encargo 2 Tipo de trabajo puente/);
  });

  it('todos los campos, los grupos y las opciones tienen nombre en los dos idiomas', async () => {
    const [es, en] = [texto(await conDatos([])), texto(await conDatos([], 'en'))];
    for (const grupo of new Set([...CAMPOS.values()].map((c) => c.grupo).filter(Boolean))) {
      if (![...CAMPOS.values()].some((c) => c.grupo === grupo && !['attribute', 'manifest'].includes(c.tipo))) continue;
      expect(en).toContain(grupo);
      expect(es).not.toContain(grupo);
    }
    for (const [field, c] of CAMPOS) {
      expect([c.es, c.en, ...Object.values(c.opciones ?? {})].every((x) => /\S/.test(x)), field).toBe(true);
    }
    const h = await conDatos([dato('image_kind', { value: 'cbct', target: { image: '1' } }),
      dato('cardiovascular_risk', { value: 'anything' })], 'en');
    expect(texto(h)).toContain('CBCT');
  });
});

describe('una ficha que no es de fiar', () => {
  it('dice por qué y no enseña ni un dato suyo', async () => {
    const { ficha, manifiesto } = await lee({ conventions: { ...CONVENIOS_DEL_SPEC, overjet: 'al revés' } });
    const pinta = (idioma: Idioma) => texto(html(PanelFichaCaso as never, { ficha, manifiesto, visita: 'v1' }, idioma));
    expect(pinta('es')).toMatch(/^No se enseña ningún dato de esta ficha No lleva el texto exacto de los convenios\. De él depende el signo de la encía/);
    expect(pinta('en')).toMatch(/^Nothing from this record is shown/);
    for (const suyo of ['Enalapril', 'mujer', 'segunda opinión', 'Bloquea']) expect(pinta('es')).not.toContain(suyo);
    expect(texto(html(EsquinaFicha as never, { ficha, manifiesto, visita: 'v1', puesto: 'ar2' }, 'es')))
      .toBe('Ficha del caso no se enseña');
    expect(pinta('es')).toContain('Pide a quien te lo envió que lo vuelva a exportar.');
  });

  describe('por http', () => {
    afterEach(() => { vi.unstubAllGlobals(); });

    it('dice que no la ha podido comprobar, y no que haya cambiado', async () => {
      const uos = await UosLoader.abrir(new BlobReader(new Blob([await soloFicha(fichaSintetica()) as BlobPart])));
      vi.stubGlobal('crypto', {});
      const leida = { ficha: await leeFicha(uos), manifiesto: uos.manifiesto, visita: 'v1' };
      const es = texto(html(PanelFichaCaso as never, leida, 'es'));
      expect(es).toMatch(/^No se enseña ningún dato de esta ficha No se ha podido comprobar que el fichero sea el/);
      expect(es).toContain('Abre el visor por https');
      expect(es).not.toMatch(/ha cambiado|estropeado|vuelva a exportar|Enalapril/);
      expect(texto(html(PanelFichaCaso as never, leida, 'en'))).toContain('Open the viewer over https');
    });
  });

  it('una anotación personal no se enseña, y se avisa', async () => {
    const h = await conDatos([dato('symptoms', { value: 'secreto', reviewed: true, personal: true }),
      dato('caries', { value: true, author: 'model', target: { tooth: '16', surface: 'O' } })]);
    expect(texto(h)).toContain('El fichero trae una anotación personal del clínico, que no debería viajar. No se enseña.');
    expect(texto(h)).toContain('Un dato lo propuso un modelo.');
    expect(h).not.toContain('secreto');
    expect(renglon(h, 'Caries')).toBe('');
  });

  it('la esquina cuenta lo más grave que hay dentro', async () => {
    const esquina = async (cambios: Cambios, idioma: Idioma = 'es') =>
      html(EsquinaFicha as never, { ...await lee(cambios), visita: 'v1', puesto: 'ar3' }, idioma);
    expect(texto(await esquina({}))).toBe('Ficha del caso 59 datos · 3 huecos bloquean');
    expect(await esquina({})).toContain('aviso-grave');
    const avisa = await esquina({ notices: [hueco(['alcohol'], 'https://x.org')], entries: [dato('pain', { value: true })] });
    expect(texto(avisa)).toBe('Ficha del caso 1 dato · 1 aviso');
    expect(avisa).not.toContain('aviso-grave');
    expect(texto(await esquina({ notices: [] }, 'en'))).toBe('Dental record 59 entries');
  });

  it('y en la otra visita dice que es de otra, sin contar lo que no es suyo', async () => {
    const { ficha, manifiesto } = await lee({});
    const visits = [{ id: 'v1', date: '2026-01-15' }, { id: 'v2', date: '2026-12-10' }];
    const esquina = (visita: string, idioma: Idioma = 'es') => html(EsquinaFicha as never,
      { ficha, manifiesto: { ...manifiesto, visits }, visita, puesto: 'ar3' }, idioma);
    expect(texto(esquina('v1'))).toBe('Ficha del caso 59 datos · 3 huecos bloquean');
    expect(texto(esquina('v2'))).toBe('Ficha del caso de otra visita');
    expect(texto(esquina('v2', 'en'))).toBe('Dental record of another visit');
    expect(esquina('v2')).not.toContain('aviso-grave');
  });
});

describe('la ficha en la tarjeta de un diente', () => {
  const inferencia: InferenciaClinica = { id: 'asset.clinical_inferred_000', capa: 3, modelo: 'lector', pesos: null,
    fuentes: ['asset.clinical'], sinResolver: false, medidas: [],
    piezas: new Map([['16', { fdi: '16', findings: [], n_canals: 4 }]]) } as never;
  const tarjeta = (leida: Partial<Leida>, fdi: number, extra: object = {}, idioma: Idioma = 'es') => html(Ficha as never, {
    seleccion: { tipo: 'pieza', fdi }, alCerrar: () => {}, caso: { hayEtiquetas: true, inferencias: [inferencia],
      piezas: new Map([['16', { fdi: '16', findings: [], n_roots: 3 }]]), segmentadas: [15, 16, 46], segmentador: 'x',
      etiquetas: null, segmentaciones: [], frontera: null, margen: null, ficha: null, visita: { id: 'v1' },
      manifiesto: { assets: [] },
      ...leida, ...extra } as unknown as Caso }, idioma);

  it('va en su propio bloque: ni con el informe ni con lo que propuso un modelo', async () => {
    const h = tarjeta(await lee({}), 16);
    const [informe, resto] = h.split('<div class="de-la-ficha">');
    const [ficha, modelo] = resto!.split('class="inferida"');
    expect(texto(informe!)).toContain('raíces 3');
    expect(texto(modelo!)).toContain('conductos 4');
    expect(texto(ficha!)).toMatch(/^Ficha del caso · no es el informe, ni lo propuso un modelo/);
    expect(texto(ficha!)).toContain('Movilidad de la pieza 2 · Miller dentista · 15 ene 2026');
    for (const otra of [informe!, modelo!]) expect(texto(otra)).not.toContain('Movilidad');
    expect(texto(ficha!)).not.toMatch(/raíces 3|conductos/);
  });

  it('dice lo suyo, lo de su zona aparte, y qué falta de ella', async () => {
    const t = texto(tarjeta(await lee({}), 15));
    expect(t).toContain('Estado de la pieza presente');
    expect(t).toMatch(/Dicho de toda la boca o de su zona: Caries ∅ Sin caries toda la boca .* Revisión rápida de encías 4 · BPE/);
    expect(t).toContain('Falta de esta pieza: Bloquea · Sondaje : □ en blanco los seis puntos');
    // Lo de la 16 no es suyo.
    expect(t).not.toMatch(/Movilidad|amalgama/);
  });

  it('de lo que falta dice si bloquea o sólo avisa, y que es una propuesta', async () => {
    const F = 'https://x.org';
    const leida = await lee({ entries: [], notices: [hueco(['mobility'], F, { targets: [{ tooth: '16' }] }),
      hueco(['furcation'], F, { state: 'unchecked', targets: [{ tooth: '16' }] }),
      hueco(['tooth_status'], F, { action: 'block', targets: [{ tooth: '15' }, { tooth: '16' }] })] });
    expect(texto(tarjeta(leida, 16))).toMatch(new RegExp('Falta de esta pieza: Bloquea · Estado de la pieza .*'
      + 'Avisa · Movilidad de la pieza .*Sin comprobar · .*Esta lista es una propuesta, y ningún dentista la ha revisado'));
    expect(texto(tarjeta(leida, 16, {}, 'en'))).toMatch(/Blocks · State of the tooth .*no dentist has reviewed it yet/);
    // Sin huecos suyos no hay lista de la que hablar.
    expect(texto(tarjeta(leida, 14))).not.toMatch(/Falta de esta pieza|propuesta/);
  });

  it('y lo que se le pide al laboratorio para ella', async () => {
    const encargo = (order: number, type: string) => dato('work_type', { value: type, target: { order } });
    const h = tarjeta(await lee({ notices: [], entries: [encargo(1, 'crown'), encargo(2, 'bridge'),
      dato('shade', { value: 'A2', scale: 'VITA classical', target: { order: 1, tooth: '16' } })] }), 16);
    expect(texto(h)).toContain('Color A2 · VITA classical encargo 1');
    expect(texto(h)).toContain('lo demás de su encargo encargo 1 Tipo de trabajo corona');
    expect(texto(h)).not.toContain('puente');
  });

  it('que no conste nada de ella no es que esté sana', async () => {
    const nada = await lee({ entries: [], notices: [] });
    expect(texto(tarjeta(nada, 46))).toContain('La ficha no dice nada de esta pieza. No quiere decir que esté sana: está en blanco.');
    expect(texto(tarjeta(await lee({}), 16))).toContain('Lo que no sale aquí no consta de esta pieza. No quiere decir que esté sana.');
    expect(texto(tarjeta(nada, 46, {}, 'en'))).toContain('That does not mean it is healthy: it is blank.');
  });

  it('sin ficha queda como estaba, y una rechazada o de otra visita no enseña nada', async () => {
    expect(tarjeta({}, 16)).not.toMatch(/de-la-ficha|con-ficha|Ficha del caso/);
    const mala = texto(tarjeta(await lee({ conventions: {} }), 16));
    expect(mala).toContain('La ficha no se enseña.');
    const leida = await lee({});
    const visits = [{ id: 'v1', date: '2026-01-15' }, { id: 'v2', date: '2026-12-10' }];
    const otra = texto(tarjeta({ ...leida, manifiesto: { ...leida.manifiesto, visits } }, 16, { visita: visits[1] }));
    expect(otra).toContain('La ficha que trae el contenedor es de otra visita.');
    for (const t of [mala, otra]) expect(t).not.toMatch(/Movilidad|Sondaje/);
    // Y en su panel, de cuál es.
    expect(texto(html(PanelFichaCaso as never, { ...leida, manifiesto: { ...leida.manifiesto, visits }, visita: 'v2' }, 'es')))
      .toMatch(/^Esta ficha es de otra visita: 15 ene 2026\./);
  });
});

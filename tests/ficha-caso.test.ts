import { Box3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { abreCaso } from '../src/app/Caso';
import type { Visor } from '../src/app/Visor';
import {
  deLaPieza, esDeOtraVisita, leeFicha, reparosDeFicha, sextanteDe, type Dato, type FichaLeida,
} from '../src/uos/FichaCaso';
import { BlobReader } from '../src/uos/Reader';
import { UosLoader } from '../src/uos/UosLoader';
import { casoSintetico, type OpcionesCaso } from './sintetico/caso';
import type { DescripcionUos } from './sintetico/contenedor';
import { CONVENIOS_DEL_SPEC, dato, fichaSintetica, hueco, soloFicha } from './sintetico/ficha';

/**
 * La ficha del caso, desde el contenedor escrito hasta lo que se enseña. Lo que guardan estos tests:
 * que no se diga nada que el fichero no diga, y que uno que no es de fiar no enseñe ni un dato.
 */

const abre = async (bytes: Uint8Array | Promise<Uint8Array>): Promise<UosLoader> =>
  UosLoader.abrir(new BlobReader(new Blob([await bytes as BlobPart])));
/** Lee una ficha escrita en un contenedor de verdad, con su huella. */
const lee = async (ficha: object | string, cambia?: (d: DescripcionUos) => DescripcionUos): Promise<FichaLeida> =>
  (await leeFicha(await abre(soloFicha(ficha, cambia))))!;
type Aceptada = Extract<FichaLeida, { rechazo: null }>;
const aceptada = async (...a: Parameters<typeof lee>): Promise<Aceptada> => {
  const f = await lee(...a);
  expect(f.rechazo).toBeNull();
  return f as Aceptada;
};
/** Los datos de una ficha que sólo lleva esas entradas. */
const datos = async (entries: object[], ...a: [Parameters<typeof soloFicha>[1]?]): Promise<readonly Dato[]> =>
  (await aceptada(fichaSintetica({ entries, notices: [] }), ...a)).datos;
const uno = async (entrada: object, ...a: [Parameters<typeof soloFicha>[1]?]): Promise<Dato> =>
  (await datos([entrada], ...a))[0]!;

describe('lo que dice la ficha', () => {
  it('los cuatro estados se leen como vienen, y lo que está en blanco no aparece', async () => {
    const ds = await datos([dato('pain', { value: true }), dato('allergy', { status: 'absent' }),
      dato('hba1c', { status: 'unknown' }), dato('diabetes', { status: 'not_asked' })]);
    expect(ds.map((d) => [d.field, d.status, d.value])).toEqual([['pain', 'known', true],
      ['allergy', 'absent', undefined], ['hba1c', 'unknown', undefined], ['diabetes', 'not_asked', undefined]]);
    // Nadie ha contestado por el tabaco. Ni sale como dato ni se completa con un «no».
    expect(ds.some((d) => d.field === 'tobacco')).toBe(false);
  });

  it('conserva el valor, la unidad, la escala, el sitio, quién y cuándo', async () => {
    const [sondaje, movilidad] = await datos([
      dato('probing_depth', { value: 6, unit: 'mm', target: { tooth: '16', site: 'MB' } }),
      dato('mobility', { value: '2', scale: 'Miller', target: { tooth: '16' }, author: 'hygienist',
        observed: '2025-11-03', source_ref: 'clinical/record.json' })]);
    expect(sondaje).toEqual({ field: 'probing_depth', status: 'known', value: 6, unit: 'mm',
      target: { tooth: '16', site: 'MB' }, author: 'dentist', observed: '2026-01-15', pegas: [], sinRevisar: false });
    expect(movilidad).toMatchObject({ value: '2', scale: 'Miller', author: 'hygienist',
      observed: '2025-11-03', de: 'asset.record' });
  });

  it('lo que falta sale tal como está apuntado: el visor no lo calcula ni lo ordena aquí', async () => {
    const f = await aceptada(fichaSintetica());
    expect(f.destino).toBe('second_opinion');
    expect(f.huecos.map((h) => [h.action, h.state, h.fields[0]])).toEqual([
      ['warn', 'unchecked', 'bone_drug'], ['warn', 'not_asked', 'diabetes'], ['block', 'blank', 'tooth_status'],
      ['warn', 'blank', 'alcohol'], ['block', 'blank', 'problem_onset'], ['warn', 'blank', 'gum_screening'],
      ['block', 'blank', 'probing_depth']]);
    // La misma ficha sin avisos no los echa de menos, aunque los blancos sean los mismos.
    expect((await aceptada(fichaSintetica({ notices: [] }))).huecos).toEqual([]);
  });

  it('con dos diagnósticos, cada dato y cada hueco dicen de cuál son. Con uno, el número sobra', async () => {
    const numeros = async (entries: object[], ...targets: object[]) => {
      const f = await aceptada(fichaSintetica({ entries,
        notices: [hueco(['diagnosis_certainty'], 'https://x.org', { targets })] }));
      return [f.datos.map((d) => d.target.item), f.huecos[0]!.targets.map((l) => l.item)];
    };
    const certeza = (target: object) => dato('diagnosis_certainty', { value: 'confirmed', target });
    const tabaco = dato('tobacco', { value: 'never' });
    // El primero puede venir sin número. Lo que no se repite no lo lleva nunca.
    expect(await numeros([certeza({}), tabaco], { item: 2 })).toEqual([[1, undefined], [2]]);
    expect(await numeros([certeza({ item: 2 }), tabaco], {}, { tooth: '16' })).toEqual([[2, undefined], [1, 1]]);
    expect(await numeros([certeza({ item: 1 }), tabaco], { item: 1 })).toEqual([[undefined, undefined], [undefined]]);
    // Que haya dos fármacos del hueso no numera el único diagnóstico, ni el hueso que falta en la 16.
    const farmaco = dato('bone_drug', { value: 'algo', reviewed: true, target: { item: 2 } });
    const hueso = dato('bone_loss_percent', { value: 30, unit: '%', target: { tooth: '16' } });
    expect(await numeros([certeza({}), farmaco, hueso], { item: 1 })).toEqual([[undefined, 2, undefined], [undefined]]);
  });

  it('la ficha inventada cumple la norma: ni un reparo', async () => {
    const uos = await abre(soloFicha(fichaSintetica()));
    const f = (await leeFicha(uos)) as Aceptada;
    expect(f.datos.filter((d) => d.pegas.length)).toEqual([]);
    expect([...uos.reparos, ...reparosDeFicha(f, uos.manifiesto)]).toEqual([]);
  });

  it('sin ficha no hay nada que decir', async () => {
    const uos = await abre(soloFicha('', (d) => ({ ...d, extensiones: [], assets: [] })));
    expect(await leeFicha(uos)).toBeNull();
  });
});

describe('una ficha que no es de fiar no enseña ni un dato', () => {
  const con = (cambios: Parameters<typeof fichaSintetica>[0]) => lee(fichaSintetica(cambios));
  const convenios = (cambios: object) => con({ conventions: { ...CONVENIOS_DEL_SPEC, ...cambios } });
  /** Que se rechaza por eso, y que ni un dato ha salido del lector. */
  async function rechaza(f: Promise<FichaLeida>, motivo: string, detalle: unknown = expect.any(String)) {
    expect(await f).toEqual({ visita: 'v1', rechazo: { motivo, detalle } });
  }

  it('con otro texto en `conventions`, por poco que cambie: decide el signo de la encía', async () => {
    const encia = CONVENIOS_DEL_SPEC.gingival_margin;
    await rechaza(convenios({ gingival_margin: encia.replace('positive', 'negative') }), 'convenios', '`gingival_margin`');
    await rechaza(convenios({ gingival_margin: `${encia}.` }), 'convenios', '`gingival_margin`');
    await rechaza(convenios({ overbite: undefined }), 'convenios', '`overbite`');
    await rechaza(convenios({ otra: 'algo' }), 'convenios', 'una clave de más');
    await rechaza(con({ conventions: undefined }), 'convenios');
    // El orden de las claves no cambia lo que dicen.
    expect((await con({ conventions: Object.fromEntries(Object.entries(CONVENIOS_DEL_SPEC).reverse()) })).rechazo)
      .toBeNull();
  });

  it('si no es el fichero que declara el manifiesto', async () => {
    const bytes = await soloFicha(fichaSintetica());
    const [antes, despues] = ['"Miller"', '"Millar"'].map((t) => new TextEncoder().encode(t));
    const i = Buffer.from(bytes).indexOf(antes!);
    expect(i).toBeGreaterThan(0);
    bytes.set(despues!, i);
    await rechaza(leeFicha(await abre(bytes)) as Promise<FichaLeida>, 'huella');
  });

  describe('por http', () => {
    afterEach(() => { vi.unstubAllGlobals(); });

    it('no se puede comprobar, que no es lo mismo que haber cambiado', async () => {
      const uos = await abre(soloFicha(fichaSintetica()));
      vi.stubGlobal('crypto', {});
      await rechaza(leeFicha(uos) as Promise<FichaLeida>, 'sinComprobar', expect.stringContaining('en https'));
    });
  });

  it('si el contenedor dice que la trae y no está', async () => {
    const uos = await abre(soloFicha('', (d) => ({ ...d, assets: [] })));
    expect(await leeFicha(uos)).toEqual({ visita: null, rechazo: { motivo: 'falta', detalle: '' } });
    // Declarada como asset, y el ZIP no la lleva.
    const roto = { canonico: (x: string) => x, manifiesto: uos.manifiesto, bytes: () => Promise.reject(new Error()) };
    const assets = [{ id: 'a', uri: 'clinical/record.json', visit: 'v1' }];
    await rechaza(leeFicha({ ...roto, manifiesto: { ...uos.manifiesto, assets } } as never) as Promise<FichaLeida>, 'falta');
  });

  it('si es de una versión que no conoce', async () => {
    await rechaza(con({ schema: 'uos-record/1.1' }), 'version');
    await rechaza(lee(fichaSintetica(), (d) => ({ ...d,
      extensiones: d.extensiones!.map((e) => ({ ...e, version: '2.0' })) })), 'version');
  });

  it.each([
    ['no es JSON', '{"schema": "uos-record/1.0", García'],
    ['no es un objeto', '["uos-record/1.0"]'],
    ['no dice su esquema', { schema: undefined }],
    ['lleva una clave que no existe', { garcia: 1 }],
    ['los avisos no son una lista', { notices: {} }],
    ['una entrada lleva una clave que no existe', { entries: [dato('pain', { value: true, garcia: 1 })] }],
    ['un estado que no existe', { entries: [dato('pain', { status: 'García' })] }],
    ['`known` sin valor', { entries: [dato('pain')] }],
    ['un valor que no va con su estado', { entries: [dato('allergy', { status: 'absent', value: 'García' })] }],
    ['un punto de la encía sin su diente', { entries: [dato('pain', { value: true, target: { site: 'MB' } })] }],
    ['un diente que no existe', { entries: [dato('mobility', { status: 'absent', target: { tooth: '19' } })] }],
    ['una fecha que no existe', { entries: [dato('pain', { value: true, observed: '2026-02-30' })] }],
    ['quien lo puso es un nombre', { entries: [dato('pain', { value: true, author: 'Dra. García' })] }],
    ['un aviso con otra acción', { notices: [hueco(['pain'], 'https://x.org', { action: 'remind' })] }],
    ['una fuente que no es una dirección web', { notices: [hueco(['pain'], 'javascript:alert(1)')] }],
  ] as const)('si no tiene la forma: %s', async (_que, que) => {
    const f = await lee(typeof que === 'string' ? que : fichaSintetica(que));
    expect(f).toEqual({ visita: 'v1', rechazo: { motivo: 'forma', detalle: expect.any(String) } });
    // El mensaje dice dónde y nunca qué: ahí puede ir el nombre de alguien.
    expect(JSON.stringify(f)).not.toMatch(/garc[ií]a/i);
  });
});

describe('lo que incumple un dato se dice, y los demás se siguen leyendo', () => {
  const pegas = async (entrada: object, ...a: [Parameters<typeof soloFicha>[1]?]) => (await uno(entrada, ...a)).pegas;
  const en = (tooth: string, resto: object = {}) => ({ target: { tooth, ...resto } });

  it('una nota sin su escala no se enseña: un 2 de movilidad no es lo mismo en todas', async () => {
    const [sin, con] = await datos([dato('mobility', { value: '2', ...en('16') }),
      dato('mobility', { value: '2', scale: 'Miller', ...en('17') })]);
    expect(sin).not.toHaveProperty('value');
    expect(sin!.pegas).toEqual(['escala']);
    expect(con).toMatchObject({ value: '2', pegas: [] });
    expect(await pegas(dato('mobility', { value: '7', scale: 'Miller', ...en('16') }))).toEqual(['valor']);
    // El ICDAS sólo tiene la suya. La movilidad se puede decir en otra.
    const icdas = (scale: string) => pegas(dato('icdas', { value: '3', scale, ...en('16', { surface: 'O' }) }));
    expect(await icdas('ICDAS')).toEqual([]);
    expect(await icdas('Otra')).toEqual(['medida']);
    expect(await pegas(dato('mobility', { value: '2', scale: 'Otra', ...en('16') }))).toEqual([]);
  });

  it('un campo que no conoce se queda con su nombre, y no se calla', async () => {
    // `observed` y `patient_code` están en la tabla, y ninguno de los dos es una entrada.
    for (const field of ['campo_de_mañana', 'constructor', '__proto__', 'observed', 'patient_code']) {
      expect(await uno(dato(field, { value: 'algo', reviewed: true }))).toMatchObject({
        field, value: 'algo', pegas: ['desconocido'] });
    }
  });

  it('lo que no es una respuesta de ese campo, o no dice de qué diente es', async () => {
    const presente = (target: object) => pegas(dato('tooth_status', { value: 'present', target }));
    expect(await presente({ tooth: '16' })).toEqual([]);
    // Un «falta» sin diente se leería de toda la boca.
    expect(await presente({})).toEqual(['valor']);
    expect(await presente({ tooth: '16', item: 2 })).toEqual(['valor']);
    expect(await pegas(dato('tooth_status', { value: 'floja', reviewed: true, ...en('16') }))).toEqual(['valor']);
    expect(await pegas(dato('birth_year', { status: 'absent' }))).toEqual(['valor']);
    expect(await pegas(dato('bite_file', { status: 'absent', target: { order: 1 } }))).toEqual(['valor']);
    expect(await pegas(dato('pain', { value: false }))).toEqual(['valor']);
  });

  it('sin valor puede hablar de algo más ancho, y no de cualquier sitio', async () => {
    const en = (field: string, target: object, status = 'absent') => pegas(dato(field, { status, target }));
    // «No se sondó» puede ser de toda la boca, de una arcada, de un sextante o de un diente.
    for (const sitio of [{}, { arch: 'upper' }, { sextant: 'upper_right' }, { tooth: '16' }, { tooth: '16', site: 'B' }]) {
      expect(await en('probing_depth', sitio, 'not_asked'), JSON.stringify(sitio)).toEqual([]);
    }
    expect(await en('shade', { order: 1, arch: 'upper' })).toEqual([]);
    // La diabetes no es de un diente, un sondaje no es de una cara, y un encargo no tiene arcada.
    for (const [campo, sitio] of [['diabetes', { tooth: '16' }], ['probing_depth', { tooth: '16', surface: 'O' }],
      ['gum_screening', { tooth: '16' }], ['bridge_joined', { order: 1, arch: 'upper' }], ['pain', { item: 2 }]] as const) {
      expect(await en(campo, sitio), campo).toEqual(['valor']);
      expect(await en(campo, sitio, 'not_asked'), campo).toEqual(['valor']);
    }
  });

  it('la unidad, el año y los números que no caben', async () => {
    const sondaje = (extra: object) => pegas(dato('probing_depth', { value: 6, ...en('16', { site: 'B' }), ...extra }));
    expect(await sondaje({ unit: 'mm' })).toEqual([]);
    expect(await sondaje({})).toEqual(['medida']);
    expect(await sondaje({ unit: 'mm', value: 600 })).toEqual(['valor']);
    expect(await sondaje({ unit: 'mm', observed: '1026-01-15' })).toEqual(['fecha']);
  });

  it('dos respuestas a lo mismo, o «ninguna alergia» y una alergia', async () => {
    const repetidas = async (...entradas: object[]) => (await datos(entradas)).map((d) => d.pegas);
    const alergia = (sitio: object) => dato('allergy', { value: 'Penicilina', reviewed: true, target: sitio });
    expect(await repetidas(alergia({}), alergia({ item: 1 }))).toEqual([['contradice'], ['contradice']]);
    expect(await repetidas(alergia({}), alergia({ item: 2 }))).toEqual([[], []]);
    expect(await repetidas(dato('allergy', { status: 'absent' }), alergia({ item: 2 })))
      .toEqual([['contradice'], ['contradice']]);
  });

  it('el nombre de un fichero que el caso no declara no sale del lector', async () => {
    const f = await aceptada(fichaSintetica({ entries: [
      dato('lesion_photo', { value: 'perez.jpg', target: { lesion: 1 } }),
      dato('image_kind', { value: 'photo', target: { image: 'perez.jpg' } }),
      dato('pain', { value: true, source_ref: 'informe-perez.pdf' }),
      // Una huella sí puede nombrar algo que no viaja, y un número, una imagen que no está.
      dato('symptoms', { status: 'unknown', source_ref: `sha256:${'a'.repeat(64)}` }),
      dato('image_side', { value: 'left', target: { image: '2' } })] }));
    expect(JSON.stringify(f)).not.toContain('perez');
    expect(f.datos.map((d) => d.pegas)).toEqual([['fichero'], ['fichero'], ['fichero'], [], []]);
    expect(f.datos[0]).not.toHaveProperty('value');
    expect(f.datos[4]!.target).toEqual({ image: '2' });
  });

  it('lo que lleva hasta el paciente, en un contenedor que dice no identificarlo', async () => {
    const serie = dato('implant_serial', { value: 'SN-1', reviewed: true, ...en('16') });
    expect(await uno(serie)).toMatchObject({ pegas: ['identifica'], sinRevisar: true });
    expect(await uno(serie, (d) => ({ ...d, phi: 'identified' }))).toMatchObject({ pegas: [], sinRevisar: false });
  });
});

describe('lo que puede nombrar a alguien', () => {
  it('un texto sale plegado si nadie consta que lo haya revisado', async () => {
    const sintomas = (extra: object) => uno(dato('symptoms', { value: 'algo', ...extra }));
    expect((await sintomas({ reviewed: false })).sinRevisar).toBe(true);
    expect((await sintomas({})).sinRevisar).toBe(true);
    expect((await sintomas({ reviewed: true })).sinRevisar).toBe(false);
  });

  it('y también todo lo que está escrito a mano y no se reconoce', async () => {
    const plegado = async (entrada: object) => (await uno(entrada)).sinRevisar;
    const movilidad = (scale: string) => dato('mobility', { value: '2', scale, target: { tooth: '16' } });
    expect(await plegado(dato('campo_de_mañana', { value: 'Juan Pérez' }))).toBe(true);
    expect(await plegado(dato('sex', { value: 'Juan Pérez' }))).toBe(true);
    expect(await plegado(movilidad('Juan Pérez'))).toBe(true);
    expect(await plegado(dato('inr', { value: 2, unit: 'Juan Pérez' }))).toBe(true);
    expect(await plegado(dato('tobacco_quit', { value: 'Juan Pérez' }))).toBe(true);
    expect(await plegado(dato('sex', { value: '2026-02-31' }))).toBe(true);
    // Un número, una fecha, exista o no, o una opción de la lista no pueden nombrar a nadie.
    expect(await plegado(dato('tobacco_quit', { value: '2026-02-31' }))).toBe(false);
    expect(await plegado(movilidad('Miller'))).toBe(false);
    expect(await plegado(dato('sex', { value: 'female' }))).toBe(false);
    expect(await plegado(dato('inr', { value: 2 }))).toBe(false);
  });

  it('un código sale a la vista si tiene la forma de los de su sistema: un nombre no la tiene', async () => {
    const codigo = async (value: string) => {
      const { pegas, sinRevisar } = await uno(dato('diagnosis_code', { value }));
      return [...pegas, sinRevisar];
    };
    for (const bueno of ['snomed|22298006', 'icd10es|K02.51', 'icd10es|2026|K02.51', 'icd10es|GZFZZZZ']) {
      expect(await codigo(bueno), bueno).toEqual([false]);
    }
    for (const malo of ['Juan Pérez', 'snomed|Pérez', 'icd10es|GARCÍAS', 'icd10es|GARCES1Z', 'icd10es|MARTELL', 'otro|K02.51']) {
      expect(await codigo(malo), malo).toEqual(['valor', true]);
    }
  });

  it('una anotación personal y lo que propuso un modelo no se leen: sólo se cuentan', async () => {
    const f = await aceptada(fichaSintetica({ entries: [dato('pain', { value: true }),
      dato('symptoms', { value: 'secreto', reviewed: true, personal: true }),
      dato('caries', { value: true, author: 'model', target: { tooth: '16', surface: 'O' } })] }));
    expect(f).toMatchObject({ personales: 1, deModelo: 1 });
    expect(f.datos.map((d) => d.field)).toEqual(['pain']);
    expect(JSON.stringify(f)).not.toContain('secreto');
  });
});

describe('lo que la ficha dice de un diente', () => {
  const de = async (fdi: string, entries: object[]) => {
    const { suyo, deSuZona, deSuEncargo } = deLaPieza(await datos(entries), fdi);
    const nombra = (ds: Dato[]) => ds.map((d) => d.field);
    return [nombra(suyo), nombra(deSuZona), nombra(deSuEncargo)];
  };

  it('lo que lo nombra, y no lo de su vecino ni lo del diente de más', async () => {
    const entradas = [dato('concern_teeth', { value: ['16', '24'] }),
      dato('caries', { value: true, target: { tooth: '16', surface: 'O' } }),
      dato('mobility', { status: 'absent', target: { tooth: '16', supernumerary: true } }),
      dato('tooth_status', { value: 'present', target: { tooth: '15' } }),
      dato('allergy', { status: 'absent' })];
    expect(await de('16', entradas)).toEqual([['concern_teeth', 'caries'], [], []]);
    expect(await de('24', entradas)).toEqual([['concern_teeth'], [], []]);
    expect(await de('36', entradas)).toEqual([[], [], []]);
  });

  it('lo que se dijo de su sextante, de su arcada o de toda la boca, aparte', async () => {
    const entradas = [dato('gum_screening', { value: '4', scale: 'BPE', target: { sextant: 'upper_right' } }),
      dato('probing_depth', { status: 'not_asked', target: { arch: 'upper' } }),
      dato('caries', { status: 'absent' }),
      // Un valor no se puede decir de toda la boca, y lo del paciente o de un encargo no es de un diente.
      dato('tooth_status', { value: 'present' }), dato('pain', { status: 'absent' }),
      dato('work_type', { status: 'unknown' }),
      // Un implante de la arcada tampoco: ahí la arcada dice dónde está.
      dato('implant_mobile', { status: 'absent', target: { arch: 'upper' } }),
      dato('implant_product', { value: 'X', target: { arch: 'upper' } })];
    expect(await de('16', entradas)).toEqual([[], ['gum_screening', 'probing_depth', 'caries'], []]);
    expect(await de('21', entradas)).toEqual([[], ['probing_depth', 'caries'], []]);
    expect(await de('46', entradas)).toEqual([[], ['caries'], []]);
  });

  it('y lo demás de su encargo: qué es y de qué, que se dice una vez para todo él', async () => {
    const entradas = [dato('work_teeth', { value: ['16'], target: { order: 1 } }),
      dato('work_type', { value: 'crown', target: { order: 1 } }),
      dato('shade', { value: 'A2', scale: 'VITA classical', target: { order: 1, tooth: '16' } }),
      dato('work_type', { value: 'bridge', target: { order: 2 } })];
    expect(await de('16', entradas)).toEqual([['work_teeth', 'shade'], [], ['work_type']]);
    expect(await de('15', entradas)).toEqual([[], [], []]);
  });

  it('el sextante de cada diente, también de leche', () => {
    expect(['18', '14', '13', '23', '24', '38', '33', '43', '44', '55', '63', '75', '84'].map(sextanteDe)).toEqual([
      'upper_right', 'upper_right', 'upper_front', 'upper_front', 'upper_left', 'lower_left', 'lower_front',
      'lower_front', 'lower_right', 'upper_right', 'upper_front', 'lower_left', 'lower_right']);
  });
});

it('la ficha es de una visita, y en las demás del contenedor es de otra', async () => {
  const f = await lee(fichaSintetica());
  const con = (...ids: string[]) => ({ visits: ids.map((id) => ({ id, date: '2026' })) }) as never;
  expect(esDeOtraVisita(f, con('v1', 'v2'), 'v2')).toBe(true);
  expect(esDeOtraVisita(f, con('v1', 'v2'), 'v1')).toBe(false);
  // Con una sola no hay con cuál confundirla, y si el fichero falta no se sabe de cuál era.
  expect(esDeOtraVisita(f, con('v3'), 'v3')).toBe(false);
  expect(esDeOtraVisita({ visita: null, rechazo: { motivo: 'falta', detalle: '' } }, con('v1', 'v2'), 'v2')).toBe(false);
});

describe('los reparos del contenedor', () => {
  const reparos = async (cambios: Parameters<typeof fichaSintetica>[0], cambia?: (d: DescripcionUos) => DescripcionUos) => {
    const uos = await abre(soloFicha(fichaSintetica({ entries: [], ...cambios }), cambia));
    return reparosDeFicha((await leeFicha(uos))!, uos.manifiesto).map((r) => `${r.grave ? '!' : ''}${r.texto}`);
  };

  it('dicen el campo y qué le pasa, y nunca el valor', async () => {
    const [escala, texto] = await reparos({ entries: [
      dato('mobility', { value: 'Pérez', target: { tooth: '16' } }), dato('sex', { value: 'Pérez' })] });
    expect(escala).toMatch(/^!Ficha del caso: `mobility`: es una nota y no dice su escala/);
    expect(texto).toMatch(/^!Ficha del caso: `sex`: el formato no admite esta respuesta/);
  });

  it('uno que no conoce no es un fallo: puede ser de una versión posterior', async () => {
    expect(await reparos({ entries: [dato('campo_de_mañana', { value: 1 })] }))
      .toEqual(['Ficha del caso: `campo_de_mañana`: este visor no conoce el campo.']);
  });

  it('cuentan lo que no debería haber viajado', async () => {
    expect(await reparos({ entries: [dato('symptoms', { value: 'secreto', personal: true }),
      dato('pain', { value: true, author: 'model' })] })).toEqual([
      expect.stringMatching(/^!.*trae 1 anotación\(es\) personal/), expect.stringMatching(/^!.*1 dato\(s\) los propuso un modelo/)]);
  });

  it('lo que falta se calculó para otro envío, o el contenedor no declara la extensión', async () => {
    expect(await reparos({}, (d) => ({ ...d, destino: 'treatment' })))
      .toEqual([expect.stringMatching(/^!.*se calculó para `second_opinion`.*se envía para `treatment`/)]);
    expect(await reparos({}, (d) => ({ ...d, extensiones: [] }))).toEqual([expect.stringContaining('`uos_record`')]);
  });
});

describe('el caso entero', () => {
  /** Lo que `abreCaso` pide del visor, sin dibujar nada. */
  const visor = { vacia: async () => 1, encuadra: vi.fn(), caja: new Box3(), escena: { aplicaVista: vi.fn() },
    splats: { capas: [], hayFdi: false }, apariencia: { sinAislar: [] }, centroEntero: () => null,
    carga: async () => ({ marcos: { escena: 'frame.ios_master' }, avisos: [] }) } as unknown as Visor;
  const caso = async (o: OpcionesCaso) => {
    const uos = await abre(casoSintetico({ porCorona: 4, paso: 6, ...o }));
    return abreCaso({ fichero: null, uos, visita: null } as never, visor);
  };
  const sinInforme = (d: DescripcionUos) => ({ ...d, destino: 'second_opinion',
    assets: d.assets.filter((a) => !a.id.startsWith('asset.clinical')) });

  it('sin ficha no cambia nada, y con ella no se confunde con el informe', async () => {
    const [sin, con] = [await caso({}), await caso({ ficha: fichaSintetica(), cambia: (d) =>
      ({ ...d, destino: 'second_opinion' }) })];
    expect(sin.ficha).toBeNull();
    expect(con.ficha?.rechazo).toBeNull();
    expect(con.clinico).toEqual(sin.clinico);
    expect(con.reparos).toEqual(sin.reparos);
    // Si sólo viaja la ficha, el informe sigue sin estar.
    const sola = await caso({ ficha: fichaSintetica(), cambia: sinInforme });
    expect([sola.clinico, sola.piezas.size, sola.reparos]).toEqual([null, 0, []]);
  });

  it('una ficha rechazada se dice en los reparos, y el resto se abre igual', async () => {
    const con = await caso({ ficha: fichaSintetica({ conventions: {} }) });
    expect(con.ficha).toMatchObject({ rechazo: { motivo: 'convenios' } });
    expect(con.clinico?.teeth).toHaveLength(2);
    expect(con.reparos).toEqual([{ grave: true, texto: expect.stringMatching(/^Ficha del caso: no se enseña ningún dato/) }]);
  });
});

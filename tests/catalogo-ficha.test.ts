import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { CATALOGO, catalogo, TABLAS } from '../scripts/catalogo-ficha';
import { leeFicha, reparosDeFicha, type FichaLeida } from '../src/uos/FichaCaso';
import { NodeFileReader } from '../src/uos/NodeReader';
import { UosLoader } from '../src/uos/UosLoader';

describe('el catálogo sale de las tablas del formato', () => {
  const repo = mkdtempSync(join(tmpdir(), 'tablas-'));
  afterAll(() => rmSync(repo, { recursive: true }));
  mkdirSync(join(repo, TABLAS), { recursive: true });
  const tabla = (nombre: string, ...filas: string[]): void =>
    writeFileSync(join(repo, TABLAS, nombre), `${filas.join('\r\n')}\r\n`);
  tabla('campos.csv',
    'name,group,levels,type,unit,min,max,repeat,es,en,options,scales,none,identifies,source',
    'mobility,Gum and bone,tooth,grade,,,,,Movilidad,"Tooth mobility, one entry each",,Miller: 1 2 3 | *,No se mueve,,a',
    'overjet,Bite,case,number,mm,-20,20,,"Resalte, ""overjet""",Overjet; negative when behind,,,,,a',
    'pus,Gum and bone,tooth,flag,,,,,"Pus, solo el número",Pus; `absent` is looked for and clear; not_asked is not examined,,,Sin pus,,a',
    'image_kind,Images,image,code,,,,1,Tipo,Kind of `image`,cbct: CBCT | other: otra,,,1,a',
    'consent_scope,The visit,case,manifest,,,,,Consentimiento,`subject.consent.scope`,,,,,a');
  tabla('reglas.csv', 'purposes,action,fields,es,en', 'treatment,warn,,Mira esto,Look at this',
    'treatment,remind,,Se pregunta justo antes,Ask right before', 'treatment,block,mobility,,');
  tabla('fuentes.csv', 'key,name,law,url', 'a,Una ley,España,https://a.es', 'b,Una guía,,https://b.es');

  it('con sus nombres, sus opciones y sus escalas, y sin lo que habla a quien la rellena', () => {
    const { campos, notas, fuentes } = JSON.parse(catalogo(repo));
    expect(campos).toEqual({
      mobility: { grupo: 'Gum and bone', tipo: 'grade', niveles: ['tooth'], es: 'Movilidad', en: 'Tooth mobility',
        nada: 'No se mueve', escalas: { Miller: ['1', '2', '3'] }, otraEscala: true },
      overjet: { grupo: 'Bite', tipo: 'number', niveles: ['case'], es: 'Resalte, "overjet"',
        en: 'Overjet; negative when behind', unidad: 'mm', min: -20, max: 20 },
      pus: { grupo: 'Gum and bone', tipo: 'flag', niveles: ['tooth'], es: 'Pus', en: 'Pus', nada: 'Sin pus',
        nadaEn: 'Looked for and clear' },
      image_kind: { grupo: 'Images', tipo: 'code', niveles: ['image'], es: 'Tipo', en: 'Kind of image',
        repite: true, identifica: true, opciones: { cbct: 'CBCT', other: 'otra' } },
      consent_scope: { grupo: 'The visit', tipo: 'manifest', niveles: ['case'], es: 'Consentimiento', en: 'Consent scope' },
    });
    // Un recordatorio no viaja solo, pero sí en el aviso de que no se pudo saber si tocaba.
    expect(notas).toEqual({ 'Look at this': 'Mira esto', 'Ask right before': 'Se pregunta justo antes' });
    expect(fuentes).toEqual({ 'https://a.es': 'Una ley (España)', 'https://b.es': 'Una guía' });
  });
});

/** El repositorio del formato, si está: ahí viven las tablas y las fichas de prueba del escritor. */
const FORMATO = process.env['UOS_FORMATO'] ?? '';

describe.runIf(FORMATO !== '' && existsSync(join(FORMATO, TABLAS)))('contra el repositorio del formato', () => {
  it('el catálogo está al día con sus tablas', () => {
    expect(readFileSync(CATALOGO, 'utf8')).toBe(catalogo(FORMATO));
  });

  it.each([
    ['record-complete.uos', 17, [], []],
    ['record-with-gaps.uos', 15, ['block', 'block', 'warn', 'warn'], []],
    ['record-grade-without-scale.uos', 17, [], ['shade']],
  ] as const)('lee la ficha de %s', async (nombre, cuantos, huecos, conPega) => {
    const uos = await UosLoader.abrir(new NodeFileReader(join(FORMATO, 'fixtures/uos-0.4', nombre)));
    const f = (await leeFicha(uos)) as Extract<FichaLeida, { rechazo: null }>;
    expect(f.rechazo).toBeNull();
    expect(f.datos).toHaveLength(cuantos);
    expect(f.huecos.map((h) => h.action).sort()).toEqual(huecos);
    expect(f.datos.filter((d) => d.pegas.length).map((d) => d.field)).toEqual(conPega);
    expect(reparosDeFicha(f, uos.manifiesto)).toHaveLength(conPega.length);
  });
});

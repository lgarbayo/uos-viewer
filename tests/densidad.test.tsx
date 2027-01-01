import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Quaternion, Vector3 } from 'three';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { densidadDe, type DescriptorGS } from '../src/app/Capas';
import { abreCaso, type Caso } from '../src/app/Caso';
import { coloca } from '../src/app/Marcos';
import { gaussianasDeColor } from '../src/app/Regenera';
import { ProveedorIdioma, type Idioma } from '../src/app/ui/idioma';
import { PanelContenedor } from '../src/app/ui/PanelContenedor';
import type { Visor } from '../src/app/Visor';
import { leeEtiquetas } from '../src/uos/Etiquetas';
import { leeGlb } from '../src/uos/Glb';
import { leeInferencias } from '../src/uos/Inferencia';
import { NodeFileReader } from '../src/uos/NodeReader';
import { leePly } from '../src/uos/Ply';
import { BlobReader } from '../src/uos/Reader';
import { UosLoader } from '../src/uos/UosLoader';
import { casoSintetico, type OpcionesCaso } from './sintetico/caso';
import type { AssetSintetico } from './sintetico/contenedor';

/**
 * Cómo se lee la densidad de cada capa de gaussianas. Dos llevan la misma columna y no se leen igual: leída
 * al revés sale casi el doble, o la mitad.
 */

describe('cómo se lee la densidad', () => {
  const tal = (x: string): string => x;
  const lee = (d: object, canonico = tal) => densidadDe(d as DescriptorGS, canonico);
  const MEDIDA = { profile: 'uos-twin/1.0' }, AJUSTADA = { profile: 'uos-twin-fitted/1.0' };
  const bloque = (reading: string, grey_range?: unknown) => ({ density: { reading, grey_range } });

  it('lo dice su descriptor, con los grises entre los que va', () => {
    expect(lee({ ...MEDIDA, ...bloque('sample', [300, 2000]) })).toEqual({ lectura: 'sample', grises: [300, 2000], contradice: null });
    expect(lee({ ...AJUSTADA, ...bloque('sum', [300, 2000]) })).toEqual({ lectura: 'sum', grises: [300, 2000], contradice: null });
  });

  it('en los contenedores de antes, que no lo traen, lo dice el perfil', () => {
    expect(lee(MEDIDA)).toEqual({ lectura: 'sample', grises: null, contradice: null });
    expect(lee(AJUSTADA)).toEqual({ lectura: 'sum', grises: null, contradice: null });
    expect(lee({ profile: 'histora-twin/1.0' }, (x) => x.replace('histora', 'uos'))!.lectura).toBe('sample');
  });

  it('si los dos no dicen lo mismo manda el perfil, y se dice', () => {
    expect(lee({ ...MEDIDA, ...bloque('sum') })).toMatchObject({ lectura: 'sample', contradice: 'sum' });
    expect(lee({ ...MEDIDA, ...bloque('otra cosa') })).toMatchObject({ lectura: 'sample', contradice: 'otra cosa' });
  });

  it('con un perfil que no se conoce vale lo que diga, y si no dice nada no se supone', () => {
    expect(lee({ profile: 'de-otro/1.0', ...bloque('sum') })!.lectura).toBe('sum');
    for (const d of [{ profile: 'de-otro/1.0' }, {}, { density: null }, { ...bloque('otra cosa') },
      { profile: 'uos-gs-appearance/1.0' }]) expect(lee(d)).toBeNull();
  });

  it('de un compuesto no se dice: lleva las del escáner, que no mide densidad', () => {
    expect(lee({ ...MEDIDA, columns: [{ name: 'density' }, { name: 'source_modality' }] })).toBeNull();
  });

  it.each([[[300]], [[2000, 300]], [[300, null]], ['300-2000'], [[0, 1, 2]]])('unos grises que no valen no se enseñan: %j', (rango) => {
    expect(lee({ ...MEDIDA, ...bloque('sample', rango) })!.grises).toBeNull();
  });
});

describe('lo que se lee en «Contenedor»', () => {
  /** Lo que `abreCaso` pide del visor, sin dibujar nada. */
  const visor = { vacia: async () => 1, caja: null, encuadra() {}, escena: { aplicaVista() {} }, centroEntero: () => null,
    splats: { capas: [], hayFdi: false }, apariencia: { sinAislar: [] },
    carga: async () => ({ marcos: { escena: 'frame.ios_master' }, avisos: [] }) } as unknown as Visor;
  const abre = async (o: OpcionesCaso = {}): Promise<Caso> => abreCaso({ fichero: null, visita: null,
    uos: await UosLoader.abrir(new BlobReader(new Blob([await casoSintetico({ porCorona: 4, paso: 6, ...o }) as BlobPart]))) } as never, visor);
  /** La nota de cada capa, por su id. */
  const notas = (caso: Caso, idioma: Idioma = 'es') => Object.fromEntries([...renderToStaticMarkup(createElement(
    ProveedorIdioma, { value: idioma }, createElement(PanelContenedor, { caso })))
    .matchAll(/<div class="asset"><div class="id" title="([^"]+)">.*?(?:<div class="nota">(.*?)<\/div>)?<div class="pie">(?=<(?:button|span class="l3"))/gs)]
    .flatMap((m) => (m[2] ? [[m[1], m[2]]] : [])));
  const con = (id: string, json: (d: object) => object): OpcionesCaso => ({ cambia: (d) => ({ ...d,
    assets: d.assets.map((a): AssetSintetico => (a.id !== id ? a
      : { ...a, sidecar: { uri: a.sidecar!.uri, json: json(a.sidecar!.json as object) } })) }) });

  it('cada capa con densidad dice cómo se lee, en una línea', async () => {
    const caso = await abre();
    expect(notas(caso)).toEqual({
      'asset.field': 'Cada punto lleva el gris que midió el CBCT en ese sitio, de 0 a 2600. No son unidades Hounsfield',
      'asset.field_fit': 'El gris de un sitio es lo que suman todos los puntos que lo cubren, de 0 a 2600. No son unidades Hounsfield',
    });
    expect(notas(caso, 'en')['asset.field'])
      .toBe('Each point carries the gray the CBCT measured at that spot, from 0 to 2,600. These are not Hounsfield units');
    expect(caso.reparos.filter((r) => r.texto.includes('densidad'))).toEqual([]);
  });

  it('sin los grises no se inventan', async () => {
    expect(notas(await abre(con('asset.field', ({ density: _, ...d }: { density?: object }) => d)))['asset.field'])
      .toBe('Cada punto lleva el gris que midió el CBCT en ese sitio. No son unidades Hounsfield');
  });

  it('si su descriptor contradice a su perfil, sale en los reparos', async () => {
    const caso = await abre(con('asset.field', (d) => ({ ...d, density: { reading: 'sum', grey_range: [0, 2600] } })));
    expect(caso.reparos.map((r) => r.texto)).toContain('asset.field: su descriptor dice que la densidad se lee como `sum`, '
      + 'y con el perfil `uos-twin/1.0` se lee como `sample`');
    expect(notas(caso)['asset.field']).toContain('Cada punto lleva el gris');
  });
});

/** Los contenedores de prueba del formato, si su repositorio está a mano. */
const FORMATO = process.env['UOS_FORMATO'] ?? '';
const deFormato = (nombre: string): string => join(FORMATO, 'fixtures/uos-0.4', nombre);

describe.runIf(FORMATO && existsSync(deFormato('gaussian-layers.uos')))('contra el repositorio del formato', () => {
  const abre = async (nombre: string) => {
    const uos = await UosLoader.abrir(new NodeFileReader(deFormato(nombre)));
    return { uos, asset: (id: string) => uos.porPrioridad.find((a) => a.id === id)! };
  };
  const capa = async ({ uos, asset }: Awaited<ReturnType<typeof abre>>, id: string) => {
    const densidad = densidadDe((await uos.sidecar<DescriptorGS>(asset(id)))!, uos.canonico)!;
    return { ...densidad, campo: leePly(await uos.bytes(asset(id))) };
  };

  it('de su capa de cada tipo salen los tres valores que pide: un sitio, su gris y un color', async () => {
    const caso = await abre('gaussian-layers.uos'), { uos, asset } = caso;
    const medida = await capa(caso, 'asset.field'), ajustada = await capa(caso, 'asset.field_fit');
    const punto = ({ campo: { columnas: c } }: typeof medida, i: number): Vector3 => new Vector3(c['x']![i], c['y']![i], c['z']![i]);
    const aqui = punto(medida, 1957), gris = ([a, b]: readonly [number, number], densidad: number): number => a + densidad * (b - a);

    const sitio = aqui.clone().applyMatrix4(coloca(uos.manifiesto, asset('asset.field').frame, 'frame.ios_master')!.matriz);
    expect(sitio.distanceTo(new Vector3(-2.2, 22, 3.3))).toBeLessThan(1e-3);

    expect([medida.lectura, ajustada.lectura]).toEqual(['sample', 'sum']);
    expect(gris(medida.grises!, medida.campo.columnas['density']![1957]!)).toBeCloseTo(1400, 1);
    const { columnas: c, n } = ajustada.campo;
    const suma = Array.from({ length: n }, (_, i) => {
      const d = aqui.clone().sub(punto(ajustada, i))
        .applyQuaternion(new Quaternion(c['rot_1']![i], c['rot_2']![i], c['rot_3']![i], c['rot_0']![i]).invert());
      const lejos = (d.x / c['scale_0']![i]!) ** 2 + (d.y / c['scale_1']![i]!) ** 2 + (d.z / c['scale_2']![i]!) ** 2;
      return c['density']![i]! * Math.exp(-lejos / 2);
    }).reduce((a, b) => a + b);
    expect(gris(ajustada.grises!, suma)).toBeCloseTo(1400, 1);

    const { asset: apariencia, gaussianas: { centros, fdc, ganancia } } = (await gaussianasDeColor(uos,
      asset('asset.scene'), leeGlb(await uos.bytes(asset('asset.scene')))))!;
    const { labels } = (await leeEtiquetas(uos, apariencia, centros.length / 3, centros))!;
    const del11 = [...labels.keys()].filter((i) => labels[i] === 11);
    expect(del11.length).toBeGreaterThan(10);
    [0.784, 0.725, 0.635].forEach((v, canal) => {
      for (const i of del11) expect((fdc[i * 3 + canal]! * 0.28209479177387814 + 0.5) * ganancia).toBeCloseTo(v, 2);
    });
  });

  it('el color de cada diente sale de `derived/`', async () => {
    const { inferencias } = await leeInferencias((await abre('gaussian-layers.uos')).uos);
    const colores = new Map(inferencias.flatMap((x) => [...x.piezas]).map(([fdi, p]) => [fdi, p.color?.middle]));
    expect(colores.size).toBe(16);
    expect(colores.get('11')).toEqual([76, 1.5, 13.5]);
  });

  it('en el que está roto a propósito se ve que su descriptor se contradice', async () => {
    expect(await capa(await abre('density-read-as-sum.uos'), 'asset.field')).toMatchObject({ lectura: 'sample', contradice: 'sum' });
  });
});

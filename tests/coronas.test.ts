import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { abreCaso } from '../src/app/Caso';
import { leePly, type CampoPly } from '../src/uos/Ply';
import { BlobReader } from '../src/uos/Reader';
import { UosLoader } from '../src/uos/UosLoader';
import { lienzoFalso, ponVentanaFalsa } from './lienzo-falso';
import { casoSintetico, sin, type OpcionesCaso } from './sintetico/caso';
import type { DescripcionUos } from './sintetico/contenedor';

/** De dónde salen las coronas de un caso sin apariencia, que es uno sin fotos: del compuesto o de la malla. */

vi.mock('three', async (original) => ({ ...await original<typeof import('three')>(),
  WebGLRenderer: (await import('./lienzo-falso')).RendererFalso }));
vi.mock('@mkkellogg/gaussian-splats-3d', () => import('./splats-falsos'));

const { Visor } = await import('../src/app/Visor');

const SIN_COMPUESTO = sin('asset.composite', 'asset.seg_composite');
const PIEZAS = [11, 12, 13, 14, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27];

describe('las coronas de un caso sin apariencia', () => {
  beforeEach(() => {
    ponVentanaFalsa();
    vi.stubGlobal('document', { createElement: lienzoFalso });
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    // La superficie con luz pide su color a uno, y aquí no hace falta que conteste.
    vi.stubGlobal('Worker', class { postMessage(): void {} terminate(): void {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  /** El caso abierto, y las gaussianas que se le dieron al rasterizador. */
  const abre = async (cambia?: OpcionesCaso['cambia'], o: OpcionesCaso = {}, visita?: string) => {
    const entero = await UosLoader.abrir(new BlobReader(new Blob([await casoSintetico({ malla: 8, paso: 4,
      conApariencia: false, ...(cambia ? { cambia } : {}), ...o }) as BlobPart])));
    const uos = visita ? entero.deVisita(visita) : entero;
    const visor = new Visor({ appendChild() {} } as unknown as HTMLElement);
    const añade = vi.spyOn(visor.apariencia, 'añade');
    const caso = await abreCaso({ fichero: null, uos, visita: null } as never, visor);
    return { caso, visor, pintadas: añade.mock.calls.map(([id, ply]) => ({ id, campo: leePly(ply) })) };
  };
  /** Lo que más se aparta una columna de la otra. */
  const separa = (a: CampoPly, b: CampoPly, k: string): number =>
    a.columnas[k]!.reduce((m, v, i) => Math.max(m, Math.abs(v - b.columnas[k]![i]!)), 0);

  it('si no viaja el compuesto salen de los vértices de la malla: las mismas gaussianas y los mismos números', async () => {
    const [con, solo] = [await abre(), await abre(SIN_COMPUESTO)];
    expect([con.pintadas, solo.pintadas].map((p) => p.map(({ id }) => id)))
      .toEqual([['asset.composite#escaner'], ['asset.scene#escaner']]);
    const [a, b] = [con.pintadas[0]!.campo, solo.pintadas[0]!.campo];
    expect(a.n).toBeGreaterThan(1000);
    expect(b.n).toBe(a.n);
    expect(Object.keys(b.columnas)).toEqual(Object.keys(a.columnas));
    // En el compuesto viajan en el marco del CBCT, y volver al del escáner cuesta unas diezmilésimas de mm.
    for (const k of ['x', 'y', 'z', 'scale_0', 'scale_1', 'scale_2']) expect(separa(a, b, k)).toBeLessThan(1e-4);
    for (const k of Object.keys(a.columnas).filter((c) => /^(f_|opacity|region_id)/.test(c))) {
      expect(b.columnas[k]).toEqual(a.columnas[k]);
    }
    // Son redondas, así que su giro, que es lo único que cambia, no se nota.
    for (const { columnas: c } of [a, b]) expect([c['scale_1'], c['scale_2']]).toEqual([c['scale_0'], c['scale_0']]);

    expect(solo.caso.escaner).toMatchObject({ id: 'asset.scene', n: a.n, relieve: { de: 'asset.scene' } });
    expect(solo.caso.escaner!.numeracion.usada).toEqual(con.caso.escaner!.numeracion.usada);
    for (const { caso } of [con, solo]) expect(caso).toMatchObject({ segmentadas: PIEZAS, hayEtiquetas: true,
      etiquetas: 'asset.seg_scene', segmentador: 'etiquetas-sinteticas', encia: true, escanerFallido: null });
  });

  it('tampoco hace falta el CBCT', async () => {
    const { caso } = await abre(sin('asset.composite', 'asset.seg_composite', 'asset.field', 'asset.seg_field',
      'asset.field_fit'));
    expect(caso).toMatchObject({ escaner: { id: 'asset.scene' }, segmentadas: PIEZAS, hueso: null, raices: null });
  });

  it('en la segunda visita salen de la suya', async () => {
    const { caso } = await abre(undefined, { segunda: { unida: true, arcada: { sin: [26] } } }, 'v2');
    expect(caso).toMatchObject({ escaner: { id: 'asset.scene_v2' }, etiquetas: 'asset.seg_scene_v2',
      segmentadas: PIEZAS.filter((f) => f !== 26) });
  });

  it('si nadie numera la malla se ven igual, y se dice por qué no se pueden elegir dientes', async () => {
    const { caso, pintadas } = await abre(sin('asset.composite', 'asset.seg_composite', 'asset.seg_scene'));
    expect(pintadas).toHaveLength(1);
    expect(caso).toMatchObject({ escaner: { id: 'asset.scene', numeracion: { usada: null } }, segmentadas: [],
      encia: false });
    expect(caso.reparos.map((r) => r.texto)).toContain('Las coronas del escáner no se pueden aislar: '
      + 'ningún `derived_seg` numera `asset.scene`.');
  });

  it('una apariencia que no se puede pintar no se lleva las coronas, aunque su GLB vaya delante del de la malla', async () => {
    const rota = (d: DescripcionUos): DescripcionUos => ({ ...d, assets: [...SIN_COMPUESTO(d).assets]
      .sort((a, b) => Number(b.id === 'asset.appearance') - Number(a.id === 'asset.appearance'))
      .map((a) => (a.id !== 'asset.seg_appearance' ? a : { ...a, datos: a.datos.slice(2) })) });
    const { caso } = await abre(rota, { conApariencia: true, enGlb: true, porCorona: 90 });
    expect(caso).toMatchObject({ apariencia: null, escaner: { id: 'asset.scene' }, segmentadas: PIEZAS });
  });

  it('con apariencia no se pintan, y de un compuesto que no vale se sigue diciendo por qué', async () => {
    expect((await abre(SIN_COMPUESTO, { conApariencia: true, porCorona: 90 })).caso.escaner).toBeNull();
    const { caso, pintadas } = await abre((d) => ({ ...d, assets: d.assets.map((a) => (a.id !== 'asset.composite' ? a
      : { ...a, sidecar: { uri: a.sidecar!.uri, json: { ...a.sidecar!.json as object, measured: false } } })) }));
    expect(pintadas).toEqual([]);
    expect(caso).toMatchObject({ escaner: null, escanerFallido: { id: 'asset.composite',
      motivo: expect.stringContaining('no declara forma medida') } });
  });
});

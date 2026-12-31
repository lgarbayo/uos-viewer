import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { leePly } from '../src/uos/Ply';
import { BlobReader } from '../src/uos/Reader';
import type { DescriptorVolumen } from '../src/uos/Serie';
import { UosLoader } from '../src/uos/UosLoader';
import { lienzoFalso, ponVentanaFalsa } from './lienzo-falso';
import { casoSintetico } from './sintetico/caso';
import type { AssetSintetico } from './sintetico/contenedor';
import { alturasSeguidas } from './sintetico/dicom';
import { escribePly } from './sintetico/gaussianas';

/**
 * Un CBCT al que le faltan cortes se dibuja como una persiana: el visor lo dice y no lo enciende. Lo
 * que guardan estos tests es que eso no lo diga de uno entero, que en el campo también tiene tramos
 * vacíos: donde no hay hueso.
 */

vi.mock('three', async (original) => ({ ...await original<typeof import('three')>(),
  WebGLRenderer: (await import('./lienzo-falso')).RendererFalso }));

const { Visor } = await import('../src/app/Visor');

const PASO = 2;
type Quita = (p: Record<'x' | 'y' | 'z', number>) => boolean;

/** El campo sin las gaussianas que `quita`. */
function recorta(ply: Uint8Array, quita: Quita): Uint8Array {
  const { columnas: c, n } = leePly(ply);
  const quedan = Array.from({ length: n }, (_, i) => i)
    .filter((i) => !quita({ x: c['x']![i]!, y: c['y']![i]!, z: c['z']![i]! }));
  expect(quedan.length).toBeLessThan(n);
  return escribePly(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, quedan.map((i) => v[i]!)])));
}

/** La capa de hueso de un caso con el campo recortado y un CBCT con esas alturas. `otro` va delante. */
async function hueso(
  quita: Quita, alturas: number[], descriptor: (d: DescriptorVolumen) => object = (d) => d,
  otro?: number[],
) {
  const datos = await casoSintetico({ paso: PASO, porCorona: 8, cbct: 'fuera',
    serie: { paso: PASO, alturas },
    cambia: (d) => ({ ...d, assets: d.assets.filter((a) => a.id === 'asset.field' || a.kind === 'volume')
      .flatMap((a): AssetSintetico[] => {
        if (a.kind !== 'volume') return [{ ...a, datos: recorta(a.datos as Uint8Array, quita) }];
        const suyo = a.sidecar!.json as DescriptorVolumen;
        return [{ ...a, sidecar: { uri: a.sidecar!.uri, json: descriptor(suyo) } }, ...(otro ? [{ ...a,
          id: 'asset.ct_000', uri: 'volume/ct_000/',
          sidecar: { uri: 'volume/ct_000.volume.json', json: { ...suyo, slice_positions_mm: otro } } }] : [])];
      }) }) });
  const uos = await UosLoader.abrir(new BlobReader(new Blob([datos as BlobPart])));
  const visor = new Visor({ appendChild() {} } as unknown as HTMLElement);
  return (await visor.carga(uos, await visor.vacia())).hueso!;
}

describe('si al CBCT le faltan cortes', () => {
  beforeEach(() => {
    ponVentanaFalsa();
    vi.stubGlobal('document', { createElement: lienzoFalso });
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  const TODAS = alturasSeguidas(PASO);
  /** Falta un tramo de 10 mm, con hueso arriba y abajo. */
  const falta = (z: number): boolean => z > 9 && z < 17;
  const ALGUNAS = TODAS.filter((z) => !falta(z));

  it('sale apagado, y se dice cuántos hay y cuántos habría', async () => {
    const h = await hueso(({ z }) => falta(z), ALGUNAS);
    expect(h.encendidaDeSalida).toBe(false);
    expect(h.cortes).toMatchObject({ incompleto: true, paso: 2, hueco: 10 });
    expect(h.cortes!.esperados - h.cortes!.n).toBe(4);
  });

  it('también si el descriptor no declara la altura de cada uno', async () => {
    const h = await hueso(({ z }) => falta(z), ALGUNAS, ({ slice_positions_mm: _, ...d }) => d);
    expect(h.encendidaDeSalida).toBe(false);
  });

  it('un CBCT entero sale encendido aunque a lo ancho tenga un tramo sin hueso', async () => {
    const h = await hueso(({ x }) => Math.abs(x) < 9, TODAS);
    expect(h.cortes!.incompleto).toBe(false);
    expect(h.encendidaDeSalida).toBe(true);
  });

  it('y aunque lo tenga a lo alto: la serie declara que ahí hay cortes', async () => {
    const h = await hueso(({ z }) => falta(z), TODAS);
    expect(h.cortes!.incompleto).toBe(false);
    expect(h.encendidaDeSalida).toBe(true);
  });

  it('con dos CBCT en la visita, basta con que a uno le falten', async () => {
    expect((await hueso(({ z }) => falta(z), ALGUNAS, undefined, TODAS)).encendidaDeSalida).toBe(false);
    expect((await hueso(({ z }) => falta(z), TODAS, undefined, TODAS)).encendidaDeSalida).toBe(true);
  });

  it('el eje de los cortes es el que dice el descriptor', async () => {
    const enY = (d: DescriptorVolumen): object =>
      ({ ...d, orientation: [[1, 0, 0], [0, 0, -1], [0, 1, 0]], slice_positions_mm: undefined });
    expect((await hueso(({ y }) => y > -5 && y < 5, TODAS, enY)).encendidaDeSalida).toBe(false);
    expect((await hueso(({ z }) => falta(z), TODAS, enY)).encendidaDeSalida).toBe(true);
  });
});

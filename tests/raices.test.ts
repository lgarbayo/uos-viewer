import type { BufferGeometry, Points, ShaderMaterial } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { leePly } from '../src/uos/Ply';
import { BlobReader } from '../src/uos/Reader';
import { UosLoader } from '../src/uos/UosLoader';
import { lienzoFalso, ponVentanaFalsa } from './lienzo-falso';
import { casoSintetico, sin, type OpcionesCaso } from './sintetico/caso';

/** De dónde salen las raíces: del campo del CBCT, que es donde están medidas. */

vi.mock('three', async (original) => ({ ...await original<typeof import('three')>(),
  WebGLRenderer: (await import('./lienzo-falso')).RendererFalso }));

const { Visor } = await import('../src/app/Visor');

describe('las raíces del CBCT', () => {
  beforeEach(() => {
    ponVentanaFalsa();
    vi.stubGlobal('document', { createElement: lienzoFalso });
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  /** Lo que se dibuja de ellas y lo que se dice. Sin apariencia ni malla, que aquí no pintan nada. */
  const raices = async (cambia?: OpcionesCaso['cambia']) => {
    const uos = await UosLoader.abrir(new BlobReader(new Blob([await casoSintetico({ paso: 3, porCorona: 8,
      cambia: (d) => sin('asset.appearance', 'asset.seg_appearance')(cambia ? cambia(d) : d) }) as BlobPart])));
    const visor = new Visor({ appendChild() {} } as unknown as HTMLElement);
    // El rasterizador de las coronas no corre en Node, y no es lo que se prueba.
    visor.apariencia.añade = async () => {};
    const { raices: info, avisos } = await visor.carga(uos, await visor.vacia());
    // @ts-expect-error acceso al estado privado: es lo que hay que inspeccionar.
    const nubes: Map<string, Points<BufferGeometry, ShaderMaterial>> = visor.splats.nubes;
    const nube = info && nubes.get(`${info.id}#raices`)!;
    return { uos, visor, info, avisos, nube, atributos: nube && Object.fromEntries(
      Object.entries(nube.geometry.attributes).map(([k, a]) => [k, [...a.array]])) };
  };
  const SIN_COMPUESTO = sin('asset.composite', 'asset.seg_composite');
  /** Un contenedor de los de antes, que sólo numeraba el compuesto. */
  const COMO_ANTES = sin('asset.seg_field');

  it('salen del campo con sus etiquetas: las que llevan el código de alguna pieza, y ninguna más', async () => {
    const { uos, info, atributos } = await raices(SIN_COMPUESTO);
    const campo = leePly(await uos.bytes(uos.porPrioridad.find((a) => a.id === 'asset.field')!));
    const codigos = new Int16Array((await uos.bytes(uos.porPrioridad.find((a) => a.id === 'asset.seg_field')!)).slice().buffer);
    const suyas = [...codigos.keys()].filter((i) => codigos[i]! > 0);
    expect(suyas.length).toBeGreaterThan(100);
    expect(info).toEqual({ id: 'asset.field', de: 'asset.seg_field', modelo: 'etiquetas-sinteticas',
      n: suyas.length, piezas: [11, 12, 13, 14, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27] });
    expect(atributos!['position']).toEqual(suyas.flatMap((i) => ['x', 'y', 'z'].map((k) => campo.columnas[k]![i])));
    expect(atributos!['sigma']).toEqual(suyas.map((i) => campo.columnas['density']![i]));
  });

  it('del campo también cuando viaja el compuesto, que es como vienen hoy', async () => {
    expect((await raices()).info).toMatchObject({ id: 'asset.field', de: 'asset.seg_field' });
  });

  it('de uno que sólo numera el compuesto salen de él, y se ven igual', async () => {
    const [ahora, antes] = [await raices(SIN_COMPUESTO), await raices(COMO_ANTES)];
    expect(antes.info).toEqual({ ...ahora.info, id: 'asset.composite', de: 'asset.seg_composite' });
    expect(antes.atributos).toEqual(ahora.atributos);
    const comoSePintan = ({ nube }: typeof ahora) => ({ matriz: nube!.matrix.elements, visible: nube!.visible,
      uniforms: Object.fromEntries(Object.entries(nube!.material.uniforms).map(([k, u]) => [k, u.value])) });
    expect(comoSePintan(antes)).toEqual(comoSePintan(ahora));
  });

  it('sin etiquetas en ninguno de los dos no las hay, y no se dice que fallen', async () => {
    const r = await raices(sin('asset.seg_field', 'asset.seg_composite'));
    expect(r.info).toBeNull();
    expect(r.avisos.filter((a) => a.includes('raíces'))).toEqual([]);
  });
});

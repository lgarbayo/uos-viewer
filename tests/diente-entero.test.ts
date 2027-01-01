import { type BufferGeometry, type Material, type Points, type ShaderMaterial, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { abreCaso } from '../src/app/Caso';
import { normalesDe, rejillaDe } from '../src/app/DienteEntero';
import { leePly } from '../src/uos/Ply';
import { BlobReader } from '../src/uos/Reader';
import { UosLoader } from '../src/uos/UosLoader';
import { lienzoFalso, ponVentanaFalsa } from './lienzo-falso';
import { casoSintetico, sin, type OpcionesCaso } from './sintetico/caso';

/** El diente elegido, entero: su corona del escáner y, debajo, lo que el CBCT ve de él. */

vi.mock('three', async (original) => ({ ...await original<typeof import('three')>(),
  WebGLRenderer: (await import('./lienzo-falso')).RendererFalso }));
vi.mock('@mkkellogg/gaussian-splats-3d', () => import('./splats-falsos'));

const { Visor } = await import('../src/app/Visor');

describe('hacia dónde mira cada gaussiana', () => {
  const PASO = 0.3, RADIO = 3;
  /** Una bola con un casquete de esmalte: el doble de denso que lo demás. */
  const bola = (): { pos: number[]; sigma: number[] } => {
    const pos: number[] = [], sigma: number[] = [], lado = Array.from({ length: 21 }, (_, i) => (i - 10) * PASO);
    for (const x of lado) for (const y of lado) for (const z of lado) {
      if (Math.hypot(x, y, z) > RADIO) continue;
      pos.push(x, y, z);
      sigma.push(x > 1.5 ? 0.9 : 0.45);
    }
    return { pos, sigma };
  };
  /** Cuánto coincide, en la piel de la bola, hacia dónde miran con hacia fuera. 1: del todo. */
  const haciaFuera = ({ pos, sigma }: ReturnType<typeof bola>, paso: number): number => {
    const normales = normalesDe(Float32Array.from(pos), Float32Array.from(sigma), paso);
    const p = new Vector3(), n = new Vector3();
    return Math.min(...sigma.map((_, i) => {
      p.fromArray(pos, i * 3); n.fromArray(normales, i * 3);
      return p.length() > RADIO - PASO && p.length() <= RADIO ? n.dot(p.normalize()) : 1;
    }));
  };

  it('hacia fuera de la pieza, también en el borde del esmalte', () => {
    expect(haciaFuera(bola(), PASO)).toBeGreaterThan(0.95);
  });

  it('también con una mota que lleva su número en la otra punta de la boca', () => {
    const { pos, sigma } = bola();
    expect(haciaFuera({ pos: [...pos, 60, 60, 60], sigma: [...sigma, 0.45] }, PASO)).toBeGreaterThan(0.8);
  });

  it('sin densidad no miran a ningún lado, y no sale ningún número que no lo sea', () => {
    const { pos, sigma } = bola();
    expect(normalesDe(Float32Array.from(pos), new Float32Array(sigma.length), PASO)).toEqual(new Float32Array(pos.length));
  });

  it('por lejos que esté, la rejilla no pasa de cuatro millones de celdas', () => {
    expect(rejillaDe([9, 8, 27], 0.3)).toEqual({ celda: 0.3, lados: [45, 42, 105] });
    for (const medidas of [[60, 60, 60], [200, 200, 0], [1e6, 1e6, 1e6]]) {
      const { celda, lados } = rejillaDe(medidas, 0.05);
      expect(lados.reduce((a, b) => a * b)).toBeLessThanOrEqual(4e6);
      // Y son las justas: con celdas algo menores ya no cabrían.
      expect(medidas.map((m) => m / (celda / 1.25) + 16).reduce((a, b) => a * b)).toBeGreaterThan(4e6);
    }
  });
});

describe('el diente elegido', () => {
  let fotograma: () => void;
  beforeEach(() => {
    ponVentanaFalsa();
    vi.stubGlobal('document', { createElement: lienzoFalso });
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => { fotograma = f; return 0; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  type Nube<M extends Material | Material[] = Material> = Points<BufferGeometry, M>;
  const abre = async (o: OpcionesCaso = {}, visita?: string) => {
    const entero = await UosLoader.abrir(new BlobReader(new Blob(
      [await casoSintetico({ paso: 2, porCorona: 8, ...o }) as BlobPart])));
    const uos = visita ? entero.deVisita(visita) : entero;
    const visor = new Visor({ appendChild() {} } as unknown as HTMLElement);
    const caso = await abreCaso({ fichero: null, uos, visita: null } as never, visor);
    const puntos = () => visor.escena.scene.children.filter((x): x is Nube<Material | Material[]> => 'isPoints' in x);
    return { uos, visor, caso, puntos,
      entero: () => puntos().find((p) => p.geometry.hasAttribute('normal')),
      raices: puntos().find((p): p is Nube<ShaderMaterial> => 'brilloGris' in (p.material as ShaderMaterial).uniforms) };
  };
  /** Las gaussianas de ese código en el fichero. */
  const delFichero = async (uos: UosLoader, fdi: number, sufijo = '') => {
    const lee = (id: string): Promise<Uint8Array> => uos.bytes(uos.porPrioridad.find((a) => a.id === id + sufijo)!);
    const { columnas: c } = leePly(await lee('asset.field'));
    const codigos = new Int16Array((await lee('asset.seg_field')).slice().buffer);
    const suyas = [...codigos.keys()].filter((i) => codigos[i] === fdi);
    return { position: suyas.flatMap((i) => [c['x']![i]!, c['y']![i]!, c['z']![i]!]), sigma: suyas.map((i) => c['density']![i]!) };
  };
  const queLleva = (p: Nube<Material | Material[]> | undefined) => p && Object.fromEntries(
    ['position', 'sigma'].map((k) => [k, [...p.geometry.getAttribute(k).array]]));

  it('se ve con todo lo que el CBCT numera como suyo y nada más, esté o no puesta la capa de raíces', async () => {
    const { uos, visor, entero, raices } = await abre();
    expect(entero()).toBeUndefined();
    visor.resalta(23);
    const suyo = await delFichero(uos, 23);
    expect(suyo.sigma.length).toBeGreaterThan(20);
    expect(queLleva(entero())).toEqual(suyo);
    expect(entero()!.matrix).toEqual(raices!.matrix);
    visor.enciendeRaices(false);
    expect(raices!.visible).toBe(false);
    expect([queLleva(entero()), entero()!.visible]).toEqual([suyo, true]);
    visor.resalta(11);
    expect(queLleva(entero())).toEqual(await delFichero(uos, 11));
    visor.resalta(null);
    expect(entero()).toBeUndefined();
  });

  it('mientras, las demás raíces pasan al gris de las coronas, y al soltarlo todo vuelve a como estaba', async () => {
    const { visor, raices } = await abre();
    const estado = () => [raices!.visible, ...['resaltada', 'brilloGris'].map((k) => raices!.material.uniforms[k]!.value as number)];
    const antes = estado();
    expect(antes).toEqual([true, -1, 0.55]);
    visor.resalta(23);
    expect(estado()).toEqual([true, 23, 0.55]);
    visor.ponTema('claro');
    expect(estado()).toEqual([true, 23, 1]);
    visor.ponTema('oscuro');
    visor.resalta(null);
    expect(estado()).toEqual(antes);
  });

  it('va encima del hueso y de las demás raíces, y debajo de las coronas', async () => {
    const { visor, puntos, entero } = await abre();
    visor.resalta(23);
    const delCbct = puntos().filter((p) => p !== entero() && p.visible).map((p) => p.renderOrder);
    expect(delCbct).toHaveLength(2);
    expect(entero()!.renderOrder).toBeGreaterThan(Math.max(...delCbct));
    expect(entero()!.renderOrder).toBeLessThan(0);
  });

  it('se mezcla de lo más lejano a lo más cercano, también después de girar', async () => {
    const { visor, entero } = await abre();
    visor.resalta(23);
    const centro = visor.centroDe(23)!;
    const orden = (): number[] => [...entero()!.geometry.getIndex()!.array];
    /** Cuánto más cerca llega a estar una que se pinta antes que otra, en mm. */
    const desorden = (): number => {
      const pos = entero()!.geometry.getAttribute('position'), mira = visor.escena.camera.getWorldDirection(new Vector3());
      let minima = Infinity, peor = 0;
      for (const i of orden()) {
        const lejos = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(entero()!.matrix).dot(mira);
        peor = Math.max(peor, lejos - minima);
        minima = Math.min(minima, lejos);
      }
      return peor;
    };
    const ordenes = [[0, -60, 0], [50, 20, 10]].map(([x, y, z]) => {
      visor.escena.aplicaVista({ target: centro.toArray(), up: [0, 0, 1], fov: 35,
        position: [centro.x + x!, centro.y + y!, centro.z + z!] });
      fotograma();
      expect(desorden()).toBeLessThan(0.02);
      expect([...orden()].sort((a, b) => a - b)).toEqual(orden().map((_, i) => i));
      return orden();
    });
    expect(ordenes[0]).not.toEqual(ordenes[1]);
  });

  const SIN_CBCT = sin('asset.composite', 'asset.seg_composite', 'asset.field', 'asset.seg_field', 'asset.field_fit');

  it('la cámara sube desde su corona hasta su centro, para que quepa la raíz', async () => {
    const [con, sinCbct] = [await abre(), await abre({ cambia: SIN_CBCT })];
    const mira = ({ caso }: typeof con) => new Vector3(...caso.vistaDePieza.get(23)!.camera.target);
    const arriba = new Vector3(...con.caso.vistaDePieza.get(23)!.camera.up), sube = mira(con).sub(mira(sinCbct));
    expect(sube.length()).toBeGreaterThan(1);
    expect(sube.angleTo(arriba)).toBeLessThan(1e-3);
    expect(mira(con).sub(con.visor.centroEntero(23)!).dot(arriba)).toBeCloseTo(0, 6);
  });

  it('sin CBCT, o si el CBCT no lo numera, se ve sólo su corona', async () => {
    const sinCbct = await abre({ cambia: SIN_CBCT });
    sinCbct.visor.resalta(23);
    expect(sinCbct.puntos().filter((p) => p.visible)).toEqual([]);
    const conCbct = await abre();
    conCbct.visor.resalta(18);
    expect(conCbct.entero()).toBeUndefined();
  });

  it('con dos visitas, cada lado enseña el de su CBCT', async () => {
    const dos: OpcionesCaso = { segunda: { unida: true, conCbct: true, arcada: { desgaste: { 23: 3 } } } };
    const [a, b] = [await abre(dos, 'v1'), await abre(dos, 'v2')];
    for (const { visor } of [a, b]) visor.resalta(23);
    const [suyo, otro] = [await delFichero(a.uos, 23), await delFichero(b.uos, 23, '_v2')];
    expect(otro).not.toEqual(suyo);
    expect([queLleva(a.entero()), queLleva(b.entero())]).toEqual([suyo, otro]);
  });

  it('al abrir otra cosa y al cerrar se suelta su geometría', async () => {
    const { visor, entero } = await abre();
    const suelta = async (como: () => Promise<unknown>): Promise<void> => {
      visor.resalta(23);
      const soltada = vi.fn();
      entero()!.geometry.addEventListener('dispose', soltada);
      await como();
      expect(soltada).toHaveBeenCalledOnce();
      expect(entero()).toBeUndefined();
    };
    await suelta(async () => visor.resalta(null));
    await suelta(() => visor.dispose());
    const otro = await abre();
    otro.visor.resalta(23);
    await otro.visor.vacia();
    expect(otro.entero()).toBeUndefined();
  });
});

import { type BufferGeometry, Euler, type Material, Matrix4, type Points, type ShaderMaterial, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { abreCaso } from '../src/app/Caso';
import { bajoElCuello, normalesDe, rejillaDe, SOLAPE_MM } from '../src/app/DienteEntero';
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

describe('del cuello hacia la raíz', () => {
  const VUELTA = Array.from({ length: 180 }, (_, i) => i * Math.PI / 90);
  /** Hasta dónde baja el margen en cada dirección, en mm: de 1 a 4, como sube entre diente y diente. */
  const margen = (a: number): number => 2.5 + 1.5 * Math.cos(2 * a);
  type Punto = readonly [giro: number, radio: number, hondo: number];
  /** El CBCT de un diente: del borde, a -4 mm, a la punta, a 16. Su corona sobresale de la del escáner. */
  const cbct: Punto[] = VUELTA.filter((_, i) => i % 3 === 0).flatMap((a) => [1.5, 3.5].flatMap((radio) =>
    Array.from({ length: 41 }, (_, k) => [a, k / 2 < 8 ? radio + 1 : radio * (1 - k / 60), k / 2 - 4] as const)));
  /** La corona del escáner: su cara de arriba y sus paredes hasta el margen. `cuales`: en qué direcciones la hay. */
  const corona = (cuales = (_: number): boolean => true, hasta = margen): Punto[] => VUELTA.filter(cuales).flatMap((a) =>
    [...[1, 2, 3].map((r) => [a, r, -4] as const), ...Array.from({ length: 60 }, (_, k) => [a, 4, k / 4 - 4] as const)
      .filter(([, , h]) => h <= hasta(a))]);
  /** Tumbado de cualquier manera: el corte no puede depender de los ejes del fichero. */
  const POSTURA = new Matrix4().makeRotationFromEuler(new Euler(1.1, 0.4, -2)).setPosition(30, -12, 7);
  const aqui = (p: readonly Punto[]): Float32Array => Float32Array.from(p.flatMap(([a, r, h]) =>
    new Vector3(r * Math.cos(a), r * Math.sin(a), h).applyMatrix4(POSTURA).toArray()));
  /** Cuánto se aparta del margen el cuello que sale, en el peor sitio. Se mira cerca de él, que es donde se corta. */
  const error = (c: readonly Punto[], m = margen): number => {
    const hondo = bajoElCuello(aqui(cbct), aqui(c));
    return Math.max(...cbct.map(([a, , h], i) => Math.abs(h - m(a)) < 2 ? Math.abs(hondo[i]! - (h - m(a))) : 0));
  };

  it('el cuello sigue el margen de la corona, esté el diente como esté', () => {
    expect(error(corona())).toBeLessThan(0.6);
  });

  it('también con la corona gastada o recortada', () => {
    for (const hasta of [-3.5, -2, 0]) expect(error(corona(undefined, () => hasta), () => hasta)).toBeLessThan(0.3);
  });

  it('un punto suelto no lo mueve', () => {
    expect(error([...corona(), [0.5, 4, 12]])).toBeLessThan(0.6);
  });

  it('una corona que llegue hasta la punta deja al menos media raíz', () => {
    const tira = VUELTA.slice(0, 40).flatMap((a) => Array.from({ length: 80 }, (_, k) => [a, 4, k / 4 - 4] as const));
    const hondo = bajoElCuello(aqui(cbct), aqui([...corona(), ...tira]));
    expect(cbct.every(([, , h], i) => h < 9 || hondo[i]! >= 0)).toBe(true);
  });

  it('donde al escáner le falta media corona no hay cuello, y en la otra media sí', () => {
    const hondo = bajoElCuello(aqui(cbct), aqui(corona((a) => Math.cos(a) > 0).filter(([, r]) => r === 4)));
    const borde = cbct.flatMap(([a, r, h], i) => r > 4 && h === -4 ? [[Math.cos(a), hondo[i]!] as const] : []);
    expect(borde.filter(([x]) => x < -0.5).every(([, h]) => h > 100)).toBe(true);
    expect(borde.filter(([x]) => x > 0.3).every(([, h]) => h < -SOLAPE_MM)).toBe(true);
  });

  it('sin corona no hay cuello', () => {
    expect(bajoElCuello(aqui(cbct), new Float32Array()).every((h) => h > 100)).toBe(true);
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
  type Gaussianas = Record<'position' | 'sigma', number[]>;
  /** Las gaussianas de ese código en el fichero. */
  const delFichero = async (uos: UosLoader, fdi: number, sufijo = ''): Promise<Gaussianas> => {
    const lee = (id: string): Promise<Uint8Array> => uos.bytes(uos.porPrioridad.find((a) => a.id === id + sufijo)!);
    const { columnas: c } = leePly(await lee('asset.field'));
    const codigos = new Int16Array((await lee('asset.seg_field')).slice().buffer);
    const suyas = [...codigos.keys()].filter((i) => codigos[i] === fdi);
    return { position: suyas.flatMap((i) => [c['x']![i]!, c['y']![i]!, c['z']![i]!]), sigma: suyas.map((i) => c['density']![i]!) };
  };
  const queLleva = (p: Nube<Material | Material[]> | undefined): Gaussianas | undefined => p && {
    position: [...p.geometry.getAttribute('position').array], sigma: [...p.geometry.getAttribute('sigma').array] };

  /** Lo que se dibuja del CBCT es la raíz de ese diente, entera, y nada de su corona, que mide 8 mm. */
  const esSuRaiz = (dibujado: Gaussianas, todo: Gaussianas): void => {
    const altura = (g: Gaussianas, i: number): number => g.position[i * 3 + 2]!;
    const borde = Math.min(...todo.sigma.map((_, i) => altura(todo, i)));
    const desde = (mm: number, g: Gaussianas): number[][] => g.sigma.flatMap((s, i) =>
      altura(g, i) > borde + mm ? [[...g.position.slice(i * 3, i * 3 + 3), s]] : []);
    expect(desde(6.5, dibujado)).toEqual(desde(6.5, todo));
    expect(desde(5.5, dibujado)).toHaveLength(dibujado.sigma.length);
  };
  /** Con detalle: con ocho puntos por corona no se sabe dónde acaba. */
  const FINO = { paso: 1, porCorona: 2000 };

  it('del CBCT se ve su raíz y nada más, esté o no puesta la capa de raíces', async () => {
    const { uos, visor, entero, raices } = await abre(FINO);
    expect(entero()).toBeUndefined();
    visor.resalta(23);
    const suyo = queLleva(entero())!;
    esSuRaiz(suyo, await delFichero(uos, 23));
    expect(entero()!.matrix).toEqual(raices!.matrix);
    visor.enciendeRaices(false);
    expect(raices!.visible).toBe(false);
    expect([queLleva(entero()), entero()!.visible]).toEqual([suyo, true]);
    visor.resalta(11);
    esSuRaiz(queLleva(entero())!, await delFichero(uos, 11));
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
    const dos: OpcionesCaso = { ...FINO, segunda: { unida: true, conCbct: true } };
    const [a, b] = [await abre(dos, 'v1'), await abre(dos, 'v2')];
    for (const { visor } of [a, b]) visor.resalta(23);
    esSuRaiz(queLleva(a.entero())!, await delFichero(a.uos, 23));
    esSuRaiz(queLleva(b.entero())!, await delFichero(b.uos, 23, '_v2'));
    expect([a.entero()!.matrix, b.entero()!.matrix]).toEqual([a.raices!.matrix, b.raices!.matrix]);
    expect(a.entero()!.matrix).not.toEqual(b.entero()!.matrix);
  });

  it('sin escaneo, o si el escaneo no lo numera, el CBCT lo enseña entero, corona incluida', async () => {
    const sinCompuesto = ['asset.composite', 'asset.seg_composite', 'asset.seg_appearance'];
    for (const cambia of [sin(...sinCompuesto, 'asset.appearance'), sin(...sinCompuesto)]) {
      const { uos, visor, entero } = await abre({ ...FINO, cambia });
      visor.resalta(23);
      expect(queLleva(entero())).toEqual(await delFichero(uos, 23));
    }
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

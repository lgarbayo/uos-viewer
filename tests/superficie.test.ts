import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Group, Mesh, ShaderMaterial } from 'three';

import { MARFIL } from '../src/app/Escaner';
import { calculaAqui, regenera } from '../src/app/Regenera';
import { leeSuperficie, peliculaDe } from '../src/app/Superficie';
import { calculaColor, type Peticion } from '../src/uos/ColorMalla';
import { leeGlb } from '../src/uos/Glb';
import { leePly } from '../src/uos/Ply';
import { BlobReader } from '../src/uos/Reader';
import { campoDesdeSplats } from '../src/uos/SplatsKhr';
import { UosLoader } from '../src/uos/UosLoader';
import { lienzoFalso, ponVentanaFalsa } from './lienzo-falso';
import { casoSintetico, type OpcionesCaso } from './sintetico/caso';
import type { AssetSintetico } from './sintetico/contenedor';

/**
 * La superficie del escaneo con luz: qué color lleva, qué se ve en cada modo y qué se suelta.
 *
 * Lo que guardan es que no mienta: el color es el de las gaussianas, y lo que no lo tiene lo dice.
 */

vi.mock('three', async (original) => ({ ...await original<typeof import('three')>(),
  WebGLRenderer: (await import('./lienzo-falso')).RendererFalso }));
/** El rasterizador de splats, sin dibujar: un grupo con sus escenas. `alCargar` corre antes de tenerlas. */
const biblioteca = vi.hoisted(() => ({ alCargar: async (): Promise<void> => {} }));
vi.mock('@mkkellogg/gaussian-splats-3d', async () => {
  const { Group: Grupo } = await import('three');
  return { SceneFormat: {}, SceneRevealMode: {}, DropInViewer: class extends Grupo {
    private readonly escenas: { visible: boolean; opacity: number }[] = [];
    readonly viewer = { splatMesh: null, update: vi.fn(), getSceneCount: () => this.escenas.length,
      getSplatScene: (i: number) => this.escenas[i] };
    async addSplatScenes(nuevas: unknown[]): Promise<void> {
      await biblioteca.alCargar();
      this.escenas.push(...nuevas.map(() => ({ visible: true, opacity: 1 })));
    }
    async dispose(): Promise<void> {}
  } };
});

const { Visor } = await import('../src/app/Visor');

/** Un caso con la malla del escaneo y la apariencia en su GLB, que es como los escribe hoy el emisor. */
const abre = async (o: OpcionesCaso): Promise<UosLoader> => UosLoader.abrir(new BlobReader(new Blob(
  [await casoSintetico({ malla: 8, porCorona: 90, paso: 4, enGlb: true, ...o }) as BlobPart])));

const marfil = MARFIL.map((c) => Math.round(c * 255));

/** Los tonos distintos que llevan los vértices de un código FDI, o los de todos los dientes. */
const tonos = ({ tono, fdi }: { tono: Uint8Array; fdi: Float32Array }, cuales: (f: number) => boolean): number[][] =>
  [...new Set([...fdi.keys()].filter((i) => cuales(fdi[i]!)).map((i) => tono.slice(i * 4, i * 4 + 3).join()))]
    .map((s) => s.split(',').map(Number));
const enDientes = (f: number): boolean => f > 0;
const enEncia = (f: number): boolean => f === 0;

/** El color, en el fichero, de la primera gaussiana de la apariencia, que es de un diente, y de la última, de la encía. */
async function deGaussianas(uos: UosLoader, id: string): Promise<{ diente: number[]; encia: number[] }> {
  const asset = uos.porPrioridad.find((a) => a.id === id)!, bytes = await uos.bytes(asset);
  const { n, columnas } = asset.uri.endsWith('.glb') ? campoDesdeSplats(leeGlb(bytes, true).splats!) : leePly(bytes);
  const { color_gain = 1 } = (await uos.sidecar<{ color_gain?: number }>(asset))!;
  const color = (i: number): number[] => [0, 1, 2].map((c) =>
    Math.floor((columnas[`f_dc_${c}`]![i]! * 0.28209479177387814 + 0.5) * color_gain * 255));
  return { diente: color(0), encia: color(n - 1) };
}

const superficie = (uos: UosLoader, id = 'asset.scene', apariencia: string | null = 'asset.appearance') =>
  leeSuperficie(uos, uos.porPrioridad.find((a) => a.id === id)!, apariencia, calculaAqui);

describe('el color de la superficie', () => {
  it.each([['en su GLB', true], ['en un `.ply`, como antes', false]])(
    'es el de las gaussianas, sin aclararlo ni saturarlo: con la apariencia %s', async (_donde, enGlb) => {
    const uos = await abre({ enGlb });
    const d = await superficie(uos);
    const color = await deGaussianas(uos, 'asset.appearance');
    // En el caso sintético todos los dientes llevan un tono, y toda la encía, otro.
    expect(tonos(d, enDientes)).toEqual([color.diente]);
    expect(tonos(d, enEncia)).toEqual([color.encia]);
    expect(d.info).toMatchObject({ id: 'asset.scene', color: 'asset.appearance', sinColor: 0,
      numerada: true, etiquetas: 'asset.seg_scene', motivo: null, vertices: d.posiciones.length / 3 });
  });

  /** Cuánto se apartan, como mucho, dos listas de tonos de 0 a 255. */
  const separa = (a: Uint8Array, b: Uint8Array): number => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i]!)), 0);

  it.each([['en su GLB', true], ['en un `.ply`, como antes', false]])(
    'es el mismo si toda la serie va más oscura y `color_gain` lo dice: con la apariencia %s', async (_donde, enGlb) => {
      const [antes, ahora] = [await abre({ enGlb, sinGanancia: true }), await abre({ enGlb })];
      const grado0 = async (uos: UosLoader): Promise<number[]> => {
        const bytes = await uos.bytes(uos.porPrioridad.find((a) => a.id === 'asset.appearance')!);
        const c = (enGlb ? campoDesdeSplats(leeGlb(bytes, true).splats!) : leePly(bytes)).columnas;
        return [0, 1, 2].map((k) => c[`f_dc_${k}`]![0]! * 0.28209479177387814 + 0.5);
      };
      // Los dos ficheros llevan números distintos, y el color que se lee de ellos es uno: el del esmalte.
      expect((await grado0(antes))[0]! / (await grado0(ahora))[0]!).toBeCloseTo(1 / 0.65, 5);
      const [a, b] = [await superficie(antes), await superficie(ahora)];
      // Un paso de 255 es lo que puede mover escribirlos en 32 bits.
      expect(separa(a.tono, b.tono)).toBeLessThanOrEqual(1);
      expect(separa(Uint8Array.from(tonos(b, enDientes).flat()), Uint8Array.of(237, 227, 204))).toBeLessThanOrEqual(1);
      const [stlAntes, stl] = [await regenera(antes, () => {}, calculaAqui), await regenera(ahora, () => {}, calculaAqui)];
      expect(separa(stlAntes.rgb, stl.rgb)).toBeLessThanOrEqual(1);
      // Quien quiera rehacer el fichero necesita saber con cuánto se leyó.
      expect([stlAntes, stl].map((r) => JSON.parse(r.meta).desde.color_gain)).toEqual([undefined, 1 / 0.65]);
    });

  it.each([0, -1.4, '1.4', null])('un `color_gain` que no vale no cambia nada: %j', async (color_gain) => {
    const con = await abre({ sinGanancia: true, cambia: (d) => ({ ...d, assets: d.assets.map((a) =>
      (a.id === 'asset.appearance' ? { ...a, sidecar: { uri: a.sidecar!.uri, json: { ...a.sidecar!.json as object, color_gain } } } : a)) }) });
    expect((await superficie(con)).tono).toEqual((await superficie(await abre({ sinGanancia: true }))).tono);
  });

  it('a cada vértice lo colorean las gaussianas de su pieza', async () => {
    const uos = await abre({});
    let pedido: Peticion | undefined;
    await leeSuperficie(uos, uos.porPrioridad.find((a) => a.id === 'asset.scene')!, 'asset.appearance',
      (p, avisa) => calculaAqui(pedido = p, avisa));
    expect(pedido!.paraVer!.fdi).toHaveLength(pedido!.sigma.length);
    expect(new Set(pedido!.paraVer!.fdi)).toEqual(new Set(pedido!.fdiVertice));
  });

  it('lleva la sombra que el emisor escribe en cada gaussiana, y si no la escribe no se inventa', async () => {
    const sombras = async (sombra?: number): Promise<Set<number>> =>
      new Set((await superficie(await abre({ sombra }))).tono.filter((_, i) => i % 4 === 3));
    expect(await sombras()).toEqual(new Set([255]));
    expect(await sombras(0.4)).toEqual(new Set([102]));
  });

  it('un diente sin color declarado lleva el que enseñan sus gaussianas, y no el gris del fichero', async () => {
    // El informe del caso sintético no declara el color de ninguno.
    const uos = await abre({});
    const exportado = await regenera(uos, () => {}, calculaAqui);
    const d = await superficie(uos);
    const i = d.fdi.indexOf(11);
    expect([...exportado.rgb.slice(i * 3, i * 3 + 3)]).toEqual([160, 160, 160]);
    expect([...d.tono.slice(i * 4, i * 4 + 3)]).toEqual((await deGaussianas(uos, 'asset.appearance')).diente);
  });

  it('sin apariencia va entera en el marfil de siempre, y lo dice', async () => {
    const d = await superficie(await abre({ conApariencia: false }), 'asset.scene', null);
    expect(tonos(d, () => true)).toEqual([marfil]);
    expect(d.info).toMatchObject({ color: null, heredados: 0, sinColor: 0, numerada: true });
  });

  it('no coge el de una apariencia que no es la que se ve', async () => {
    const d = await superficie(await abre({}), 'asset.scene', 'asset.otra');
    expect(tonos(d, () => true)).toEqual([marfil]);
    expect(d.info.color).toBeNull();
  });

  it('en la segunda visita salen su malla y su apariencia', async () => {
    const uos = (await abre({ segunda: { unida: true } })).deVisita('v2');
    const d = await superficie(uos, 'asset.scene_v2', 'asset.appearance_v2');
    expect(d.info).toMatchObject({ id: 'asset.scene_v2', color: 'asset.appearance_v2', sinColor: 0,
      etiquetas: 'asset.seg_scene_v2' });
    expect(tonos(d, enDientes)).toEqual([(await deGaussianas(uos, 'asset.appearance_v2')).diente]);
  });

  it('con etiquetas que no son de esa malla, no dice de qué pieza es cada vértice: dice por qué', async () => {
    const uos = await abre({ cambia: (d) => ({ ...d, assets: d.assets.map((a): AssetSintetico =>
      (a.id !== 'asset.seg_scene' ? a : { ...a, sidecar: { uri: a.sidecar!.uri, json: {
        ...a.sidecar!.json as object, encoding: { ...(a.sidecar!.json as { encoding: object }).encoding,
          source_positions_sha256: '0'.repeat(64) } } } })) }) });
    const d = await superficie(uos);
    expect(d.fdi.every((f) => f === 0)).toBe(true);
    expect(d.info).toMatchObject({ numerada: false, etiquetas: null, color: 'asset.appearance' });
    expect(d.info.motivo).toMatch(/orden de posiciones/);
  });
});

describe('los vértices a los que no llega ninguna gaussiana', () => {
  /** Una tira de `n` cuadrados de 1 mm, con una gaussiana roja encima del primer vértice. */
  const tira = (n: number, fdi: (columna: number) => number): Peticion => {
    const posiciones: number[] = [], indices: number[] = [], codigos: number[] = [];
    for (let i = 0; i <= n; i++) for (const y of [0, 1]) { posiciones.push(i, y, 0); codigos.push(fdi(i)); }
    for (let i = 0; i < n * 2; i += 2) indices.push(i, i + 2, i + 1, i + 2, i + 3, i + 1);
    return { posiciones: Float32Array.from(posiciones), indices: Uint32Array.from(indices),
      fdiVertice: Int16Array.from(codigos), centros: Float32Array.of(0, 0.5, 0), fdc: Float32Array.of(9, -9, -9),
      opacidad: Float32Array.of(1), sigma: Float32Array.of(0.3), ao: Float32Array.of(0.5), conColor: [11, 12] };
  };
  const ROJO = [255, 0, 0], GRIS = [160, 160, 160];
  const paraVer = { neutro: [1, 2, 3], fdi: null } as const;
  const columna = ({ rgb }: { rgb: Uint8Array }, i: number): number[] => [...rgb.slice(i * 6, i * 6 + 3)];

  it('en pantalla heredan el color de su pieza hasta donde llegue, y en el fichero sólo de cerca', () => {
    const pantalla = calculaColor({ ...tira(10, () => 11), paraVer }, () => {});
    expect(columna(pantalla, 10)).toEqual(ROJO);
    expect(pantalla.medidos + pantalla.rellenados).toBe(22);
    const fichero = calculaColor(tira(10, () => 11), () => {});
    expect(columna(fichero, 3)).toEqual(ROJO);
    expect(columna(fichero, 10)).toEqual(GRIS);
  });

  it('pero nunca el de la pieza de al lado: se quedan en el neutro y se cuentan', () => {
    const r = calculaColor({ ...tira(10, (i) => (i < 5 ? 11 : 12)), paraVer }, () => {});
    expect(columna(r, 4)).toEqual(ROJO);
    expect(columna(r, 5)).toEqual([1, 2, 3]);
    expect(22 - r.medidos - r.rellenados).toBe(12);
  });

  it('al cuello de un diente no le llega el color de la encía, si consta de quién es cada gaussiana', () => {
    const p = tira(4, () => 11);
    const dos = { ...p, centros: Float32Array.of(0, 0.5, 0, 0, 0.5, 0), fdc: Float32Array.of(9, -9, -9, -9, 9, -9),
      opacidad: Float32Array.of(1, 1), sigma: Float32Array.of(0.3, 0.3), ao: undefined };
    const con = (fdi: Int16Array | null) => calculaColor({ ...dos, paraVer: { ...paraVer, fdi } }, () => {});
    expect(columna(con(null), 0)).toEqual([127, 127, 0]);
    expect(columna(con(Int16Array.of(11, 0)), 0)).toEqual(ROJO);
    // Una pieza que no numera ninguna gaussiana se ve como la pintan ellas: con las que tenga encima.
    expect(columna(con(Int16Array.of(12, 0)), 0)).toEqual([127, 127, 0]);
  });

  it('la sombra va con los mismos pesos y se hereda igual, y donde no hay de quién, no la hay', () => {
    const r = calculaColor({ ...tira(10, () => 11), paraVer }, () => {});
    expect([r.sombra![0], r.sombra![20]]).toEqual([128, 128]);
    const dos = calculaColor({ ...tira(10, (i) => (i < 5 ? 11 : 12)), paraVer }, () => {});
    expect([dos.sombra![8], dos.sombra![20]]).toEqual([128, 255]);
  });
});

describe('la película que brilla', () => {
  /** Un cuadrado plano, con la normal del primer vértice torcida como la deja el ruido de un escáner. */
  const normales = Float32Array.of(0.6, 0, 0.8, 0, 0, 1, 0, 0, 1, 0, 0, 1);
  const indices = Uint32Array.of(0, 1, 2, 1, 3, 2);

  it('endereza el ruido de las normales, y las medidas no se tocan', () => {
    const copia = normales.slice();
    const p = peliculaDe(normales, Float32Array.of(11, 11, 11, 11), indices);
    expect(normales).toEqual(copia);
    expect(p[2]! / Math.hypot(p[0]!, p[1]!, p[2]!)).toBeGreaterThan(0.99);
    expect([p[3], p[7], p[11], p[15]].every((v) => Math.abs(v! - 1) < 1e-6)).toBe(true);
  });

  it('es diente lejos de la encía, y pasa de una a otra poco a poco', () => {
    const p = peliculaDe(normales, Float32Array.of(0, 11, 11, 11), indices);
    expect(p[3]).toBeGreaterThan(0);
    expect(p[3]).toBeLessThan(p[15]!);
    expect(p[15]).toBeLessThan(1);
  });
});

describe('qué se ve en cada modo', () => {
  /** Los workers que se crean. Cada uno contesta cuando se le dice. */
  let workers: { peticion: Peticion | null; contesta: () => void; terminado: boolean }[];
  /** El bucle de dibujo, para dar un fotograma cuando haga falta. */
  let fotograma: () => void;
  let visores: V[];
  beforeEach(() => {
    workers = [];
    visores = [];
    ponVentanaFalsa();
    vi.stubGlobal('document', { createElement: lienzoFalso });
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => { fotograma = f; return 0; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('Worker', class {
      onmessage: ((ev: { data: unknown }) => void) | null = null;
      private readonly yo: (typeof workers)[number] = { peticion: null, terminado: false,
        contesta: () => this.onmessage!({ data: calculaColor(this.yo.peticion!, () => {}) }) };
      constructor() { workers.push(this.yo); }
      postMessage(p: Peticion): void { this.yo.peticion = p; }
      terminate(): void { this.yo.terminado = true; }
    });
  });
  afterEach(async () => {
    biblioteca.alCargar = async () => {};
    await Promise.all(visores.map((v) => v.dispose()));
    vi.unstubAllGlobals();
  });

  type V = InstanceType<typeof Visor>;
  const monta = (): V => {
    const v = new Visor({ appendChild() {} } as unknown as HTMLElement);
    visores.push(v);
    return v;
  };
  const malla = (v: V): Mesh | undefined => v.escena.scene.children
    .find((o) => (o as Mesh).geometry?.hasAttribute('tono')) as Mesh | undefined;
  const gaussianas = (v: V): Group => v.apariencia.grupo as unknown as Group;
  const uniforms = (v: V): object => Object.fromEntries(Object.entries(
    (malla(v)!.material as ShaderMaterial).uniforms).map(([k, { value }]) => [k, value as unknown]));
  const carga = async (v: V, o: OpcionesCaso = {}) => v.carga(await abre(o), await v.vacia());
  const enMarcha = () => workers.filter((w) => w.peticion && !w.terminado);
  /** Espera a que la superficie pida su color, y se lo da. */
  const prepara = async (v: V): Promise<void> => {
    await vi.waitFor(() => expect(enMarcha()).toHaveLength(1));
    enMarcha()[0]!.contesta();
    await v.luzLista();
  };

  it('un caso se abre con sus gaussianas aunque traiga la malla, y la luz las cambia por ella', async () => {
    const visor = monta();
    expect((await carga(visor)).malla).toBe('asset.scene');
    await prepara(visor);
    const delCbct = () => visor.splats.capas.filter((c) => c.encendida && !c.soloSeleccion).map((c) => c.id);
    expect(delCbct()).toEqual(['asset.field', 'asset.composite#raices']);
    expect([gaussianas(visor).visible, malla(visor)!.visible]).toEqual([true, false]);
    visor.ponLuz(true);
    expect([gaussianas(visor).visible, malla(visor)!.visible]).toEqual([false, true]);
    // El hueso y las raíces, igual en los dos.
    expect(delCbct()).toEqual(['asset.field', 'asset.composite#raices']);
    visor.ponLuz(false);
    expect([gaussianas(visor).visible, malla(visor)!.visible]).toEqual([true, false]);
  });

  it('sin malla, o mientras no esté lista, pedirla no deja la pantalla vacía', async () => {
    const visor = monta();
    expect((await carga(visor, { malla: undefined })).malla).toBeNull();
    await expect(visor.luzLista()).rejects.toThrow('no trae la malla');
    visor.ponLuz(true);
    expect(gaussianas(visor).visible).toBe(true);
    await carga(visor);
    visor.ponLuz(true);
    expect(gaussianas(visor).visible).toBe(true);
  });

  it('lleva puestas la pieza elegida y la encía, también las de antes de estar lista', async () => {
    const visor = monta();
    await carga(visor);
    visor.resalta(11);
    await prepara(visor);
    // La encía sale oculta, como en las gaussianas.
    expect(uniforms(visor)).toMatchObject({ resaltada: 11, conEncia: 0 });
    visor.ponLuz(true);
    visor.resalta(null);
    visor.enciendeEncia(true);
    expect(uniforms(visor)).toMatchObject({ resaltada: -1, conEncia: 1 });
  });

  it('mientras no se ven, las gaussianas se siguen ordenando para la cámara', async () => {
    const visor = monta();
    await carga(visor);
    await prepara(visor);
    const { update } = (gaussianas(visor) as unknown as { viewer: { update: ReturnType<typeof vi.fn> } }).viewer;
    fotograma();
    expect(update).not.toHaveBeenCalled();
    visor.ponLuz(true);
    fotograma();
    expect(update).toHaveBeenCalledWith(visor.escena.renderer, visor.escena.camera);
  });

  it('al abrir otra cosa no queda nada de la anterior, y se ve con gaussianas', async () => {
    const visor = monta();
    await carga(visor);
    await prepara(visor);
    visor.ponLuz(true);
    const vieja = malla(visor)!, soltada = vi.fn();
    vieja.geometry.addEventListener('dispose', soltada);
    await carga(visor);
    expect(soltada).toHaveBeenCalled();
    expect(malla(visor)).toBeUndefined();
    expect(gaussianas(visor).visible).toBe(true);
    await prepara(visor);
    expect(malla(visor)!.visible).toBe(false);
  });

  it('un caso que se dejó a medias no prepara su superficie encima de la del siguiente', async () => {
    const visor = monta();
    let falla: (() => void) | undefined;
    biblioteca.alCargar = () => new Promise((_, rechaza) => { falla = () => rechaza(new Error('se soltó')); });
    // Sin apariencia, las coronas salen del compuesto, y si no se pintan la carga sigue sin ellas.
    const vieja = carga(visor, { conApariencia: false });
    vieja.catch(() => {});
    await vi.waitFor(() => expect(falla).toBeDefined());
    await visor.vacia();
    falla!();
    await expect(vieja).rejects.toThrow('se desmontó durante la carga');
    await expect(visor.luzLista()).rejects.toThrow('no trae la malla');
  });

  it('cerrar mientras se prepara para su worker, y lo que tarde en llegar ya no se dibuja', async () => {
    const visor = monta();
    await carga(visor);
    await vi.waitFor(() => expect(enMarcha()).toHaveLength(1));
    const lista = visor.luzLista();
    await visor.dispose();
    await expect(lista).rejects.toThrow();
    expect(workers).toMatchObject([{ terminado: true }]);
    expect(malla(visor)).toBeUndefined();
  });

  it('cerrar suelta su geometría, su material y su tabla de luz', async () => {
    const visor = monta();
    await carga(visor);
    await prepara(visor);
    const { geometry, material } = malla(visor)!, soltado = vi.fn();
    for (const x of [geometry, material as ShaderMaterial, (uniforms(visor) as { tabla: Mesh['geometry'] }).tabla]) {
      x.addEventListener('dispose', soltado);
    }
    await visor.dispose();
    expect(soltado).toHaveBeenCalledTimes(3);
    expect(workers).toMatchObject([{ terminado: true }]);
  });

  it('un caso que sólo trae la malla se encuadra con ella', async () => {
    const visor = monta();
    const r = await carga(visor, { cambia: (d) => ({ ...d, assets: d.assets.filter((a) => /scene$|clinical/.test(a.id)) }) });
    expect(r).toMatchObject({ malla: 'asset.scene', apariencia: null, hueso: null });
    await visor.luzLista();
    malla(visor)!.geometry.computeBoundingBox();
    expect(visor.caja).toEqual(malla(visor)!.geometry.boundingBox);
  });
});

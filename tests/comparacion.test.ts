import { Box3, Matrix4, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { vistasDe, type Caso } from '../src/app/Caso';
import {
  abreFicheros, acompanante, union, vistaDoblePieza, vistasDobles, type Contenido,
} from '../src/app/Comparacion';
import { marcosDe } from '../src/app/Marcos';
import type { Manifiesto } from '../src/uos/Manifest';
import { BlobReader } from '../src/uos/Reader';
import { UosLoader } from '../src/uos/UosLoader';
import { visitasDe } from '../src/uos/Visitas';
import { lienzoFalso, ponVentanaFalsa } from './lienzo-falso';
import { Arcada } from './sintetico/arcada';
import {
  casoSintetico, CBCT_A_ESCANER, CBCT_A_ESCANER_2, MARCO_CBCT, MARCO_ESCANER, MARCO_ESCANER_2,
  type OpcionesCaso,
} from './sintetico/caso';

/**
 * Dos visitas del mismo paciente, en un contenedor o en dos. Lo que guardan estos tests: que lo de una
 * no se mezcle con lo de la otra, y que sólo se den por alineadas si una registración lo declara.
 *
 * En la segunda visita el escáner está en otra postura y falta el 26: ver `sintetico/caso.ts`.
 */

vi.mock('three', async (original) => ({ ...await original<typeof import('three')>(),
  WebGLRenderer: (await import('./lienzo-falso')).RendererFalso }));

const { Visor, VisorLiberado } = await import('../src/app/Visor');

const REVISION = { sin: [26] };
const fichero = async (o: OpcionesCaso = {}): Promise<File> =>
  new File([await casoSintetico({ porCorona: 8, paso: 4, ...o }) as BlobPart], 'uno.uos');
const abre = async (o: OpcionesCaso = {}): Promise<UosLoader> =>
  UosLoader.abrir(new BlobReader(await fichero(o)));
const conDos = (unida: boolean, o: OpcionesCaso = {}): Promise<UosLoader> =>
  abre({ ...o, segunda: { arcada: REVISION, unida } });

/** Todo lo que se dibuja de cada visita cae en un cubo holgado alrededor de su arcada. */
const caja = (m: Matrix4): Box3 =>
  new Box3(new Vector3(-45, -45, -45), new Vector3(45, 45, 45)).applyMatrix4(m);
/** El centro de una pieza donde lo ve el escáner de cada visita. */
const pieza = (fdi: number, m: Matrix4): Vector3 =>
  new Vector3(...new Arcada().diente(fdi).centro).applyMatrix4(m);

/** Lo que `Comparacion` mira de un caso, sin abrirlo en ningún visor. */
async function casoDe(uos: UosLoader, visita: string, m: Matrix4): Promise<Caso> {
  const deVisita = uos.deVisita(visita);
  const marcos = await marcosDe(deVisita);
  const vistas = await vistasDe(deVisita, marcos.escena, caja(m));
  const dePieza = (v: { id: string }): number => Number(/pieza_(\d\d)/.exec(v.id)?.[1] ?? 0);
  return { uos, deVisita, manifiesto: uos.manifiesto, marcos, vistas,
    generales: vistas.filter((v) => !dePieza(v)),
    vistaDePieza: new Map(vistas.filter(dePieza).map((v) => [dePieza(v), v])) } as unknown as Caso;
}
const losDos = async (uos: UosLoader, otro = uos): Promise<[Caso, Caso]> =>
  [await casoDe(uos, 'v1', CBCT_A_ESCANER),
    await casoDe(otro, uos === otro ? 'v2' : 'v1', CBCT_A_ESCANER_2)];

describe('el visor no dibuja dos visitas juntas', () => {
  beforeEach(() => {
    ponVentanaFalsa();
    vi.stubGlobal('document', { createElement: lienzoFalso });
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });
  afterEach(() => vi.unstubAllGlobals());
  const visor = () => new Visor({ appendChild() {} } as unknown as HTMLElement);

  it('se niega si nadie le dice cuál', async () => {
    const uno = visor();
    await expect(uno.carga(await conDos(true), await uno.vacia())).rejects.toThrow(/nunca se dibujan juntas/);
  });

  it.each([['con capas', true], ['sin nada que dibujar', false]])(
    'una carga %s que se quedó atrás no toca la siguiente', async (_que, conCapas) => {
      // Cambiar deprisa de visita: la primera despierta cuando ya se ha pedido la segunda.
      const uno = visor(), uos = await conDos(true, { cambia: (d) => ({ ...d,
        assets: d.assets.filter((a) => conCapas || a.kind !== 'mesh_gs_scene') }) });
      const vieja = await uno.vacia();
      await uno.vacia();
      await expect(uno.carga(uos.deVisita('v1'), vieja)).rejects.toBeInstanceOf(VisorLiberado);
    });
});

describe('cada visita se dibuja en el marco de SU escaneo', () => {
  it('que en la segunda no es el canónico', async () => {
    const uos = await conDos(true);
    expect(await marcosDe(uos.deVisita('v1'))).toEqual({ escena: MARCO_ESCANER, origen: MARCO_ESCANER });
    expect(await marcosDe(uos.deVisita('v2'))).toEqual({ escena: MARCO_ESCANER_2, origen: MARCO_ESCANER_2 });
  });

  it('y sin apariencia, en el canónico si las capas llegan a él', async () => {
    const uos = await abre({ conApariencia: false, segunda: { unida: false, conCbct: true } });
    expect(await marcosDe(uos.deVisita('v1'))).toEqual({ escena: MARCO_ESCANER, origen: MARCO_CBCT });
    // La segunda no llega: se dibuja en el suyo, no donde caiga.
    expect((await marcosDe(uos.deVisita('v2'))).escena).toBe('frame.ct_v2');
  });

  it('las cámaras, que el spec escribe en el canónico, se llevan a él', async () => {
    const [, b] = await losDos(await conDos(true));
    const v = b.vistaDePieza.get(16)!;
    expect(new Vector3(...v.camera.target).distanceTo(pieza(16, CBCT_A_ESCANER_2))).toBeLessThan(1e-6);
    // Girar una cámara no la acerca.
    const { position, target } = v.camera;
    expect(new Vector3(...position).distanceTo(new Vector3(...target))).toBeCloseTo(45, 6);
  });

  it('las de una visita sin unir sólo valen si miran a algo que se dibuje', async () => {
    const uos = await conDos(false);
    const b = uos.deVisita('v2');
    expect(await vistasDe(b, MARCO_ESCANER_2, caja(CBCT_A_ESCANER_2))).toHaveLength(2 + 13);
    // Escritas donde está la primera, encuadrarían el vacío.
    expect(await vistasDe(b, MARCO_ESCANER_2, new Box3(new Vector3(500, 500, 500),
      new Vector3(600, 600, 600)))).toEqual([]);
    expect(await vistasDe(b, MARCO_ESCANER_2, null)).toEqual([]);
  });
});

describe('si dos visitas están alineadas lo dice el contenedor, no el visor', () => {
  it('con una registración entre sus escaneos, la misma pieza cae en el mismo sitio', async () => {
    const [a, b] = await losDos(await conDos(true));
    const u = union(a, b)!;
    expect(u.pasos.map((p) => p.registro.id)).toEqual(['reg.ios_v2_to_ios']);
    expect(u.sinVerificar).toBe(true);
    for (const fdi of [11, 16, 27]) {
      expect(pieza(fdi, CBCT_A_ESCANER).applyMatrix4(u.matriz)
        .distanceTo(pieza(fdi, CBCT_A_ESCANER_2))).toBeLessThan(1e-6);
    }
  });

  it('sin ella NO están alineadas, aunque el visor pudiera poner una encima de otra', async () => {
    const [a, b] = await losDos(await conDos(false));
    expect(union(a, b)).toBeNull();
  });

  it('declarar el mismo marco no las alinea: entre dos visitas el formato lo da por falso', async () => {
    const uos = await conDos(true, { cambia: (d) => ({ ...d, registros: d.registros.slice(0, 1),
      assets: d.assets.map((a) => (a.frame === MARCO_ESCANER_2 ? { ...a, frame: MARCO_ESCANER } : a)) }) });
    const [a, b] = await losDos(uos);
    expect(a.marcos).toEqual(b.marcos);
    expect(union(a, b)).toBeNull();
  });

  it('dos ficheros no lo están nunca, aunque sus marcos se llamen igual', async () => {
    const [a, b] = await losDos(await abre(), await abre({ aEscaner: CBCT_A_ESCANER_2 }));
    expect(a.marcos).toEqual(b.marcos);
    expect(union(a, b)).toBeNull();
    // Ni aunque uno declare una registración entre dos marcos que se llaman como los suyos.
    const [c] = await losDos(await conDos(true)), [, d] = await losDos(await conDos(true));
    expect(union(c, d)).toBeNull();
  });

  it('dibujadas las dos en el canónico, sigue nombrando las registraciones que las juntan', async () => {
    const [a, b] = await losDos(
      await abre({ conApariencia: false, segunda: { unida: true, conCbct: true } }));
    const u = union(a, b)!;
    expect([a.marcos.escena, b.marcos.escena]).toEqual([MARCO_ESCANER, MARCO_ESCANER]);
    expect(u.matriz.equals(new Matrix4())).toBe(true);
    expect(u.pasos.map((p) => p.registro.id)).toEqual(
      ['reg.ct_to_ios', 'reg.ios_v2_to_ios', 'reg.ct_to_ios_v2']);
  });

  it('una registración con la matriz mal escrita no une nada', async () => {
    const [a, b] = await losDos(await conDos(false));
    const rota = { ...a.manifiesto, registrations: [...a.manifiesto.registrations, { id: 'reg.rota',
      source_frame: MARCO_ESCANER_2, target_frame: MARCO_ESCANER, method: 'manual',
      transform_4x4_row_major: [1, 0, 0] }] } as unknown as Manifiesto;
    expect(union({ ...a, manifiesto: rota }, b)).toBeNull();
  });
});

describe('qué vistas se pueden poner en los dos lados', () => {
  const nombres = (v: ReturnType<typeof vistasDobles>) => v.map((x) => [(x.a ?? x.b)!.label, !!x.a, !!x.b]);

  it('sin unir, las que guardan las dos: por id o por nombre', async () => {
    const [a, b] = await losDos(await conDos(false));
    // Los ids no se pueden repetir en un contenedor: la segunda guarda `view.oclusal_v2`.
    expect(nombres(vistasDobles(a, b, false))).toEqual([['Oclusal', true, true], ['Frontal', true, true]]);
    const sinFrontal = { ...b, generales: b.generales.slice(0, 1) };
    expect(nombres(vistasDobles(a, sinFrontal, false))).toEqual([['Oclusal', true, true]]);
    expect(vistaDoblePieza(a, b, false, 16)).toMatchObject({ a: { id: 'view.pieza_16' }, b: { id: 'view.pieza_16_v2' } });
    // El 26 falta en la segunda: no hay su vista, y la de la primera no vale para las dos.
    expect(vistaDoblePieza(a, b, false, 26)).toBeNull();
  });

  it('unidas, cualquiera: la cámara de una se lleva a la otra', async () => {
    const [a, b] = await losDos(await conDos(true));
    const otra = { ...b, generales: [{ ...b.generales[0]!, id: 'view.x', label: 'Sólo en la segunda' }] };
    expect(nombres(vistasDobles(a, otra, true))).toEqual(
      [['Oclusal', true, false], ['Frontal', true, false], ['Sólo en la segunda', false, true]]);
    expect(vistaDoblePieza(a, b, true, 26)).toMatchObject({ a: { id: 'view.pieza_26' }, b: null });
  });
});

describe('abrir uno o dos ficheros', () => {
  const lados = (c: readonly Contenido[]) =>
    c.map((x) => (x.fase === 'abierto' ? x.visita?.date : x.fase));

  it('uno con dos visitas da las dos, de la más antigua a la más reciente', async () => {
    const [a, b] = await abreFicheros([await fichero({ segunda: { unida: true } })]);
    expect(lados([a!, b!])).toEqual(['2026-01-15', '2026-12-10']);
    expect(a!.fase === 'abierto' && b!.fase === 'abierto' && a!.uos === b!.uos).toBe(true);
    expect(lados(await abreFicheros([await fichero()]))).toEqual(['2026-01-15']);
  });

  it('dos ficheros se ordenan por fecha, se elijan en el orden que se elijan', async () => {
    const antes = await fichero();
    const despues = await fichero({ visita: { id: 'v1', date: '2026-12-10' } });
    for (const orden of [[antes, despues], [despues, antes]]) {
      expect(lados(await abreFicheros(orden))).toEqual(['2026-01-15', '2026-12-10']);
    }
  });

  it('si uno no se puede abrir, el otro se enseña igual', async () => {
    const [a, b] = await abreFicheros([await fichero(), new File(['no es un ZIP'], 'otro.uos')]);
    expect(lados([a!, b!])).toEqual(['2026-01-15', 'error']);
  });

  it('al lado de una visita va la anterior, y al de la primera, la siguiente', async () => {
    const m = (await conDos(true)).manifiesto;
    const [v1, v2] = visitasDe(m);
    expect(acompanante(m, v2!)).toBe(v1);
    expect(acompanante(m, v1!)).toBe(v2);
    expect(acompanante((await abre()).manifiesto, v1!)).toBeNull();
  });
});

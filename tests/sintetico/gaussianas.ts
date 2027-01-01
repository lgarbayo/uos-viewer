/**
 * Las capas de gaussianas de la arcada sintética, en los perfiles que define el formato.
 *
 * Cada una con su sidecar `.gs.json`: es lo que dice qué significan sus columnas, y lo que el
 * visor mira para decidir qué hacer con ellas.
 */

import { Matrix4, Quaternion, Vector3 } from 'three';

import { plyDesdeCampo } from '../../src/uos/SplatsKhr';
import { Arcada, mallaEscaner, superficieCoronas, superficieEncia, type PuntoSuperficie } from './arcada';

const C0 = 0.28209479177387814;
const C1 = 0.4886025119029199;
const ESMALTE = [0.93, 0.89, 0.8] as const;
const ENCIA = [0.82, 0.52, 0.5] as const;
/** Cuánto oscurece el relieve lo que no mira a la cámara. Igual que `Escaner.RELIEVE`. */
const RELIEVE = 0.35;

export interface CapaSintetica {
  readonly ply: Uint8Array;
  readonly descriptor: Record<string, unknown>;
  /** Un código FDI por gaussiana, 0 si no es de ninguna pieza. */
  readonly etiquetas: Int16Array;
}

/** Un PLY binario con todas las columnas en `float`, que es como los escribe el emisor. */
export function escribePly(
  columnas: Readonly<Record<string, ArrayLike<number>>>, comentarios: readonly string[] = [],
): Uint8Array {
  const nombres = Object.keys(columnas);
  const n = columnas[nombres[0]!]!.length;
  const cabecera = new TextEncoder().encode(
    'ply\nformat binary_little_endian 1.0\n' + comentarios.map((c) => `comment ${c}\n`).join('') +
    `element vertex ${n}\n` + nombres.map((k) => `property float ${k}\n`).join('') + 'end_header\n');
  const cuerpo = new Float32Array(n * nombres.length);
  nombres.forEach((k, j) => {
    for (let i = 0; i < n; i++) cuerpo[i * nombres.length + j] = columnas[k]![i]!;
  });
  const fuera = new Uint8Array(cabecera.length + cuerpo.byteLength);
  fuera.set(cabecera);
  fuera.set(new Uint8Array(cuerpo.buffer), cabecera.length);
  return fuera;
}

const columnasDe = (nombres: readonly string[], medidas: boolean): object[] =>
  nombres.map((name) => ({ name, scale: 'linear', measured: medidas, unit: /^(x|y|z|scale_)/.test(name)
    ? 'mm' : null }));

/** El gris que vale densidad 1. El de densidad 0 es 0. */
const GRIS_MAXIMO = 2600;

/** El campo de densidad del CBCT: una gaussiana por vóxel de tejido duro. */
export function campoCbct(a: Arcada, paso: number, marco: string, perfil: string): CapaSintetica {
  const { x, y, z, gris, fdi } = tejidoDuro(a, paso);
  const n = x.length;
  const lleno = (v: number): Float32Array => new Float32Array(n).fill(v);
  const columnas = {
    x, y, z, density: Float32Array.from(gris, (g) => Math.min(1, g / GRIS_MAXIMO)),
    scale_0: lleno(paso / 2), scale_1: lleno(paso / 2), scale_2: lleno(paso / 2),
    rot_0: lleno(1), rot_1: lleno(0), rot_2: lleno(0), rot_3: lleno(0),
  };
  return {
    ply: escribePly(columnas, ['caso sintetico: no es de ningun paciente']),
    etiquetas: Int16Array.from(fdi),
    descriptor: { role: 'campo de densidad sintético', measured: true, profile: perfil, frame: marco,
      units: 'mm', n_primitives: n, note: 'inventado: ninguna medida es de nadie',
      density: { reading: 'sample', grey_range: [0, GRIS_MAXIMO] },
      columns: columnasDe(Object.keys(columnas), true) },
  };
}

/**
 * El compuesto CBCT + escáner: las mismas del campo (0) y, detrás, las coronas y la encía del escáner (1).
 *
 * `malla`: las del escáner como las escribe el emisor de verdad, una en cada vértice de esa malla, en su
 * orden, redondas y sin numerar. Sin ella son las de una superficie cualquiera, ya numeradas.
 */
export function compuesto(
  a: Arcada, paso: number, porCorona: number, marco: string, perfil: string, malla?: number,
): CapaSintetica {
  const ct = tejidoDuro(a, paso);
  const piel = malla ? mallaEscaner(a, malla).puntos : superficie(a, porCorona);
  const nCt = ct.x.length, n = nCt + piel.length;
  const col = (): Float32Array => new Float32Array(n);
  const c: Record<string, Float32Array> = {};
  for (const k of ['x', 'y', 'z', 'density', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1',
    'rot_2', 'rot_3', 'source_modality']) c[k] = col();
  const etiquetas = new Int16Array(n);
  for (let i = 0; i < nCt; i++) {
    c['x']![i] = ct.x[i]!; c['y']![i] = ct.y[i]!; c['z']![i] = ct.z[i]!;
    c['density']![i] = Math.min(1, ct.gris[i]! / GRIS_MAXIMO);
    for (const k of ['scale_0', 'scale_1', 'scale_2']) c[k]![i] = paso / 2;
    c['rot_0']![i] = 1;
    etiquetas[i] = ct.fdi[i]!;
  }
  piel.forEach((s, j) => {
    const i = nCt + j;
    [c['x']![i], c['y']![i], c['z']![i]] = s.p;
    c['scale_0']![i] = c['scale_1']![i] = malla ? 0.08 : 0.3; c['scale_2']![i] = 0.08;
    const q = malla ? new Quaternion() : giroHacia(s.n);
    c['rot_0']![i] = q.w; c['rot_1']![i] = q.x; c['rot_2']![i] = q.y; c['rot_3']![i] = q.z;
    c['source_modality']![i] = 1;
    etiquetas[i] = malla ? 0 : s.fdi;
  });
  return {
    ply: escribePly(c, ['caso sintetico: no es de ningun paciente']),
    etiquetas,
    descriptor: { role: 'compuesto CBCT + escáner sintético', measured: true, profile: perfil,
      frame: marco, units: 'mm', n_primitives: n, note: 'inventado: ninguna medida es de nadie',
      columns: columnasDe(Object.keys(c), true) },
  };
}

/**
 * La apariencia: coronas y encía con color, ya en el marco del escáner.
 *
 * ⚠️ Escala en logaritmo y opacidad en logit: es la convención INRIA que lee el rasterizador,
 * y no la del campo de densidad. El relieve va en el armónico de grado 1, como lo escribe el
 * emisor de verdad.
 *
 * Lo que mira de frente enseña su color, y para eso el grado 0 va por debajo: lo que le falta lo dice
 * `color_gain`. `comoAntes`: el color entero en el grado 0, sin esa clave, y de frente sale más claro.
 */
export function apariencia(
  a: Arcada, porCorona: number, aCanonico: Matrix4, marco: string, perfil: string, comoAntes = false,
): CapaSintetica {
  const ganancia = 1 / (1 - RELIEVE), sube = comoAntes ? ganancia : 1;
  const piel = superficie(a, porCorona);
  const n = piel.length;
  const c: Record<string, Float32Array> = {};
  for (const k of ['x', 'y', 'z', 'f_dc_0', 'f_dc_1', 'f_dc_2',
    ...Array.from({ length: 9 }, (_, i) => `f_rest_${i}`), 'opacity', 'scale_0', 'scale_1',
    'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3']) c[k] = new Float32Array(n);
  const giro = new Quaternion().setFromRotationMatrix(aCanonico);
  const p = new Vector3(), normal = new Vector3();
  piel.forEach((s, i) => {
    p.fromArray(s.p).applyMatrix4(aCanonico);
    normal.fromArray(s.n).applyQuaternion(giro);
    c['x']![i] = p.x; c['y']![i] = p.y; c['z']![i] = p.z;
    const color = s.fdi === 0 ? ENCIA : ESMALTE;
    for (let ch = 0; ch < 3; ch++) {
      c[`f_dc_${ch}`]![i] = (color[ch]! * (1 - RELIEVE) * sube - 0.5) / C0;
      const k = -RELIEVE * color[ch]! * sube;
      c[`f_rest_${ch * 3}`]![i] = (-k * normal.y) / C1;
      c[`f_rest_${ch * 3 + 1}`]![i] = (k * normal.z) / C1;
      c[`f_rest_${ch * 3 + 2}`]![i] = (-k * normal.x) / C1;
    }
    c['opacity']![i] = Math.log(0.95 / 0.05);
    const ancho = s.fdi === 0 ? 0.42 : 0.34;
    c['scale_0']![i] = c['scale_1']![i] = Math.log(ancho); c['scale_2']![i] = Math.log(0.08);
    const q = giroHacia([normal.x, normal.y, normal.z]);
    c['rot_0']![i] = q.w; c['rot_1']![i] = q.x; c['rot_2']![i] = q.y; c['rot_3']![i] = q.z;
  });
  return {
    ply: plyDesdeCampo({ n, columnas: c, comentarios: {} }),
    etiquetas: Int16Array.from(piel, (s) => s.fdi),
    descriptor: { role: 'apariencia sintética', measured: false, profile: perfil, frame: marco,
      units: 'mm', n_primitives: n, note: 'inventada: el color no es de nadie',
      ...(comoAntes ? {} : { color_gain: ganancia }),
      columns: Object.keys(c).map((name) => ({ name, measured: false,
        unit: name === 'opacity' ? 'logit' : name.startsWith('scale_') ? 'log(mm)' : 'mm' })) },
  };
}

function superficie(a: Arcada, porCorona: number): PuntoSuperficie[] {
  return [...superficieCoronas(a, porCorona), ...superficieEncia(a, 0.7)];
}

function giroHacia([x, y, z]: readonly [number, number, number]): Quaternion {
  return new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(x, y, z).normalize());
}

/** Los vóxeles de hueso y diente de una rejilla de `paso` mm. */
function tejidoDuro(a: Arcada, paso: number) {
  const x: number[] = [], y: number[] = [], z: number[] = [], gris: number[] = [], fdi: number[] = [];
  const alturas = Array.from({ length: Math.floor(28 / paso) }, (_, i) => i * paso);
  for (let cx = -36; cx <= 36; cx += paso) {
    for (let cy = -34; cy <= 30; cy += paso) {
      const columna = a.grisesDeColumna(cx, cy, alturas);
      alturas.forEach((cz, k) => {
        if (columna[k]! < 450) return;
        x.push(cx); y.push(cy); z.push(cz); gris.push(columna[k]!); fdi.push(a.piezaEn(cx, cy, cz));
      });
    }
  }
  return { x, y, z, gris, fdi };
}

/** Escribir los `.glb` de un caso sintético: la malla del escaneo, y la apariencia en `KHR_gaussian_splatting`. */

import { Matrix4, Quaternion, Vector3 } from 'three';

import { leePly } from '../../src/uos/Ply';
import { mallaEscaner, type Arcada } from './arcada';

export interface MallaSintetica {
  readonly glb: Uint8Array;
  readonly posiciones: Float32Array;
  /** Un código FDI por vértice, 0 en la encía. */
  readonly etiquetas: Int16Array;
}

/** La malla de la arcada, ya en el marco del escáner. */
export function escanea(a: Arcada, detalle: number, aCanonico: Matrix4): MallaSintetica {
  const { puntos, indices } = mallaEscaner(a, detalle);
  const giro = new Quaternion().setFromRotationMatrix(aCanonico);
  const posiciones = Float32Array.from(puntos.flatMap(({ p }) => new Vector3(...p).applyMatrix4(aCanonico).toArray()));
  const normales = Float32Array.from(puntos.flatMap(({ n }) => new Vector3(...n).applyQuaternion(giro).toArray()));
  return { glb: escribeGlb({ POSITION: [posiciones, 3], NORMAL: [normales, 3] }, Uint32Array.from(indices)),
    posiciones, etiquetas: Int16Array.from(puntos, (p) => p.fdi) };
}

/** Las gaussianas de un `.ply` de apariencia, en el GLB en el que las escribe hoy el emisor. `sombra`: la de todas. */
export function splatsEnGlb(ply: Uint8Array, sombra?: number): { glb: Uint8Array; posiciones: Float32Array } {
  const { n, columnas: c } = leePly(ply);
  const junta = (nombres: readonly string[], f = (v: number): number => v): [Float32Array, number] =>
    [Float32Array.from({ length: n * nombres.length }, (_, i) =>
      f(c[nombres[i % nombres.length]!]![Math.floor(i / nombres.length)]!)), nombres.length];
  const posiciones = junta(['x', 'y', 'z']);
  const gs = (nombre: string): string => `KHR_gaussian_splatting:${nombre}`;
  return { posiciones: posiciones[0], glb: escribeGlb({
    POSITION: posiciones,
    [gs('ROTATION')]: junta(['rot_1', 'rot_2', 'rot_3', 'rot_0']),
    [gs('SCALE')]: junta(['scale_0', 'scale_1', 'scale_2'], Math.exp),
    [gs('OPACITY')]: junta(['opacity'], (v) => 1 / (1 + Math.exp(-v))),
    [gs('SH_DEGREE_0_COEF_0')]: junta(['f_dc_0', 'f_dc_1', 'f_dc_2']),
    ...Object.fromEntries([0, 1, 2].map((k) =>
      [gs(`SH_DEGREE_1_COEF_${k}`), junta([0, 3, 6].map((canal) => `f_rest_${canal + k}`))])),
    ...(sombra === undefined ? {} : { _AO: [new Float32Array(n).fill(sombra), 1] as const }),
  }) };
}

/** Una sola primitiva: triángulos si trae índices, y si no, gaussianas. */
function escribeGlb(atributos: Readonly<Record<string, readonly [Float32Array, number]>>, indices?: Uint32Array): Uint8Array {
  const nombres = Object.keys(atributos);
  const trozos = [...Object.values(atributos).map(([datos]) => datos), ...(indices ? [indices] : [])];
  let byteLength = 0;
  const bufferViews = trozos.map((t) => {
    const vista = { buffer: 0, byteOffset: byteLength, byteLength: t.byteLength };
    byteLength += t.byteLength;
    return vista;
  });
  const [posiciones] = atributos['POSITION']!;
  const extremo = (f: 'min' | 'max'): number[] => [0, 1, 2].map((k) =>
    posiciones.reduce((a, b, i) => (i % 3 === k ? Math[f](a, b) : a), f === 'min' ? Infinity : -Infinity));
  const json = new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0', generator: 'uos-viewer/tests/sintetico' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: Object.fromEntries(nombres.map((k, i) => [k, i])),
      ...(indices ? { indices: nombres.length } : { mode: 0,
        extensions: { KHR_gaussian_splatting: { kernel: 'ellipse', colorSpace: 'srgb_rec709_display' } } }) }] }],
    ...(indices ? {} : { extensionsUsed: ['KHR_gaussian_splatting'] }),
    accessors: [...Object.values(atributos).map(([datos, por], i) => ({ bufferView: i, componentType: 5126,
      count: datos.length / por, type: por === 1 ? 'SCALAR' : `VEC${por}`,
      ...(nombres[i] === 'POSITION' ? { min: extremo('min'), max: extremo('max') } : {}) })),
    ...(indices ? [{ bufferView: nombres.length, componentType: 5125, count: indices.length, type: 'SCALAR' }] : [])],
    bufferViews, buffers: [{ byteLength }],
  }));
  // Los dos trozos miden un múltiplo de 4: el JSON se rellena con espacios, que es lo que pide el formato.
  const largoJson = Math.ceil(json.length / 4) * 4;
  const fuera = new Uint8Array(12 + 8 + largoJson + 8 + byteLength).fill(0x20, 20, 20 + largoJson);
  const v = new DataView(fuera.buffer);
  [0x46546c67, 2, fuera.length, largoJson, 0x4e4f534a].forEach((n, i) => v.setUint32(i * 4, n, true));
  fuera.set(json, 20);
  v.setUint32(20 + largoJson, byteLength, true);
  v.setUint32(24 + largoJson, 0x004e4942, true);
  trozos.forEach((t, i) => fuera.set(new Uint8Array(t.buffer, t.byteOffset, t.byteLength),
    28 + largoJson + bufferViews[i]!.byteOffset));
  return fuera;
}

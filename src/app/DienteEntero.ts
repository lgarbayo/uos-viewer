/**
 * La pieza elegida, entera: debajo de su corona, lo que el CBCT ve de ese mismo diente.
 *
 * Es el mismo código FDI el que encuentra las dos partes, cada una en su modalidad. La corona la dibuja el
 * escáner, como siempre y encima; aquí van las gaussianas del campo que llevan ese código, del cuello hacia la
 * raíz. Ver `bajoElCuello`.
 *
 * ⚠️ **No se rellena ni se inventa nada.** Son las gaussianas medidas, cada una en su sitio: también las que el
 * modelo numeró mal. Lo que pone el visor es cómo se ven: más densas que en la capa de raíces, para que se lea
 * una pieza y no una sombra, y con relieve, que sale de hacia dónde cae la densidad. El marfil es falso color,
 * como el de esa capa.
 */

import {
  BufferAttribute, BufferGeometry, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial,
  Vector3, ZeroFactor, type Camera, type Matrix4, type Scene,
} from 'three';

import { ADELANTO_MM } from './Superficie';

/** Las gaussianas de una pieza en la capa que la numera, en el marco de esa capa. */
export interface GaussianasDePieza {
  readonly pos: Float32Array;
  readonly sigma: Float32Array;
  /** El lado con el que las dibuja su capa, en mm: el doble de lo que separa unas de otras. */
  readonly lado: number;
  /** De su marco al de la escena. */
  readonly matriz: Matrix4;
}

/** Cuántas veces se suaviza la densidad antes de mirar hacia dónde cae. Quita el escalón de los vóxeles. */
const PASADAS = 6;
/** Celdas de sobra alrededor, para que la densidad suavizada no se salga. */
const MARGEN = PASADAS + 1;
/** Cuántas celdas se miran como mucho. Un diente son unas cien mil. */
const CELDAS = 4_000_000;

/**
 * De cuánto son las celdas con las que se mira una pieza de esas medidas, en mm, y cuántas hay en cada eje.
 * Son del paso de las gaussianas, o mayores si no caben: con una mota que lleve su número en la otra punta de
 * la boca, la rejilla no cabría en la memoria.
 */
export function rejillaDe(medidas: readonly number[], paso: number): { celda: number; lados: number[] } {
  for (let celda = paso || 1; ; celda *= 1.25) {
    const lados = medidas.map((m) => Math.round(m / celda) + 1 + MARGEN * 2);
    if (!(lados.reduce((a, b) => a * b) > CELDAS)) return { celda, lados };
  }
}

/**
 * Hacia dónde mira la superficie en cada gaussiana: hacia donde se acaba la densidad de la pieza. Tres
 * números por gaussiana, en el marco de `pos`. `paso`: lo que separa unas de otras, en mm.
 */
export function normalesDe(pos: Float32Array, sigma: Float32Array, paso: number): Float32Array {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  pos.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3]!, v); max[i % 3] = Math.max(max[i % 3]!, v); });
  const { celda, lados: [nx, ny, nz] } = rejillaDe(min.map((v, e) => max[e]! - v), paso);
  const saltos = [1, nx!, nx! * ny!] as const, [x, y, z] = saltos;
  const donde = Uint32Array.from(sigma, (_, i) => saltos.reduce((k, s, e) =>
    k + (Math.round((pos[i * 3 + e]! - min[e]!) / celda) + MARGEN) * s, 0));
  // A partir de la mediana ya es pieza entera: se busca su forma, y el esmalte no puede pesar más que la dentina.
  const tope = mediana(sigma) || 1;
  let densidad = new Float32Array(z * nz!), suave = new Float32Array(densidad.length);
  donde.forEach((k, i) => { densidad[k] = Math.max(densidad[k]!, Math.min(sigma[i]! / tope, 1)); });
  for (let pasada = 0; pasada < PASADAS; pasada++) {
    for (const s of saltos) {
      for (let k = s; k < suave.length - s; k++) suave[k] = (densidad[k - s]! + 2 * densidad[k]! + densidad[k + s]!) / 4;
      [densidad, suave] = [suave, densidad];
    }
  }
  const normales = new Float32Array(pos.length), n = new Vector3();
  donde.forEach((k, i) => n.set(densidad[k - x]! - densidad[k + x]!, densidad[k - y]! - densidad[k + y]!,
    densidad[k - z]! - densidad[k + z]!).normalize().toArray(normales, i * 3));
  return normales;
}

function mediana(v: Float32Array): number {
  return v.slice().sort()[v.length >> 1]!;
}

/** En cuántas direcciones alrededor del diente se mira hasta dónde llega su corona. */
const SECTORES = 48;
/** Cuánto sigue la raíz por dentro de la corona, en mm, para que no se vea un hueco entre las dos. */
export const SOLAPE_MM = 0.8;
/** Hasta qué parte del camino a la punta puede bajar el cuello, para que la raíz no desaparezca nunca. */
const TOPE_DEL_CUELLO = 0.5;
/** Una altura por encima de cualquier diente, en mm. Donde no hay corona el cuello va ahí, y no se quita nada. */
const SIN_CUELLO = -1e6;

/**
 * Cuánto queda cada gaussiana del CBCT por debajo del cuello del diente, en mm. Las que salen negativas están en
 * la corona, y ahí manda el escáner, que la mide mejor: dibujadas, asomarían por sus lados y a través de ella.
 *
 * El eje va del centro de la corona al de la mitad del CBCT más alejada de él, y el cuello es, en cada dirección
 * alrededor de ese eje, hasta dónde llega la corona hacia la raíz. `pos` y `corona`, en el mismo marco.
 */
export function bajoElCuello(pos: Float32Array, corona: Float32Array): Float32Array {
  const n = pos.length / 3, p = new Vector3();
  if (!corona.length) return new Float32Array(n).fill(-SIN_CUELLO);
  const centro = centroDe(corona);
  const lejos = Float32Array.from({ length: n }, (_, i) => p.fromArray(pos, i * 3).distanceTo(centro));
  const mitad = mediana(lejos);
  const eje = centroDe(pos.filter((_, k) => lejos[Math.floor(k / 3)]! >= mitad)).sub(centro).normalize();
  const u = new Vector3(...(Math.abs(eje.x) < 0.9 ? [1, 0, 0] : [0, 1, 0]) as [number, number, number]).cross(eje).normalize();
  const v = eje.clone().cross(u);
  /** En qué dirección está, en sectores, y cuánto hacia la raíz, en mm desde el centro de la corona. */
  const donde = (de: Float32Array, i: number): [giro: number, hondo: number] => {
    p.fromArray(de, i * 3).sub(centro);
    return [(Math.atan2(p.dot(v), p.dot(u)) / (2 * Math.PI) + 1) * SECTORES, p.dot(eje)];
  };
  const sector = (s: number): number => (s + SECTORES * 2) % SECTORES;

  const porSector = Array.from({ length: SECTORES }, (): number[] => []);
  for (let i = 0; i < corona.length / 3; i++) {
    const [giro, hondo] = donde(corona, i);
    porSector[sector(Math.floor(giro))]!.push(hondo);
  }
  // El segundo que más baja, para que uno suelto no cuente.
  const llega = porSector.map((h) => {
    const [primero, segundo] = h.sort((a, b) => b - a);
    return segundo ?? primero ?? SIN_CUELLO;
  });
  // Un sector sin corona sigue al que menos baje de sus dos vecinos, salvo que falte más de un cuarto de vuelta:
  // ahí el escáner no trae nada que enseñar.
  const cuello = llega.map((_, s) => {
    const [a, b] = [-1, 1].map((paso) => {
      let k = 0;
      while (llega[sector(s + k * paso)] === SIN_CUELLO) k++;
      return k;
    }) as [number, number];
    return a + b > SECTORES / 4 ? SIN_CUELLO : Math.min(llega[sector(s - a)]!, llega[sector(s + b)]!);
  });

  const sitios = Array.from({ length: n }, (_, i) => donde(pos, i));
  const punta = sitios.reduce((m, [, hondo]) => Math.max(m, hondo), 0);
  return Float32Array.from(sitios, ([giro, hondo]) => {
    const s = Math.floor(giro - 0.5), parte = giro - 0.5 - s;
    const aqui = cuello[sector(s)]! * (1 - parte) + cuello[sector(s + 1)]! * parte;
    return hondo - Math.min(aqui, punta * TOPE_DEL_CUELLO);
  });
}

/** La mediana en cada eje: una mota lejos no la mueve. */
function centroDe(pos: Float32Array): Vector3 {
  return new Vector3(...[0, 1, 2].map((eje) => mediana(pos.filter((_, k) => k % 3 === eje))) as [number, number, number]);
}

/** Marfil, igual en los dos temas: una pieza no se ve como una radiografía. */
const TONO = [0.95, 0.88, 0.72] as const;
/** Cuánto tapa una gaussiana con la densidad mediana de la pieza. Con dos filas ya no se ve lo de detrás. */
const ALFA = 0.6;
/** Cuánto más grandes se dibujan que en su capa. De cerca y opacas, a su tamaño se les vería la rejilla. */
const AMPLIA = 1.5;
/** Cuánto oscurece el relieve lo que no mira a la cámara. */
const RELIEVE = 0.5;

const VERTEX = /* glsl */ `
  attribute float sigma;
  attribute float hondo;
  varying float vAlfa;
  varying float vLuz;
  uniform float lado;
  uniform float porDensidad;
  uniform float escala;
  uniform float perspectiva;
  void main() {
    vec4 vista = modelViewMatrix * vec4(position, 1.0);
    vec3 ojo = perspectiva > 0.5 ? normalize(-vista.xyz) : vec3(0.0, 0.0, 1.0);
    float deFrente = dot(normalMatrix * normal, ojo);
    vLuz = ${(1 - RELIEVE).toFixed(2)} + ${RELIEVE.toFixed(2)} * max(deFrente, 0.0);
    vAlfa = clamp(sigma * porDensidad, 0.0, 0.95);
    gl_Position = projectionMatrix * vista;
    #ifdef PROFUNDIDAD
      // En la silueta, un pelo de lado son milímetros de fondo: taparían el canto de la propia corona. Y lo que
      // entra por dentro de ella va siempre debajo.
      if (abs(deFrente) < 0.3 || hondo < 0.0) vAlfa = 0.0;
      // Hasta esa diferencia manda el escáner, como en la superficie con luz.
      vec4 lejos = projectionMatrix * vec4(vista.xy, vista.z - ${ADELANTO_MM.toFixed(1)}, 1.0);
      gl_Position.z = lejos.z / lejos.w * gl_Position.w;
    #endif
    gl_PointSize = clamp(escala * lado / mix(1.0, -vista.z, perspectiva), 1.0, 64.0);
  }
`;

const FRAGMENT = /* glsl */ `
  precision mediump float;
  varying float vAlfa;
  varying float vLuz;
  uniform vec3 tono;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r2 = dot(d, d) * 4.0;
    if (r2 > 1.0) discard;
    #ifdef PROFUNDIDAD
      // Lo que casi no se ve no tapa.
      if (r2 > 0.25 || vAlfa < ${(ALFA / 2).toFixed(2)}) discard;
      gl_FragColor = vec4(0.0);
    #else
      // El perfil de la gaussiana, bajado para que en el borde del punto sea cero y no se le vea.
      float alfa = vAlfa * (exp(-2.5 * r2) - ${Math.exp(-2.5).toFixed(4)}) / ${(1 - Math.exp(-2.5)).toFixed(4)};
      gl_FragColor = vec4(tono * vLuz * alfa, alfa);
    #endif
  }
`;

export class DienteEntero {
  private puntos: Points<BufferGeometry, ShaderMaterial[]> | null = null;
  private readonly color = this.material(false);
  /** Sólo dice dónde está la raíz, para que no se vean encima de ella las coronas que tiene detrás. */
  private readonly profundidad = this.material(true);
  /** Hacia dónde miraba la cámara la última vez que se ordenaron. */
  private readonly ordenadasPara = new Vector3();

  constructor(private readonly scene: Scene) {}

  private material(profundidad: boolean): ShaderMaterial {
    return new ShaderMaterial({
      uniforms: { tono: { value: TONO }, lado: { value: 1 }, porDensidad: { value: 1 },
        escala: { value: 1000 }, perspectiva: { value: 1 } },
      defines: profundidad ? { PROFUNDIDAD: '' } : {},
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      colorWrite: !profundidad,
      depthWrite: profundidad,
      // Como un velo de `Splats`, y el alfa del lienzo también se conserva.
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
    });
  }

  /** Enseña esa pieza. `null`: ninguna. `corona`: la que dibuja el escáner, en el marco de la escena. */
  pon(pieza: GaussianasDePieza | null, corona: Float32Array = new Float32Array()): void {
    this.limpia();
    if (!pieza) return;
    const { pos, sigma, lado, matriz } = pieza, g = new BufferGeometry();
    const enEscena = new BufferAttribute(pos.slice(), 3).applyMatrix4(matriz).array as Float32Array;
    const hondo = bajoElCuello(enEscena, corona);
    const dibujadas = [...hondo.keys()].filter((i) => hondo[i]! >= -SOLAPE_MM), n = dibujadas.length;
    if (!n) return;
    const columna = (nombre: string, de: Float32Array, k: number): unknown => g.setAttribute(nombre, new BufferAttribute(
      Float32Array.from({ length: n * k }, (_, j) => de[dibujadas[Math.floor(j / k)]! * k + j % k]!), k));
    columna('position', pos, 3);
    // Con la pieza entera: si no, el corte del cuello parecería su superficie.
    columna('normal', normalesDe(pos, sigma, lado / 2), 3);
    columna('sigma', sigma, 1);
    columna('hondo', hondo, 1);
    g.setIndex(new BufferAttribute(new Uint32Array(n), 1));
    // Las mismas dos veces: primero su color, y luego dónde están.
    for (const i of [0, 1]) g.addGroup(0, n, i);
    for (const m of [this.color, this.profundidad]) {
      m.uniforms['lado']!.value = lado * AMPLIA;
      m.uniforms['porDensidad']!.value = ALFA / (mediana(sigma) || 1);
    }
    this.puntos = new Points(g, [this.color, this.profundidad]);
    this.puntos.matrixAutoUpdate = false;
    this.puntos.matrix.copy(matriz);
    this.puntos.frustumCulled = false;
    // Encima de las capas del CBCT y debajo de las coronas, que son las que mandan donde se juntan.
    this.puntos.renderOrder = -0.5;
    this.ordenadasPara.set(0, 0, 0);
    this.scene.add(this.puntos);
  }

  /** Lo que depende de la cámara, en cada fotograma: el tamaño de los puntos y su orden. Ver `escalaDe`. */
  sincroniza(camara: Camera, escala: number, perspectiva: number): void {
    if (!this.puntos) return;
    for (const { uniforms } of this.puntos.material) {
      uniforms['escala']!.value = escala;
      uniforms['perspectiva']!.value = perspectiva;
    }
    const mira = camara.getWorldDirection(new Vector3()).transformDirection(this.puntos.matrix.clone().invert());
    if (mira.distanceToSquared(this.ordenadasPara) < 1e-6) return;
    this.ordenadasPara.copy(mira);
    ordena(this.puntos.geometry, mira);
  }

  limpia(): void {
    this.puntos?.removeFromParent();
    this.puntos?.geometry.dispose();
    this.puntos = null;
  }

  dispose(): void {
    this.limpia();
    this.color.dispose();
    this.profundidad.dispose();
  }
}

/** En cuántos tramos de profundidad se reparten al ordenarlas: salen de centésimas de milímetro. */
const TRAMOS = 4096;

/**
 * Pone las gaussianas de la más lejana a la más cercana, que es como se mezclan unas encima de otras. Se
 * cuentan por tramos en vez de compararlas: esto se hace en cada fotograma mientras se gira.
 */
function ordena(g: BufferGeometry, mira: Vector3): void {
  const pos = g.getAttribute('position').array, indice = g.getIndex()!, n = indice.count;
  const lejos = Float32Array.from({ length: n }, (_, i) =>
    pos[i * 3]! * mira.x + pos[i * 3 + 1]! * mira.y + pos[i * 3 + 2]! * mira.z);
  let min = Infinity, max = -Infinity;
  for (const d of lejos) { min = Math.min(min, d); max = Math.max(max, d); }
  const tramo = (i: number): number => Math.floor((max - lejos[i]!) / (max - min || 1) * (TRAMOS - 1));
  const hasta = new Uint32Array(TRAMOS + 1);
  for (let i = 0; i < n; i++) hasta[tramo(i) + 1]!++;
  for (let t = 1; t <= TRAMOS; t++) hasta[t]! += hasta[t - 1]!;
  for (let i = 0; i < n; i++) indice.array[hasta[tramo(i)]!++] = i;
  indice.needsUpdate = true;
}

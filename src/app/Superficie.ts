/**
 * La superficie del escaneo con luz y brillo: lo que se ve mientras está puesto el botón.
 *
 * Es la malla que ya viaja en `scene/scene.glb`, con el color de las gaussianas en cada vértice: el
 * mismo cálculo con el que se regenera el STL (ver `ColorMalla`). Lo que pone el visor es la luz, y
 * está en `Luz`.
 *
 * ⚠️ **No sustituye a las gaussianas.** Un caso se abre siempre con ellas; esto se pide aparte. Y lo
 * del CBCT, que el escáner no ve, son gaussianas también aquí. Conviven así:
 * - **las raíces, por profundidad**: la superficie tapa las que tiene detrás, y las que quedan delante,
 *   mirando desde arriba, se ven delante;
 * - **el hueso, siempre detrás** (`alFondo` en `Splats`). Es un velo sin borde, y el CBCT trae también
 *   la arcada de enfrente: por delante lavaría el esmalte y cambiaría su color.
 */

import {
  BufferAttribute, BufferGeometry, CustomBlending, DataTexture, DataUtils, DoubleSide, HalfFloatType,
  LinearFilter, Mesh, OneFactor, ShaderMaterial, ZeroFactor, type Scene,
} from 'three';

import type { Respuesta } from '../uos/ColorMalla';
import { leeEtiquetas } from '../uos/Etiquetas';
import { leeGlb } from '../uos/Glb';
import type { Asset } from '../uos/Manifest';
import type { UosLoader } from '../uos/UosLoader';
import { leeNormalesGlb, MARFIL } from './Escaner';
import { LADO_TABLA, tablaDeLuz } from './Luz';
import { enWorker, gaussianasDeColor, juntaPrimitivas } from './Regenera';

/**
 * Cuánto se adelanta hacia la cámara la profundidad de la superficie, en mm. No mueve lo que se ve.
 *
 * Las raíces del CBCT son el diente entero, corona incluida, y esa corona cae unas décimas por delante
 * o por detrás de la del escáner según lo bien que case la registración. Hasta esta diferencia se toman
 * por la misma superficie medida dos veces, y manda el escáner, que mide mejor. Es el error que el
 * emisor admite entre las dos modalidades; si hay más, la del CBCT asoma, y debe verse.
 */
export const ADELANTO_MM = 1.5;

const VERTEX = /* glsl */ `
  attribute vec4 tono;
  attribute vec4 pelicula;
  attribute float fdi;
  uniform float resaltada;
  varying vec3 vVista;
  varying vec3 vNormalVista;
  varying vec4 vPelicula;
  varying vec4 vTono;
  varying float vDiente;
  varying float vGris;
  void main() {
    vTono = tono;
    vDiente = step(0.5, fdi);
    vGris = resaltada >= 0.0 && abs(fdi - resaltada) > 0.5 ? 1.0 : 0.0;
    vNormalVista = normalMatrix * normal;
    vPelicula = vec4(normalMatrix * pelicula.xyz, pelicula.w);
    vec4 vista = modelViewMatrix * vec4(position, 1.0);
    vVista = vista.xyz;
    gl_Position = projectionMatrix * vista;
    vec4 cerca = projectionMatrix * vec4(vista.xy, min(vista.z + ${ADELANTO_MM.toFixed(1)}, -0.1), 1.0);
    gl_Position.z = cerca.z / cerca.w * gl_Position.w;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D tabla;
  uniform float conEncia;
  uniform float brilloGris;
  varying vec3 vVista;
  varying vec3 vNormalVista;
  varying vec4 vPelicula;
  varying vec4 vTono;
  varying float vDiente;
  varying float vGris;

  vec3 aLineal(vec3 c) {
    return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, vec3(lessThanEqual(c, vec3(0.04045))));
  }
  vec3 aPantalla(vec3 c) {
    return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
  }

  /** Lo que dice la tabla para una cara con esa normal. Ver tablaDeLuz. */
  vec3 luzHacia(mat3 ejes, vec3 normal) {
    vec3 n = normalize(normal) * ejes;
    vec2 uv = n.xy * inversesqrt(max(2.0 * (1.0 + n.z), 1e-4));
    return texture2D(tabla, 0.5 + uv * ${((LADO_TABLA - 1) / LADO_TABLA / 2).toFixed(6)}).rgb;
  }

  void main() {
    // La etiqueta va por vértice: interpolada y cortada a la mitad, el margen pasa por dentro de los
    // triángulos en vez de ir a saltos por sus aristas.
    float corte = (vDiente - 0.5) / max(fwidth(vDiente), 1e-4) + 0.5;
    float cubre = conEncia > 0.5 ? 1.0 : clamp(corte, 0.0, 1.0);
    if (cubre <= 0.0) discard;

    // Los ejes de la luz siguen al rayo de cada píxel, no a la cámara: así un diente mirado de frente
    // lo está también en la esquina de la pantalla.
    vec3 ojo = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-vVista);
    vec3 derecha = normalize(vec3(ojo.z, 0.0, -ojo.x));
    mat3 ejes = mat3(derecha, cross(ojo, derecha), ojo);
    // Por dentro la malla no es una superficie medida: es el hueco que deja. Oscuro y sin brillo. Se
    // mira la normal y no qué cara del triángulo es: en la silueta se cuelan píxeles de las de atrás.
    float deFrente = dot(normalize(vNormalVista), ojo);
    float dentro = clamp(-3.0 * deFrente, 0.0, 1.0);
    float difusa = luzHacia(ejes, deFrente < 0.0 ? -vNormalVista : vNormalVista).r * mix(1.0, 0.45, dentro);
    vec3 luz = luzHacia(ejes, vPelicula.xyz);

    vec3 color = vTono.rgb;
    // Lo no elegido, en el mismo gris en que lo pasan ellas. Ver Gris.ts.
    color = mix(color, vec3(dot(color, vec3(0.2126, 0.7152, 0.0722)) * brilloGris), vGris);
    // El brillo del esmalte entra poco a poco desde el margen: justo en él la cara gira de golpe y saltan chispas.
    float brillo = mix(luz.b, luz.g, smoothstep(0.5, 1.0, vPelicula.w))
      * vTono.a * vTono.a * mix(1.0, 0.35, vGris) * (1.0 - dentro);
    vec3 albedo = aLineal(color);
    // En un hueco la luz rebota de pared en pared: se oscurece menos cuanto más claro es, y tira a su color.
    vec3 hueco = vTono.a * ((vTono.a * (2.0404 * albedo - 0.3324) + (0.6417 - 4.7951 * albedo)) * vTono.a
      + 2.7552 * albedo + 0.6903);
    gl_FragColor = vec4(aPantalla(min(albedo * difusa * max(vec3(vTono.a), hueco) + brillo, 1.0)), cubre);
  }
`;

/** De dónde sale lo que se ve con la luz puesta. Es lo que dice la interfaz. */
export interface InfoSuperficie {
  /** El asset de la malla. */
  readonly id: string;
  readonly vertices: number;
  /** La apariencia de la que sale el color, o `null` si no hay ninguna que se lo dé y va en marfil. */
  readonly color: string | null;
  /** Vértices sin ninguna gaussiana de su pieza encima: llevan el color de los de al lado. */
  readonly heredados: number;
  /** Los que ni así lo tienen, porque en todo su trozo de pieza no hay ninguna: van en marfil. */
  readonly sinColor: number;
  /** Si cada vértice dice de qué pieza es. Sin eso no se puede ocultar la encía ni aislar. */
  readonly numerada: boolean;
  /** El `derived_seg` que la numera, si es uno: un contenedor antiguo lo declaraba en la propia malla. */
  readonly etiquetas: string | null;
  /** Por qué no la numera, si viaja y no se pudo unir. */
  readonly motivo: string | null;
}

/** El marfil de `Escaner`, en bytes: lo que lleva lo que no tiene color. */
const MARFIL_255 = MARFIL.map((c) => Math.round(c * 255)) as [number, number, number];

interface Datos {
  readonly posiciones: Float32Array;
  readonly normales: Float32Array | null;
  readonly indices: Uint32Array;
  /** Color sRGB y oclusión de cada vértice, cuatro bytes. */
  readonly tono: Uint8Array;
  readonly fdi: Float32Array;
  readonly info: InfoSuperficie;
}

/** La malla de `asset` con su color. `apariencia`: la que se dibuja, o `null` si el caso no tiene. */
export async function leeSuperficie(
  uos: UosLoader, asset: Asset, apariencia: string | null, calcula: typeof enWorker, señal?: AbortSignal,
): Promise<Datos> {
  const bytes = await uos.bytes(asset);
  const malla = leeGlb(bytes, true);
  const { posiciones } = malla;
  const { indices, fdiVertice } = juntaPrimitivas(malla);
  const n = fdiVertice.length;
  let etiquetas: string | null = null;
  let motivo: string | null = null;
  try {
    const e = await leeEtiquetas(uos, asset, n, posiciones);
    if (e) { fdiVertice.set(e.labels); etiquetas = e.asset.id; }
  } catch (e) {
    motivo = e instanceof Error ? e.message : String(e);
  }

  señal?.throwIfAborted();
  let r: Respuesta | null = null;
  if (apariencia !== null) {
    const fuente = await gaussianasDeColor(uos, asset, malla);
    // Las que se ven, no otras que pueda haber.
    if (fuente?.asset.id === apariencia) {
      const { gaussianas: g } = fuente;
      const suyas = await leeEtiquetas(uos, fuente.asset, g.sigma.length, g.centros);
      r = await calcula({ posiciones, indices, fdiVertice, conColor: [], ...g,
        paraVer: { neutro: MARFIL_255, fdi: suyas?.labels ?? fuente.fdi } }, () => {}, señal);
    }
  }
  const tono = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) tono[i * 4 + c] = r ? r.rgb[i * 3 + c]! : MARFIL_255[c]!;
    tono[i * 4 + 3] = r?.sombra?.[i] ?? 255;
  }

  const normales = leeNormalesGlb(bytes);
  return { posiciones, normales: normales?.length === posiciones.length ? normales : null, indices, tono,
    fdi: Float32Array.from(fdiVertice), info: { id: asset.id, vertices: n,
      color: r?.medidos ? apariencia : null, heredados: r?.rellenados ?? 0,
      sinColor: r ? n - r.medidos - r.rellenados : 0, numerada: fdiVertice.some((f) => f > 0), etiquetas, motivo } };
}

/** Cuántas veces se promedia cada vértice con los de al lado para el brillo. */
const PASADAS = 3;

/**
 * La película de saliva, que es lo que brilla: la normal de cada vértice y cuánto diente tiene alrededor,
 * de 0 a 1, promediadas con las de sus vecinos. Cuatro números por vértice.
 *
 * ⚠️ **Sólo para el brillo.** La luz y la forma usan las normales medidas. El escáner deja un ruido de
 * centésimas de milímetro que no se ve en el relieve, pero un reflejo lo agranda y sale roto en esquirlas.
 * La saliva hace lo mismo que esto: rellena lo fino y deja la superficie lisa.
 */
export function peliculaDe(normales: Float32Array, fdi: Float32Array, indices: Uint32Array): Float32Array {
  const n = fdi.length;
  let antes = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let eje = 0; eje < 3; eje++) antes[i * 4 + eje] = normales[i * 3 + eje]!;
    antes[i * 4 + 3] = fdi[i]! > 0 ? 1 : 0;
  }
  // Cada triángulo le suma a cada uno de sus vértices los tres.
  const veces = new Uint16Array(n);
  for (let k = 0; k < indices.length; k++) veces[indices[k]!]! += 3;
  for (let pasada = 0; pasada < PASADAS; pasada++) {
    const suma = new Float32Array(n * 4);
    for (let t = 0; t < indices.length; t += 3) {
      const a = indices[t]! * 4, b = indices[t + 1]! * 4, c = indices[t + 2]! * 4;
      for (let k = 0; k < 4; k++) {
        const s = antes[a + k]! + antes[b + k]! + antes[c + k]!;
        suma[a + k]! += s; suma[b + k]! += s; suma[c + k]! += s;
      }
    }
    for (let i = 0; i < n * 4; i++) suma[i]! /= veces[i >> 2] || 1;
    antes = suma;
  }
  return antes;
}

export class Superficie {
  private malla: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  private corte: AbortController | null = null;
  private lista: Promise<InfoSuperficie> | null = null;
  private datos: InfoSuperficie | null = null;
  private encia = true;
  private resaltada: number | null = null;
  private readonly tabla: DataTexture;
  private readonly material: ShaderMaterial;

  constructor(private readonly scene: Scene) {
    const medios = Uint16Array.from(tablaDeLuz(), DataUtils.toHalfFloat);
    this.tabla = new DataTexture(medios, LADO_TABLA, LADO_TABLA, undefined, HalfFloatType);
    this.tabla.minFilter = this.tabla.magFilter = LinearFilter;
    this.tabla.needsUpdate = true;
    this.material = new ShaderMaterial({
      uniforms: {
        tabla: { value: this.tabla },
        resaltada: { value: -1 },
        conEncia: { value: 1 },
        brilloGris: { value: 1 },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: DoubleSide,
      // El borde del margen se suaviza con las muestras del lienzo. ⚠️ El alfa del lienzo se conserva:
      // si se escribiera el del borde, se vería la página a través.
      alphaToCoverage: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: ZeroFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
    });
  }

  /** Lo que se sabe de la superficie ya preparada, o `null`. */
  get info(): InfoSuperficie | null {
    return this.datos;
  }

  /**
   * Empieza a calcular el color, sin esperar a que nadie pulse el botón: tarda un par de segundos y
   * va en un Worker, que termina al acabar. Queda oculta.
   */
  prepara(uos: UosLoader, asset: Asset, apariencia: string | null, alAcabar: (m: Mesh) => void): void {
    const corte = this.corte = new AbortController();
    this.lista = leeSuperficie(uos, asset, apariencia, enWorker, corte.signal).then((d) => {
      corte.signal.throwIfAborted();
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(d.posiciones, 3));
      g.setAttribute('tono', new BufferAttribute(d.tono, 4, true));
      g.setAttribute('fdi', new BufferAttribute(d.fdi, 1));
      g.setIndex(new BufferAttribute(d.indices, 1));
      if (d.normales) g.setAttribute('normal', new BufferAttribute(d.normales, 3));
      else g.computeVertexNormals();
      g.setAttribute('pelicula', new BufferAttribute(
        peliculaDe(g.getAttribute('normal').array as Float32Array, d.fdi, d.indices), 4));
      this.malla = new Mesh(g, this.material);
      this.malla.visible = false;
      this.datos = d.info;
      this.sincroniza();
      this.scene.add(this.malla);
      alAcabar(this.malla);
      return d.info;
    });
    // Quien la pida se entera del fallo por `espera`. Si nadie la pide, no es un error suelto.
    this.lista.catch(() => {});
  }

  /** Cuando se pueda enseñar. Falla si no se pudo preparar, o si se cerró el caso entre medias. */
  async espera(): Promise<InfoSuperficie> {
    if (!this.lista) throw new Error('este caso no trae la malla del escaneo');
    return this.lista;
  }

  /** La enseña o la esconde. Devuelve si se ve: sin preparar no hay nada que enseñar. */
  enseña(si: boolean): boolean {
    if (!this.malla) return false;
    this.malla.visible = si;
    return si;
  }

  enciendeEncia(si: boolean): void {
    this.encia = si;
    this.sincroniza();
  }

  resalta(fdi: number | null): void {
    this.resaltada = fdi;
    this.sincroniza();
  }

  ponBrilloGris(k: number): void {
    this.material.uniforms['brilloGris']!.value = k;
  }

  /** Sin numeración todo cuenta como encía: ocultarla o aislar una pieza no dejaría nada. */
  private sincroniza(): void {
    const numerada = this.datos?.numerada === true;
    this.material.uniforms['conEncia']!.value = this.encia || !numerada ? 1 : 0;
    this.material.uniforms['resaltada']!.value = numerada ? this.resaltada ?? -1 : -1;
  }

  limpia(): void {
    this.corte?.abort();
    this.corte = this.lista = this.datos = null;
    this.encia = true;
    this.resaltada = null;
    this.sincroniza();
    this.malla?.removeFromParent();
    this.malla?.geometry.dispose();
    this.malla = null;
  }

  dispose(): void {
    this.limpia();
    this.material.dispose();
    this.tabla.dispose();
  }
}

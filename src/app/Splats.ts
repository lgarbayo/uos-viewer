/**
 * El paso de SPLATS del §11.2: el campo gaussiano, encendido por capas.
 *
 * **Por qué esto no es un rasterizador de 3DGS, y por qué no hace falta que lo sea.** El
 * 3DGS de facto pinta apariencia: color con armónicos esféricos, opacidad aprendida, y
 * una mezcla alfa que **exige ordenar cada gaussiana por profundidad en cada fotograma**.
 * Lo que este contenedor trae es otra cosa y lo declara en su sidecar: `density` es sigma
 * —atenuación medida por el CBCT— y no hay color en ninguna parte.
 *
 * Un campo de densidad se compone **sumando**, que es lo que hace un rayo al atravesarlo
 * (Beer-Lambert). Y sumar es conmutativo: **no hay que ordenar nada**. Esa es la razón de
 * que este paso quepa en un fichero en vez de en una biblioteca — no es una simplificación
 * que se pague en calidad, es que la física del dato es más simple que la de una foto.
 *
 * ⚠️ **El color de cada capa es FALSO COLOR.** El campo no trae ninguno. El tono sirve
 * para distinguir capas encendidas a la vez y no significa tejido, ni densidad, ni nada
 * que se pueda medir encima. Va escrito en el panel al lado del interruptor.
 *
 * ⚠️ **Y la opacidad es sigma reescalada, no opacidad medida.** Se aplica una ganancia de
 * visualización porque una sigma normalizada cae casi entera bajo el suelo de 1/255 del
 * rasterizador: sin ella la capa se ve negra y parece vacía. La ganancia es de display y
 * no viaja al artefacto — el mismo criterio que el paquete del visor del otro repositorio.
 */

import {
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OneMinusSrcColorFactor,
  ZeroFactor,
  type Matrix4,
  Box3,
  Color,
  Vector2,
  BufferAttribute,
  BufferGeometry,
  NormalBlending,
  Points,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
  type OrthographicCamera,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';

import type { CampoPly } from '../uos/Ply';
import type { GaussianasDePieza } from './DienteEntero';
import { mideEspaciado, mideRejilla, reparte, type Reparto } from './Espaciado';
import { ADELANTO_MM } from './Superficie';

/**
 * Cuánto tapa un milímetro de tejido de densidad 1. Ver el aviso de arriba.
 *
 * ⚠️ Es BAJA, y tiene que serlo: con los splats cubriendo la nube, un rayo atraviesa del
 * orden de ochenta gaussianas y la mezcla aditiva las suma todas. La primera versión usaba
 * 14 porque los splats salían de UN píxel y no acumulaban nada — compensaba un error de
 * escala con otro, y el resultado era polvo brillante en vez de un volumen.
 */
export const GANANCIA_DISPLAY = 0.15;
/**
 * Tope de tamaño en píxeles. Un splat muy cerca no puede llenar la pantalla él solo.
 *
 * ⚠️ **El tamaño de un splat es la proyección de verdad, no una constante a ojo.** Había
 * un 260 puesto a mano, y con él una gaussiana de 0,3 mm vista a 100 mm salía en 0,78 px
 * —o sea recortada a UNO—: el campo entero se veía como polvo brillante en vez de como un
 * volumen, porque los splats no llegaban a solaparse y solaparse es justo lo que hace que
 * una nube de densidad se lea como materia. La escala correcta la pone `sincroniza`.
 */
const TAMANO_MAXIMO = 48.0;
/** Tope de primitivas por capa. Por encima, se muestrea. Ver `_muestrea`. */
export const TOPE_PRIMITIVAS = 600_000;
/** Cuántas gaussianas se miran para saber el paso de la rejilla de un campo. */
const MUESTRA_REJILLA = 60_000;
/**
 * El alfa que pone como poco una gaussiana de densidad 1: cinco escalones del lienzo. Al hueso, con un
 * tercio de esa densidad y dos tercios de tono, le queda uno. Ver `reparte`.
 */
const ALFA_MINIMA = 5 / 255;
/**
 * Cuanto se apaga lo que no es la pieza resaltada. El mismo criterio que tenia la malla:
 * **apagar el resto en vez de rodear la pieza con un borde**, porque el contorno de un
 * diente cae justo en el margen gingival — que es la frontera clinica que interesa mirar,
 * y ademas la que este proyecto tiene medido que no sabe determinar. Un borde dibujado
 * encima la tapa; bajar el brillo de lo demas la deja intacta.
 */
const APAGADO = 0.22;
/**
 * Alfa por debajo del cual una gaussiana no captura el clic.
 *
 * Sin esto, el pase de seleccion escribe profundidad por CUALQUIER gaussiana que cubra el
 * pixel, incluidas las casi invisibles: se seleccionarian piezas que no se ven. El umbral
 * es el mismo criterio que el ojo — si no esta pintada, no se pincha.
 */
const ALFA_MINIMA_PICK = 0.05;
/**
 * Alfa por debajo del cual un splat de APARIENCIA no se dibuja. Es display, no dato.
 *
 * ⚠️ **La "neblina" de baja opacidad es un resultado del entrenamiento, no un defecto del
 * fichero.** El 3DGS reparte la imagen entre unas pocas gaussianas opacas y decenas de
 * miles casi transparentes; el rasterizador de referencia las compone ORDENADAS por
 * profundidad y sale una superficie. Este paso dibuja sprites SIN ordenar, y entonces la
 * neblina que esta detras de una gaussiana opaca la multiplica por (1-alfa) igual que si
 * estuviera delante: la superficie se borra a si misma y queda polvo.
 *
 * Medido sobre este campo: mediana de alfa 0,0197 (5/255), y a 32/255 sobrevive el 17,9 %.
 * Es el mismo numero que documenta el otro visor del proyecto —"el 17 % opaco ya sostiene
 * toda la superficie"— donde se encontro renderizando, no razonando.
 *
 * ⚠️ **Desde que la apariencia la rasteriza `Apariencia`, esto gobierna sobre todo el PASE
 * DE SELECCION**, y ahi sigue haciendo falta por una razon distinta: si el pase de picking
 * dibujara la neblina, una gaussiana casi transparente delante ganaria la profundidad y
 * devolveria SU codigo — se seleccionaria una pieza que no se esta viendo. El corte tiene
 * que ser el mismo que el `splatAlphaRemovalThreshold` con el que se cargo el campo.
 */
export const UMBRAL_ALFA = 8 / 255;

/**
 * Qué fracción del espaciado de la nube mide el radio con que se DIBUJA cada gaussiana.
 *
 * ⚠️ **Y sí, se dibuja más grande de lo que dice el fichero. Es ganancia de display, como
 * la de la opacidad, y por eso está aquí y no viaja al artefacto.** Medido sobre un campo
 * real: `scale_0` vale 0,075 mm en TODAS las gaussianas y la separación entre vecinas es
 * 0,26 mm tras muestrear — tres veces mayor. O sea que a su tamaño declarado las
 * gaussianas **no pueden solaparse nunca**, y una nube de densidad que no se solapa no se
 * lee como materia sino como polvo.
 *
 * ⚠️ **Y el valor va un pelo POR ENCIMA de 1, no en 0,5, porque `gl_PointSize` es el LADO
 * del sprite y no un radio.** Con 0,55 los sprites salían de medio espaciado de lado y
 * seguían dejando hueco entre ellos: el error de bulto anterior arreglado a medias.
 *
 * El espaciado se MIDE de la propia nube al cargarla, no se supone: un campo de otro CBCT
 * con otro vóxel tendría otro, y una constante en milímetros lo dibujaría mal.
 */
const TAMANO_POR_ESPACIADO = 1.1;

/**
 * Qué fracción del espaciado del eje MÁS separado mide el lado de un splat del campo de
 * DENSIDAD. Ver `reparte`.
 *
 * ⚠️ **Va en 2 y no en 1,1 porque el perfil del splat es gaussiano, no un disco.** Con el
 * lado igual al espaciado, a medio camino entre dos cortes el perfil ya ha caído al 13 %
 * (`exp(−2,5 · 0,9²)`): la suma oscila corte a corte y el hueso se ve en franjas. Con el
 * doble, la sigma efectiva del perfil (lado/√20) llega a media separación y la suma es
 * lisa. Es la misma cuenta que da el tamaño declarado de una gaussiana del CBCT de agosto:
 * σ = 0,30 mm en el eje de los cortes, o sea un lado de 1,34 mm para 0,6 mm de corte.
 */
const TAMANO_POR_COBERTURA = 2;

/**
 * Cómo se compone una capa de DENSIDAD sobre lo que haya detrás. En las tres da igual el orden de sus
 * gaussianas, y por eso ninguna necesita ordenar: es la decisión de siempre, en sus lecturas físicas.
 *
 * - `emision`, sobre fondo oscuro: cada gaussiana SUMA luz (`dst + src`). Es el campo visto
 *   como algo que brilla en proporción a su densidad.
 * - `velo`, sobre fondo oscuro: cada gaussiana TAPA un poco lo que hay detrás con su tono
 *   (`dst · (1 − α) + tono · α`). Es emisión con absorción, y no necesita orden porque el tono es el
 *   mismo en toda la capa. Donde se acumulan tiende a su tono; sumando, a blanco.
 * - `absorcion`, sobre fondo claro: cada gaussiana MULTIPLICA lo que hay detrás por
 *   `1 − src` (`dst · (1 − src)`). Es Beer-Lambert en forma de producto —la transmitancia
 *   de un rayo que atraviesa el campo—, que es justo lo que hace una radiografía. Sumar luz
 *   sobre beige no se vería: lo que se ve sobre claro es lo que se resta.
 *
 * ⚠️ El tono de cada modo es FALSO COLOR igual que antes: no significa tejido.
 */
export type Composicion = 'emision' | 'velo' | 'absorcion';

/** Por cuánto se multiplica lo que pone cada gaussiana y lo que ya había. */
const MEZCLA = {
  emision: [OneFactor, OneFactor],
  velo: [OneFactor, OneMinusSrcAlphaFactor],
  absorcion: [ZeroFactor, OneMinusSrcColorFactor],
} as const;

function aplicaComposicion(m: ShaderMaterial, modo: Composicion): void {
  m.blending = CustomBlending;
  [m.blendSrc, m.blendDst] = MEZCLA[modo];
  // ⚠️ El ALFA del lienzo se conserva. Si se mezclara como el color, al absorber el lienzo quedaría
  // transparente justo donde hay hueso y se vería la página a través.
  m.blendSrcAlpha = ZeroFactor;
  m.blendDstAlpha = OneFactor;
  m.needsUpdate = true;
}

const VERTEX = /* glsl */ `
  attribute float sigma;
  attribute float radio;
  varying float vAlfa;
  uniform float ganancia;
  // Los milímetros de tejido que pone cada gaussiana. Ver \`reparte\`: sin él, el campo
  // brilla más o menos según cuántas se dibujen.
  uniform float grosor;
  uniform float escala;
  uniform float tope;
  // 1 = perspectiva (el tamano cae con la distancia), 0 = ortografica (no cae).
  uniform float perspectiva;
  uniform float alFondo;
  #ifdef POR_PIEZA
    attribute float fdi;
    varying float vFdi;
    uniform float resaltada;
  #endif
  void main() {
    vAlfa = clamp(sigma * ganancia * grosor, 0.0, 1.0);
    vec4 vista = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * vista;
    if (alFondo > 0.5) gl_Position.z = gl_Position.w * 0.999999;
    #ifdef POR_PIEZA
      vFdi = fdi;
      bool elegida = abs(fdi - resaltada) < 0.5;
      #ifdef SELECCION
        // Cada una donde se ve: la elegida, entre las coronas, y las demás detrás de todas, que se pintan encima.
        if (elegida) gl_Position = projectionMatrix * vec4(vista.xy, vista.z - ${ADELANTO_MM.toFixed(1)}, 1.0);
        gl_Position.z = (gl_Position.z + (elegida ? -1.0 : 1.0) * gl_Position.w) * 0.5;
      #else
        // La elegida la dibuja DienteEntero: aquí se saca de la pantalla.
        if (elegida) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      #endif
    #endif
    // El tamaño es la proyección de VERDAD y no una constante a ojo: un radio r a
    // distancia d ocupa r * altura / (2 * tan(fov/2)) / d pixeles. Ver el comentario de
    // TAMANO_MAXIMO, que es donde se explica por que esto importaba tanto.
    // En ortografica el tamano NO cae con la distancia: dividir por -z encogeria lo que
    // esta lejos, que es justo la fuga de perspectiva que la proyeccion quita.
    gl_PointSize = clamp(escala * radio / mix(1.0, -vista.z, perspectiva), 1.0, tope);
  }
`;

const FRAGMENT = /* glsl */ `
  precision mediump float;
  varying float vAlfa;
  uniform vec3 tono;
  #ifdef POR_PIEZA
    // La misma precisión que en el de vértices: si no, el programa no enlaza.
    uniform highp float resaltada;
    uniform float brilloGris;
  #endif
  void main() {
    // Perfil gaussiano dentro del punto: sin esto el splat es un cuadrado y el campo
    // entero se ve como una malla de píxeles.
    vec2 d = gl_PointCoord - vec2(0.5);
    float r2 = dot(d, d) * 4.0;
    if (r2 > 1.0) discard;
    float alfa = vAlfa * exp(-2.5 * r2);
    vec3 color = tono;
    #ifdef POR_PIEZA
      // Las no elegidas, en el mismo gris que sus coronas. Ver Gris.ts.
      if (resaltada >= 0.0) color = vec3(dot(tono, vec3(0.2126, 0.7152, 0.0722)) * brilloGris);
    #endif
    gl_FragColor = vec4(color * alfa, alfa);
  }
`;

// --- Shaders de APARIENCIA: color real (f_dc) + opacidad aprendida ---

const VERT_AP = /* glsl */ `
  attribute vec3 colorSH;
  attribute float opacity;
  attribute float radio;
  // El codigo FDI de la gaussiana. Va como atributo y no como uniform porque cada
  // gaussiana lleva el suyo: es la columna region_id del PLY, tal cual.
  attribute float fdi;
  varying float vAlfa;
  varying vec3 vColor;
  varying float vFdi;
  uniform float escala;
  uniform float tope;
  uniform float perspectiva;
  void main() {
    // sigmoid(opacity) → alpha, con clamp para evitar explosiones
    vAlfa = clamp(1.0 / (1.0 + exp(-opacity)), 0.0, 1.0);
    vColor = colorSH;
    vFdi = fdi;
    vec4 vista = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * vista;
    #ifdef SELECCION
      gl_Position.z = (gl_Position.z - gl_Position.w) * 0.5;
    #endif
    gl_PointSize = clamp(escala * radio / mix(1.0, -vista.z, perspectiva), 1.0, tope);
  }
`;

const FRAG_AP = /* glsl */ `
  precision mediump float;
  varying float vAlfa;
  varying vec3 vColor;
  varying float vFdi;
  uniform float resaltada;
  uniform float apagado;
  uniform float umbral;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r2 = dot(d, d) * 4.0;
    // El corte va sobre el alfa DEL SPLAT, antes de la caida gaussiana: es lo que hace un
    // splatAlphaRemovalThreshold, y es lo que separa la neblina de la superficie.
    if (r2 > 1.0 || vAlfa < umbral) discard;
    // Gaussian falloff ponderado por alpha; premultiplied alpha para blending correcto
    float w = vAlfa * exp(-2.5 * r2);
    // resaltada < 0 = ninguna pieza seleccionada, y entonces no se toca nada. Con una
    // seleccionada, el resto se apaga — ver APAGADO.
    float k = (resaltada >= 0.0 && abs(vFdi - resaltada) > 0.5) ? apagado : 1.0;
    gl_FragColor = vec4(vColor * w * k, w * k);
  }
`;

/**
 * Pase de SELECCION: el codigo FDI escrito como color, con profundidad de verdad.
 *
 * ⚠️ **Y no es una proyeccion de centroides.** Coger la gaussiana cuyo centro cae mas
 * cerca del cursor devuelve las que estan DETRAS de la superficie que se esta mirando: en
 * una nube volumetrica el centro mas cercano en pantalla casi nunca es el que se ve. Aqui
 * se dibuja el mismo sprite gaussiano que se ve, con `depthTest` y `depthWrite`
 * encendidos y sin mezcla, asi que gana la gaussiana **mas cercana a la camara** — que es
 * exactamente la que hay bajo el cursor.
 *
 * El FDI va en el canal rojo sin escalar: los codigos ISO-3950 llegan a 48 y el 0 es «sin
 * asignar», que coincide con el negro del fondo. Un pixel vacio y una gaussiana de encia
 * dan lo mismo, y las dos significan «aqui no hay pieza».
 */
const FRAG_PICK = /* glsl */ `
  precision mediump float;
  varying float vAlfa;
  varying float vFdi;
  uniform float umbral;
  // De qué código a qué código se ven. Lo que no se ve ni se pincha ni tapa.
  uniform vec2 visibles;
  void main() {
    if (vFdi < visibles.x - 0.5 || vFdi > visibles.y + 0.5) discard;
    vec2 d = gl_PointCoord - vec2(0.5);
    float r2 = dot(d, d) * 4.0;
    // ⚠️ **El mismo umbral que el pase visible.** Si el pase de seleccion dibujara la
    // neblina que la pantalla descarta, se seleccionaria una pieza que no se esta viendo:
    // una gaussiana casi transparente delante ganaria la profundidad y devolveria su FDI.
    if (r2 > 1.0 || vAlfa < umbral) discard;
    gl_FragColor = vec4(vFdi / 255.0, 0.0, 0.0, 1.0);
  }
`;

export interface Capa {
  readonly id: string;
  readonly nombre: string;
  readonly n: number;
  /** Cuántas se dibujan de verdad. Menor que `n` si hubo que muestrear. */
  readonly dibujadas: number;
  readonly medida: boolean;
  readonly nota: string;
  /** Apariencia (color real, perfil INRIA) frente a campo de densidad. */
  readonly apariencia: boolean;
  /** La dibuja el rasterizador; esta geometria solo encuadra y resuelve el picking. */
  readonly soloSeleccion: boolean;
  /** Si la capa trae `region_id`: el codigo FDI por gaussiana. Sin el no hay seleccion. */
  readonly conFdi: boolean;
  /** Los codigos FDI presentes, ordenados. Vacio si la capa no trae `region_id`. */
  readonly piezas: readonly number[];
  /** Cuantas de las dibujadas llevan un codigo distinto de 0. El resto es encia. */
  readonly conPieza: number;
  encendida: boolean;
}

/**
 * Lanza si el campo no trae lo que una capa de apariencia necesita. Se llama ANTES de
 * entregarla al rasterizador: una capa que se dibuja y luego falla quedaría en pantalla sin
 * que el visor la diera por pintada.
 */
export function compruebaApariencia(id: string, campo: CampoPly): void {
  const c = campo.columnas;
  if (!c['x'] || !c['y'] || !c['z'] || !c['opacity'] || !c['f_dc_0'] || !c['f_dc_1'] || !c['f_dc_2']) {
    throw new Error(`La capa \`${id}\` no trae x/y/z/opacity/f_dc_*: no es un perfil de apariencia.`);
  }
}

/**
 * Muestreo determinista cuando la capa no cabe.
 *
 * ⚠️ Uniforme y con semilla fija, **no** «las más densas primero». Quedarse con las de
 * mayor sigma parece mejor y cambia lo que el campo dice: la atenuación que se ve dejaría
 * de ser proporcional a la que se midió, y encender dos capas ya no sumaría bien. Un
 * muestreo uniforme escala la suma entera por un factor conocido, que devuelve `reparte`.
 *
 * ⚠️ **Al azar, no «una de cada tres».** El campo viene ordenado por filas del CBCT: una de cada tres
 * separa las gaussianas en un eje y las deja pegadas en los otros dos.
 */
function _muestrea(n: number, tope: number): Int32Array | null {
  if (n <= tope) return null;
  const idx = new Int32Array(tope);
  let s = 1;
  for (let j = 0, i = 0; i < tope; j++) {
    // mulberry32: tres líneas y la misma muestra siempre.
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    // De las que quedan por ver se toma cada una con la probabilidad justa: salen `tope`, sin repetir.
    if (((t ^ (t >>> 14)) >>> 0) / 2 ** 32 * (n - j) < tope - i) idx[i++] = j;
  }
  return idx;
}

/** Con cuántas gaussianas se dibuja un campo de densidad, a qué distancia y con cuánto tejido cada una. */
function _reparto(campo: CampoPly, ganancia: number): Reparto {
  const columna = (c: string, idx: Int32Array | null): ArrayLike<number> =>
    idx ? Float32Array.from(idx, (j) => campo.columnas[c]![j]!) : campo.columnas[c]!;
  const muestra = _muestrea(campo.n, MUESTRA_REJILLA);
  const paso = mideRejilla(['x', 'y', 'z'].map((c) => columna(c, muestra)));
  const minimo = ALFA_MINIMA / ganancia;
  if (paso) {
    return reparte(campo.n, paso.reduce((a, b) => a * b), Math.max(...paso), TOPE_PRIMITIVAS, minimo);
  }
  // Sin rejilla no hay paso que leer: se mide sobre las que caben.
  const idx = _muestrea(campo.n, TOPE_PRIMITIVAS);
  const cuantas = idx ? idx.length : campo.n;
  const pos = new Float32Array(cuantas * 3);
  ['x', 'y', 'z'].forEach((c, k) => {
    const v = columna(c, idx);
    for (let i = 0; i < cuantas; i++) pos[i * 3 + k] = v[i]!;
  });
  const { celda, cobertura } = mideEspaciado(pos, cuantas);
  return celda > 0 ? reparte(cuantas, celda, cobertura, cuantas, minimo)
    : { cuantas, separacion: 0, grosor: 0 };
}

/** Cuántos píxeles ocupa un milímetro: a 1 mm de la cámara si hay perspectiva (1), o siempre si no (0). */
export function escalaDe(
  alturaPx: number, camara: PerspectiveCamera | OrthographicCamera,
): [escala: number, perspectiva: number] {
  // ⚠️ **`alturaPx` es del BUFFER DE DIBUJO, no del CSS.** `gl_PointSize` va en pixeles
  // de dispositivo: pasando el alto en pixeles CSS, en una pantalla HiDPI los splats
  // salian a la mitad de su tamano.
  const orto = (camara as OrthographicCamera).isOrthographicCamera === true;
  // En perspectiva, un radio r a distancia d ocupa `escala * r / d` pixeles. En
  // ortografica no hay distancia: el frustum entero mide `top - bottom` en unidades de
  // mundo y se reparte en `alturaPx`, asi que la escala es constante.
  const escala = orto
    ? (alturaPx * (camara as OrthographicCamera).zoom)
      / ((camara as OrthographicCamera).top - (camara as OrthographicCamera).bottom)
    : alturaPx / (2 * Math.tan(((camara as PerspectiveCamera).fov / 2) * (Math.PI / 180)));
  return [escala, orto ? 0 : 1];
}

export class Splats {
  private readonly nubes = new Map<string, Points>();
  readonly capas: Capa[] = [];
  /** Destino de 1x1 del pase de seleccion. Se crea una vez y se reutiliza. */
  private objetivo: WebGLRenderTarget | null = null;
  private readonly pixel = new Uint8Array(4);
  private resaltada: number | null = null;
  private umbral = UMBRAL_ALFA;
  /** Si la encía se ve, que va con el código 0. Oculta, un clic la atraviesa. */
  encia = true;

  constructor(private readonly scene: Scene) {}

  /**
   * Añade una capa desde un campo ya leído. `tono` es falso color de visualización.
   *
   * `origen` desplaza el campo al marco de la escena: el PLY sale centrado en su propio
   * centroide y la malla está en coordenadas del twin. Sin esto la nube aparece a ochenta
   * milímetros de la arcada, que es un error que se ve pero no se entiende.
   */
  añade(
    id: string,
    nombre: string,
    campo: CampoPly,
    tono: [number, number, number],
    opciones: {
      origen?: [number, number, number];
      medida?: boolean;
      nota?: string;
      /**
       * Lleva el campo de su marco al canónico. Sale de las registraciones que DECLARA el
       * manifiesto (ver `Marcos.ts`); sin ella el campo se dibuja en sus coordenadas.
       */
      matriz?: Matrix4;
      /** Ganancia de display de ESTA capa. Por defecto `GANANCIA_DISPLAY`. */
      ganancia?: number;
      composicion?: Composicion;
      /** Va siempre detrás de la superficie del escaneo, esté donde esté. Ver `Superficie`. */
      alFondo?: boolean;
      /**
       * De qué pieza es cada gaussiana. Con ella, al elegir una las demás pasan a gris y la elegida deja de
       * dibujarse en esta capa: la enseña `DienteEntero`.
       */
      piezas?: ArrayLike<number>;
    } = {},
  ): void {
    const { origen, medida = false, nota = '', matriz, ganancia = GANANCIA_DISPLAY,
      composicion = 'emision', alFondo = false, piezas } = opciones;
    const { x, y, z, density } = campo.columnas;
    if (!x || !y || !z || !density) {
      throw new Error(
        `La capa \`${id}\` no trae x/y/z/density: no es un campo de este perfil.`,
      );
    }
    // ⚠️ **Se cubre el eje MÁS separado, no el vecino más próximo.** Un CBCT trae cortes
    // más gruesos que su píxel —0,6 mm frente a 0,3 en el caso de agosto— y con el vecino
    // más próximo quedaba una franja vacía entre corte y corte: el hueso se veía rayado.
    // El splat es redondo, así que en el corte se dibuja más ancho de lo que haría falta:
    // el hueso sale algo más suave, que es justo lo que se busca en un tejido translúcido.
    const { cuantas, separacion, grosor } = _reparto(campo, ganancia);
    const idx = _muestrea(campo.n, cuantas);
    const m = idx ? idx.length : campo.n;
    const pos = new Float32Array(m * 3);
    const sigma = new Float32Array(m);
    const radio = new Float32Array(m);
    const s0 = campo.columnas['scale_0'];
    const [ox, oy, oz] = origen ?? [0, 0, 0];
    for (let i = 0; i < m; i++) {
      const j = idx ? idx[i]! : i;
      pos[i * 3] = x[j]! + ox;
      pos[i * 3 + 1] = y[j]! + oy;
      pos[i * 3 + 2] = z[j]! + oz;
      sigma[i] = density[j]!;
      radio[i] = s0 ? s0[j]! : 0;
    }
    // El tamaño DE DIBUJO: el mayor entre el declarado y el espaciado de lo que se dibuja. Con el
    // declarado a secas no se solapa nada y se ve como polvo.
    const minimo = separacion * TAMANO_POR_COBERTURA;
    for (let i = 0; i < m; i++) radio[i] = Math.max(radio[i]!, minimo);

    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('sigma', new BufferAttribute(sigma, 1));
    g.setAttribute('radio', new BufferAttribute(radio, 1));
    // Con el MISMO `idx` que las posiciones, como en la apariencia.
    if (piezas) {
      const fdi = Uint8Array.from({ length: m }, (_, i) => piezas[idx ? idx[i]! : i]!);
      g.setAttribute('fdi', new BufferAttribute(fdi, 1));
    }
    const puntos = new Points(
      g,
      new ShaderMaterial({
        defines: piezas ? { POR_PIEZA: '' } : {},
        uniforms: {
          ...(piezas ? { resaltada: { value: -1.0 }, brilloGris: { value: 1.0 } } : {}),
          tono: { value: tono },
          ganancia: { value: ganancia },
          grosor: { value: grosor },
          // Lo pone `sincroniza` en cada fotograma: depende del alto del lienzo y del
          // `fov`, y los dos cambian —al redimensionar y al aplicar una vista guardada—.
          escala: { value: 1000.0 },
          tope: { value: TAMANO_MAXIMO },
          perspectiva: { value: 1.0 },
          alFondo: { value: alFondo ? 1.0 : 0.0 },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        // Sin escribir depth: un splat de densidad no ocluye. Cómo se mezcla, en `Composicion`.
        depthWrite: false,
      }),
    );
    aplicaComposicion(puntos.material as ShaderMaterial, composicion);
    if (matriz) {
      // La matriz es exacta y rígida: se usa tal cual, sin descomponerla en posición y
      // giro y volver a componerla, que es donde se cuelan los errores de redondeo.
      puntos.matrixAutoUpdate = false;
      puntos.matrix.copy(matriz);
    }
    // Antes que la apariencia: así los splats de las coronas, que sí ocluyen, se componen
    // ENCIMA del campo translúcido en vez de quedar lavados por él. Y cada capa después de la
    // anterior: las raíces van sobre el hueso, y un velo no da lo mismo delante que detrás de otra capa.
    puntos.renderOrder = -1 + this.capas.length / 1000;
    puntos.visible = false;
    puntos.frustumCulled = false;
    this.scene.add(puntos);
    this.nubes.set(id, puntos);
    this.capas.push({
      id,
      nombre,
      n: campo.n,
      dibujadas: m,
      medida,
      nota,
      apariencia: false,
      soloSeleccion: false,
      conFdi: false,
      piezas: [],
      conPieza: 0,
      encendida: false,
    });
  }

  /**
   * Añade una capa de APARIENCIA: color real (f_dc_*) + opacidad aprendida.
   *
   * Diferente de `añade`: usa alpha blending (no aditivo) con premultiplied alpha,
   * y el color sale de los armónicos esféricos en vez de un falso color uniforme.
   */
  añadeApariencia(
    id: string,
    nombre: string,
    campo: CampoPly,
    opciones: {
      origen?: [number, number, number];
      medida?: boolean;
      nota?: string;
      /**
       * La capa NO se dibuja aquí: existe para el encuadre y para el pase de selección.
       *
       * ⚠️ Quien la dibuja es el rasterizador de `Apariencia`, que es lo que el spec pide
       * (§11.2, paso 3). Pero ese rasterizador **reordena las gaussianas por dentro** para
       * componer por profundidad, así que un índice suyo no es un índice nuestro y no hay
       * forma de preguntarle «qué FDI hay bajo el cursor». Esta geometría, con los mismos
       * centros y la columna `region_id`, es la que contesta.
       */
      soloSeleccion?: boolean;
    } = {},
  ): void {
    const { origen, medida = false, nota = '', soloSeleccion = false } = opciones;
    const { x, y, z, opacity } = campo.columnas;
    const fdc0 = campo.columnas['f_dc_0'];
    const fdc1 = campo.columnas['f_dc_1'];
    const fdc2 = campo.columnas['f_dc_2'];
    compruebaApariencia(id, campo);
    if (!x || !y || !z || !opacity || !fdc0 || !fdc1 || !fdc2) throw new Error('inalcanzable');
    // ⚠️ **El FDI por gaussiana, si el fichero lo trae.** Es lo que permite seleccionar una
    // pieza SIN malla delante: el picking del spec esta definido sobre los vertices de un
    // `scene.glb`, y un contenedor de solo gaussianas no lo lleva. La columna es
    // `region_id` — el codigo ISO-3950 de la corona mas cercana, no una etiqueta aprendida,
    // segun declara el propio sidecar.
    const region = campo.columnas['region_id'];
    const idx = _muestrea(campo.n, TOPE_PRIMITIVAS);
    const m = idx ? idx.length : campo.n;
    const pos = new Float32Array(m * 3);
    const colorArr = new Float32Array(m * 3);
    const opArr = new Float32Array(m);
    const radio = new Float32Array(m);
    // ⚠️ Se muestrea con EL MISMO `idx` que las posiciones. Con dos recorridos distintos el
    // codigo de la gaussiana i seria el de otra, y el clic devolveria una pieza que no es
    // la que esta debajo — un fallo que no rompe nada y miente en cada clic.
    const fdiArr = region ? new Float32Array(m) : null;
    const s0 = campo.columnas['scale_0'];
    const [ox, oy, oz] = origen ?? [0, 0, 0];
    for (let i = 0; i < m; i++) {
      const j = idx ? idx[i]! : i;
      pos[i * 3] = x[j]! + ox;
      pos[i * 3 + 1] = y[j]! + oy;
      pos[i * 3 + 2] = z[j]! + oz;
      colorArr[i * 3] = fdc0[j]!;
      colorArr[i * 3 + 1] = fdc1[j]!;
      colorArr[i * 3 + 2] = fdc2[j]!;
      opArr[i] = opacity[j]!;
      if (fdiArr) fdiArr[i] = region![j]!;
      // ⚠️ scale_0 viene en logaritmo (convención INRIA): exp para obtener mm lineales.
      radio[i] = s0 ? Math.exp(s0[j]!) : 0;
    }
    const minimo = mideEspaciado(pos, m).vecino * TAMANO_POR_ESPACIADO;
    for (let i = 0; i < m; i++) radio[i] = Math.max(radio[i]!, minimo);

    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('colorSH', new BufferAttribute(colorArr, 3));
    g.setAttribute('opacity', new BufferAttribute(opArr, 1));
    g.setAttribute('radio', new BufferAttribute(radio, 1));
    // Siempre se declara, traiga o no la columna: el shader lee `fdi` y un atributo que
    // falta deja el valor sin definir en vez de fallar. Sin columna van todos a 0, que en
    // el vocabulario ISO-3950 es «sin asignar» — o sea, la verdad.
    g.setAttribute('fdi', new BufferAttribute(fdiArr ?? new Float32Array(m), 1));
    const puntos = new Points(
      g,
      new ShaderMaterial({
        uniforms: {
          escala: { value: 1000.0 },
          tope: { value: TAMANO_MAXIMO },
          perspectiva: { value: 1.0 },
          resaltada: { value: -1.0 },
          apagado: { value: APAGADO },
          umbral: { value: this.umbral },
        },
        vertexShader: VERT_AP,
        fragmentShader: FRAG_AP,
        transparent: true,
        blending: NormalBlending,
        // ⚠️ **Y `premultipliedAlpha: true`, que es lo que faltaba.** El fragment devuelve
        // el color YA multiplicado por alfa (`vColor * w`), y este flag es lo unico que le
        // dice a three que use `ONE / ONE_MINUS_SRC_ALPHA`. Sin el —el defecto es `false`—
        // `NormalBlending` usa `SRC_ALPHA / ONE_MINUS_SRC_ALPHA` y **el color se multiplica
        // por alfa DOS VECES**.
        //
        // Medido sobre el campo real: la mediana de `sigmoid(opacity)` es 0,020, y al
        // cuadrado es 0,0004 — cincuenta veces mas oscuro. Solo sobrevivian las del
        // percentil 95 (0,64² = 0,41), asi que la arcada se veia como motas brillantes
        // sobre negro y parecia que las gaussianas no se solapaban. Se solapan: el radio
        // mediano es 0,87 mm y el espaciado 0,17, casi cinco veces. Lo que faltaba era luz.
        premultipliedAlpha: true,
        depthWrite: false,
      }),
    );
    puntos.visible = false;
    puntos.frustumCulled = false;
    this.scene.add(puntos);
    this.nubes.set(id, puntos);
    this.capas.push({
      id,
      nombre,
      n: campo.n,
      dibujadas: m,
      medida,
      nota,
      apariencia: true,
      soloSeleccion,
      conFdi: fdiArr !== null,
      // Se cuenta sobre lo que SE DIBUJA, no sobre el fichero: si la capa se muestreo, el
      // panel tiene que decir lo que hay en pantalla, que es lo que se puede pinchar.
      piezas: fdiArr ? [...new Set(fdiArr)].filter((v) => v > 0).sort((a, b) => a - b) : [],
      conPieza: fdiArr ? fdiArr.reduce((n, v) => n + (v > 0 ? 1 : 0), 0) : 0,
      // ⚠️ **Encendida de salida.** El gemelo es el campo gaussiano: un contenedor que trae
      // apariencia y la enseña apagada esconde su propio modelo. «Encendida» es lo que el
      // panel dice y lo que el rasterizador obedece; el `visible` de ESTA geometria es
      // otra cosa y va a `false` cuando solo sirve para seleccionar.
      encendida: true,
    });
    puntos.visible = !soloSeleccion;
  }

  /**
   * Caja del contenido de una capa, en el marco de la escena.
   *
   * Hace falta porque **el visor tiene que poder encuadrar un caso sin malla**: si el
   * contenedor solo trae gaussianas, no hay `Box3.setFromObject` de una malla que mirar.
   * Se calcula del atributo `position`, que es el que de verdad se dibuja.
   */
  caja(id: string): Box3 | null {
    const p = this.nubes.get(id);
    if (!p) return null;
    const caja = new Box3().setFromBufferAttribute(
      p.geometry.getAttribute('position') as BufferAttribute,
    ).applyMatrix4(p.matrix);
    return caja.isEmpty() ? null : caja;
  }

  /**
   * El centro de una pieza, en el marco de la escena: la mediana de sus gaussianas en cada eje.
   *
   * La mediana y no la media, para que una mota numerada lejos del diente no la mueva. Sin `id`, en la
   * primera capa donde se pueda elegir esa pieza.
   */
  centroDe(fdi: number, id = this.capas.find((c) => c.conFdi && c.piezas.includes(fdi))?.id ?? ''): Vector3 | null {
    const p = this.nubes.get(id), suyas = this.indicesDe(id, fdi);
    if (!p || !suyas.length) return null;
    const pos = p.geometry.getAttribute('position');
    const mediana = (eje: 0 | 1 | 2): number =>
      suyas.map((i) => pos.getComponent(i, eje)).sort((a, b) => a - b)[suyas.length >> 1]!;
    return new Vector3(mediana(0), mediana(1), mediana(2)).applyMatrix4(p.matrix);
  }

  /** Cuáles de las gaussianas de una capa llevan el código de esa pieza. Ninguna, si la capa no las numera. */
  private indicesDe(id: string, fdi: number): number[] {
    const codigo = this.nubes.get(id)?.geometry.attributes['fdi'];
    return codigo ? Array.from({ length: codigo.count }, (_, i) => i).filter((i) => codigo.getX(i) === fdi) : [];
  }

  /** Las gaussianas de una pieza en una capa que las numere, en el marco de esa capa. `null` si no tiene. */
  piezaDe(id: string, fdi: number): GaussianasDePieza | null {
    const p = this.nubes.get(id), suyas = this.indicesDe(id, fdi);
    if (!p || !suyas.length) return null;
    const { position, sigma, radio } = p.geometry.attributes;
    return {
      pos: Float32Array.from(suyas.flatMap((i) => [position!.getX(i), position!.getY(i), position!.getZ(i)])),
      sigma: Float32Array.from(suyas, (i) => sigma!.getX(i)),
      lado: radio!.getX(suyas[0]!),
      matriz: p.matrix,
    };
  }

  /**
   * Dónde están, en el marco de la escena, las gaussianas que se ven de la corona de una pieza. Ninguna, si el
   * escáner no la trae.
   */
  coronaDe(fdi: number): Float32Array {
    const id = this.capas.find((c) => c.conFdi && c.piezas.includes(fdi))?.id ?? '', p = this.nubes.get(id);
    if (!p) return new Float32Array();
    const { position, opacity } = p.geometry.attributes, v = new Vector3();
    return Float32Array.from(this.indicesDe(id, fdi)
      .filter((i) => 1 / (1 + Math.exp(-opacity!.getX(i))) >= this.umbral)
      .flatMap((i) => v.fromBufferAttribute(position!, i).applyMatrix4(p.matrix).toArray()));
  }

  /** La primera capa que sea APARIENCIA, que es la que se enseña por defecto. */
  get apariencia(): Capa | undefined {
    return this.capas.find((c) => c.apariencia);
  }

  /** Si alguna capa trae el codigo FDI por gaussiana. Sin esto no hay seleccion posible. */
  get hayFdi(): boolean {
    // ⚠️ Traer la COLUMNA no basta: una columna toda a 0 («sin asignar») no deja aislar
    // nada, y ofrecer la selección con ella sería prometer un odontograma vacío.
    return this.capas.some((c) => c.conFdi && c.conPieza > 0);
  }

  /**
   * Enciende una pieza y apaga el resto. `null` las devuelve todas.
   *
   * Se hace en el shader y no reconstruyendo el buffer de color: son ciento veinte mil
   * gaussianas y un uniform es un numero.
   */
  resalta(fdi: number | null): void {
    this.resaltada = fdi;
    for (const p of this.nubes.values()) {
      const u = (p.material as ShaderMaterial).uniforms['resaltada'];
      if (u) u.value = fdi ?? -1.0;
    }
  }

  /** La pieza resaltada ahora mismo, o `null`. */
  get seleccionada(): number | null {
    return this.resaltada;
  }

  /**
   * Que pieza hay bajo el cursor, o `null`. Selección por PASE, no por proyección.
   *
   * ⚠️ **Esta es la mitad semantica del visor, y no necesita malla.** El spec resuelve el
   * picking con un raycast contra los vertices de `scene.glb`; aqui la pregunta se le hace a
   * las gaussianas, que son lo que se ve al abrir: se redibuja el pixel del cursor con el
   * codigo FDI como color, con profundidad encendida, y gana la mas cercana a la camara.
   *
   * Se usa `setViewOffset` para que ese unico pixel ocupe todo el viewport de un destino
   * de 1x1: es una camara con la misma proyeccion, recortada. Asi se dibuja un pixel y no
   * una pantalla entera por clic.
   *
   * También contestan las raíces, que llevan el mismo código: detrás de las coronas, como se ven.
   *
   * Devuelve `null` tanto si no habia nada como si la gaussiana es de encia (FDI 0): las
   * dos cosas significan «aqui no hay pieza», y distinguirlas seria inventar precision.
   */
  piezaEn(
    renderer: WebGLRenderer,
    camara: PerspectiveCamera | OrthographicCamera,
    px: number,
    py: number,
    ancho: number,
    alto: number,
  ): number | null {
    const conFdi = this.capas.filter((c) => c.conFdi && c.encendida);
    if (conFdi.length === 0) return null;
    this.objetivo ??= new WebGLRenderTarget(1, 1);

    // Se apaga TODO lo que no lleva FDI. Si no, una capa de densidad se dibuja con su
    // material normal encima y el pixel leido es su falso color, no un codigo de pieza.
    const visibles = new Map<string, boolean>();
    const materiales = new Map<string, ShaderMaterial>();
    for (const [id, p] of this.nubes) {
      visibles.set(id, p.visible);
      const c = this.capas.find((x) => x.id === id);
      const codigos = c && this.codigosVisibles(c, p);
      if (!codigos) { p.visible = false; continue; }
      p.visible = true;
      const m = p.material as ShaderMaterial;
      materiales.set(id, m);
      p.material = new ShaderMaterial({
        defines: { ...m.defines, SELECCION: '' },
        uniforms: { ...m.uniforms, visibles: { value: new Vector2(...codigos) },
          // Una gaussiana de una raíz apenas se ve: se ven todas juntas, y cuentan todas.
          umbral: { value: c.apariencia ? Math.max(this.umbral, ALFA_MINIMA_PICK) : 0 } },
        vertexShader: m.vertexShader,
        fragmentShader: FRAG_PICK,
        // Sin mezcla y CON profundidad: es lo que hace que gane la de delante.
        transparent: false,
        depthTest: true,
        depthWrite: true,
      });
    }

    // The appearance rasterizer must not paint its RGB values into the ID buffer.
    const own = new Set(this.nubes.values());
    const others = this.scene.children.filter(child => !own.has(child as Points))
      .map(child => ({ child, visible: child.visible }));
    for (const item of others) item.child.visible = false;
    const clearColor = renderer.getClearColor(new Color()).clone();
    const clearAlpha = renderer.getClearAlpha();
    const antes = renderer.getRenderTarget();
    let leido = 0;
    try {
      camara.setViewOffset(ancho, alto, px, py, 1, 1);
      renderer.setRenderTarget(this.objetivo);
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
      renderer.render(this.scene, camara);
      renderer.readRenderTargetPixels(this.objetivo, 0, 0, 1, 1, this.pixel);
      leido = this.pixel[0] ?? 0;
    } finally {
      camara.clearViewOffset();
      renderer.setRenderTarget(antes);
      renderer.setClearColor(clearColor, clearAlpha);
      for (const item of others) item.child.visible = item.visible;
      for (const [id, p] of this.nubes) {
        const m = materiales.get(id);
        if (m) {
          (p.material as ShaderMaterial).dispose();
          p.material = m;
        }
        p.visible = visibles.get(id) ?? p.visible;
      }
    }
    return conFdi.some(c => c.piezas.includes(leido)) ? leido : null;
  }

  /** De qué código a qué código se ven las gaussianas de una capa, o `null` si no se ve ninguna que lo lleve. */
  private codigosVisibles(c: Capa, p: Points): [number, number] | null {
    // Se mira `encendida` y no `p.visible`: la capa de apariencia esta encendida en el
    // panel y su geometria es invisible a proposito, porque la dibuja el rasterizador.
    if (c.conFdi) return c.encendida ? [this.encia ? 0 : 1, 255] : null;
    if (c.apariencia || !p.geometry.hasAttribute('fdi')) return null;
    if (c.encendida) return [1, 255];
    // Con la capa de raíces quitada se ve la de la pieza elegida, y nada más.
    return this.resaltada === null ? null : [this.resaltada, this.resaltada];
  }

  enciende(id: string, visible: boolean): void {
    const p = this.nubes.get(id);
    if (!p) return;
    const c = this.capas.find((x) => x.id === id);
    if (c) c.encendida = visible;
    // Una capa de solo-seleccion NO se hace visible nunca: encenderla aqui la dibujaria
    // como sprites ENCIMA de la version bien rasterizada, que es peor que no dibujarla.
    p.visible = visible && !(c?.soloSeleccion ?? false);
  }

  /**
   * Actualiza la escala de proyección. Se llama en cada fotograma.
   *
   * No se puede calcular una vez en el constructor: el `fov` lo cambia cada vista
   * guardada del §7 y el alto del lienzo cambia al redimensionar la ventana. Con una
   * escala congelada, los splats quedarían del tamaño de otra cámara.
   */
  sincroniza(alturaPx: number, camara: PerspectiveCamera | OrthographicCamera): void {
    const [escala, perspectiva] = escalaDe(alturaPx, camara);
    for (const p of this.nubes.values()) {
      const u = (p.material as ShaderMaterial).uniforms;
      u['escala']!.value = escala;
      if (u['perspectiva']) u['perspectiva'].value = perspectiva;
    }
  }

  /**
   * El corte de neblina de las capas de apariencia. Display, no dato: no viaja al `.uos`.
   *
   * Se expone porque el valor bueno se encuentra MIRANDO, que es como se encontro en el
   * otro visor del proyecto. Un numero fijo aqui seria el de este caso y de ningun otro.
   */
  ponUmbralAlfa(u: number): void {
    this.umbral = u;
    for (const p of this.nubes.values()) {
      const uni = (p.material as ShaderMaterial).uniforms['umbral'];
      if (uni) uni.value = u;
    }
  }

  get umbralAlfa(): number {
    return this.umbral;
  }

  /**
   * La ganancia de visualizacion del campo de DENSIDAD. Ver `GANANCIA_DISPLAY`.
   *
   * ⚠️ El `!` que habia aqui reventaba —«cannot set properties of undefined»— en cuanto el
   * contenedor traia una capa de apariencia: su material no tiene `ganancia`, porque su
   * alfa es opacidad aprendida y no una sigma que haya que amplificar para verla. Bastaba
   * mover el deslizador con un `.uos` con apariencia abierto.
   */
  ponGanancia(g: number): void {
    for (const p of this.nubes.values()) {
      const u = (p.material as ShaderMaterial).uniforms['ganancia'];
      if (u) u.value = g;
    }
  }

  /**
   * Cambia la composición y el falso color de las capas de DENSIDAD. Lo llama el tema:
   * emisión sobre oscuro, absorción sobre claro. La apariencia no se toca.
   */
  ponComposicion(modo: Composicion, tono: [number, number, number], id?: string): void {
    for (const [i, p] of this.nubes) {
      if (id !== undefined && i !== id) continue;
      if (this.capas.find((c) => c.id === i)?.apariencia) continue;
      const m = p.material as ShaderMaterial;
      aplicaComposicion(m, modo);
      m.uniforms['tono']!.value = tono;
    }
  }

  /** El brillo del gris de las raíces no elegidas. Lo pone el tema. Ver `Apariencia.ponBrilloGris`. */
  ponBrilloGris(k: number): void {
    for (const p of this.nubes.values()) {
      const u = (p.material as ShaderMaterial).uniforms['brilloGris'];
      if (u) u.value = k;
    }
  }

  /** Quita todas las capas. Se llama al abrir otro contenedor. */
  limpia(): void {
    this.encia = true;
    for (const p of this.nubes.values()) {
      this.scene.remove(p);
      p.geometry.dispose();
      (p.material as ShaderMaterial).dispose();
    }
    this.nubes.clear();
    this.capas.length = 0;
    this.resaltada = null;
  }

  /**
   * `limpia` y además el destino de 1x1 del pase de selección. Se llama al desmontar el
   * visor, no al abrir otro contenedor: entre contenedores el destino se reutiliza.
   */
  dispose(): void {
    this.limpia();
    this.objetivo?.dispose();
    this.objetivo = null;
  }
}

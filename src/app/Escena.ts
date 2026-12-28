/**
 * La CAMARA de la escena: proyeccion, orbita y encuadre. Nada mas.
 *
 * ⚠️ **Aqui ya no hay malla, y es una decision del formato, no una simplificacion.** El
 * spec describe cuatro pasos que empiezan por geometria opaca, y este visor los hacia asi:
 * `scene.glb` primero, gaussianas encima. Pero el contenedor de este proyecto lleva
 * **solo el campo gaussiano y el manifiesto** — el escaneo original y la malla convertida
 * viajan fuera, como assets externos nombrados por su sha256. Ensenar una malla que el
 * `.uos` no lleva era ensenar otra cosa distinta del modelo.
 *
 * La consecuencia esta asumida: un `.uos` que traiga `scene.glb` se abre igual, pero se ve
 * lo que traiga en gaussianas y no su malla.
 *
 * ⚠️ **Y la seleccion de piezas se mudo con ella.** Vivia aqui como un raycast contra los
 * triangulos; ahora vive en `Splats` como un pase de seleccion sobre las propias
 * gaussianas, contra la columna `region_id`. Ver `Splats.piezaEn`.
 */

import {
  Box3,
  Color,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';


/** El del spec (§7) y el de la distancia que declaran las vistas. */
export const FOV_GRADOS = 35;

/**
 * El fondo: un degradado radial a pantalla completa, más claro arriba y en el centro.
 *
 * ⚠️ **Es la «luz suave», y no ilumina nada.** Los splats no se sombrean —llevan su color y
 * su opacidad, y el relieve lo pone el armónico de grado 1 que escribe el emisor—, así que
 * lo único que se puede suavizar sin tocar el color del paciente es lo que hay DETRÁS. Un
 * negro plano recorta la arcada como una pegatina; un fondo que cae suavemente hacia los
 * bordes la deja leerse como un objeto en un espacio.
 *
 * Se dibuja en espacio de recorte, sin cámara, primero y sin profundidad. Los colores van
 * en sRGB tal cual: el `ShaderMaterial` no convierte, así que el hex del tema es el hex
 * que sale en pantalla. El ruido de ±½ nivel rompe las bandas de un degradado de 8 bits.
 */
const FONDO_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;
const FONDO_FRAG = /* glsl */ `
  precision mediump float;
  varying vec2 vUv;
  uniform vec3 centro;
  uniform vec3 borde;
  uniform float aspecto;
  // ⚠️ La coordenada se ACOTA antes del hash. En mediump el producto escalar con el
  // píxel de arriba de una pantalla pasa de 65.504, sale infinito, sin(inf) da NaN y el
  // píxel se pinta negro: una diagonal negra que cruzaba media pantalla.
  float ruido(vec2 p) {
    p = mod(p, 256.0);
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }
  void main() {
    vec2 d = (vUv - vec2(0.5, 0.58)) * vec2(aspecto, 1.0);
    float t = smoothstep(0.0, 0.95, length(d));
    vec3 c = mix(centro, borde, t);
    c += (ruido(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(c, 1.0);
  }
`;

/** La cámara de una vista guardada (§7), en milímetros. */
export interface Camara {
  readonly position: readonly number[];
  readonly target: readonly number[];
  readonly up: readonly number[];
  readonly fov?: number;
}

/** Desde dónde se mira y a qué escala. En el marco de la escena y en milímetros. */
export interface Pose {
  readonly ojo: Vector3;
  readonly mira: Vector3;
  readonly arriba: Vector3;
  readonly ortografica: boolean;
  /** Lo que fija el tamaño en pantalla: el campo de visión y, en ortográfica, medio alto y zoom. */
  readonly fov: number;
  readonly medioAlto: number;
  readonly zoom: number;
}

export class Escena {
  readonly scene = new Scene();
  readonly renderer: WebGLRenderer;
  private readonly perspectiva: PerspectiveCamera;
  /**
   * La misma vista sin fuga de perspectiva.
   *
   * ⚠️ **No es cosmética: en perspectiva, dos dientes del mismo tamaño se dibujan
   * distintos según lo lejos que estén**, y comparar tamaños a ojo sobre una arcada es
   * justo lo que un clínico hace. El rasterizador de splats la soporta —lee
   * `camera.isOrthographicCamera` de la cámara que le pasamos cada fotograma— así que
   * cambiarla aquí basta para que los splats se proyecten bien.
   */
  private readonly ortografica: OrthographicCamera;
  private activa: PerspectiveCamera | OrthographicCamera;
  private controles: OrbitControls;
  /** Medio alto del frustum ortográfico, en mm. Lo fija `encuadraCaja`. */
  private medioAlto = 50;
  /**
   * Sigue el tamaño del LIENZO, y no el de la ventana: también cambia cuando la interfaz pone
   * algo a su lado.
   *
   * ⚠️ Se dibuja en el mismo momento. Cambiar de tamaño borra el lienzo, y esto salta después
   * del fotograma: sin redibujar, cada cambio daría un parpadeo negro. Y se guarda para poder
   * soltarlo: una escena muerta seguiría redimensionando un renderer liberado.
   */
  private readonly vigia = new ResizeObserver(() => {
    this.redimensiona();
    this.dibuja();
  });
  private readonly fondo: Mesh<PlaneGeometry, ShaderMaterial>;
  /** Se llama cada vez que cambia desde dónde se mira: al arrastrar, con la inercia, con una vista. */
  alMover: (() => void) | null = null;

  /** La cámara que se está usando. Cambia con `ponOrtografica`. */
  get camera(): PerspectiveCamera | OrthographicCamera {
    return this.activa;
  }

  get esOrtografica(): boolean {
    return this.activa === this.ortografica;
  }

  constructor(private readonly lienzo: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas: lienzo, antialias: true });
    // DPR nativo con tope 2, SIN supersampling de display: se midio que para este
    // contenido el 2x no aporta nada visible y cuesta 4x de relleno. La leccion de
    // por que no se "fuerza" tampoco desde la biblioteca de splats vive en
    // `Apariencia.arranca`.
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.perspectiva = new PerspectiveCamera(FOV_GRADOS, 1, 0.1, 5000);
    this.ortografica = new OrthographicCamera(-1, 1, 1, -1, 0.1, 5000);
    this.activa = this.perspectiva;
    // ⚠️ **Aqui ya no hay luces, y no es un descuido.** Habia tres —ambiente, hemisferio
    // y dos direccionales pegadas a la camara— y existian para la malla, que se sombreaba
    // con un `MeshStandardMaterial`. Sin malla no queda nada que iluminar: los splats
    // llevan su propio color y su propia opacidad, y un `ShaderMaterial` no lee luces.
    // Dejarlas seria pagar su coste cada fotograma para no cambiar un pixel.

    // ⚠️ La orbita gira alrededor de `camera.up`, y ese vector lo pone cada VISTA: las del
    // `.uos` traen el eje superior medido de las etiquetas FDI. Sin esto se orbitaria
    // alrededor del eje del mundo, y en una arcada cuyo eje oclusal no coincida con el, la
    // camara no da la vuelta alrededor de la arcada: sube y baja sobre ella.
    //
    // ⚠️ **Y OrbitControls lee ese `up` UNA vez, al construirse** (`_quat` en su
    // constructor). Cambiar `camera.up` después no mueve el eje de la órbita. Por eso cada
    // sitio que cambia el `up` —`aplicaVista`, `encuadraCaja`, `ponOrtografica`— rehace los
    // controles (`rehaceControles`). Medido en el caso de noviembre: su `up` está a 9,1° del
    // eje Y del mundo y, sin rehacerlos, una vuelta completa desde la vista frontal subía la
    // cámara hasta 17,8° sobre el plano oclusal. Rehaciéndolos se queda en 0°.
    this.controles = this.creaControles();
    this.fondo = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      uniforms: {
        centro: { value: new Color(0x15181c) },
        borde: { value: new Color(0x030405) },
        aspecto: { value: 1 },
      },
      vertexShader: FONDO_VERT,
      fragmentShader: FONDO_FRAG,
      depthTest: false,
      depthWrite: false,
    }));
    this.fondo.frustumCulled = false;
    this.fondo.renderOrder = -1000;
    this.scene.add(this.fondo);
    // Sin esto el zoom depende de a que distancia estuviera la camara, y en una arcada de
    // 90 mm mirada desde 95 cada rueda salta demasiado.

    this.redimensiona();
    this.vigia.observe(lienzo);
  }

  /**
   * Suelta TODO lo que la escena tiene vivo: los controles (que escuchan el lienzo), el
   * vigía del tamaño y el contexto WebGL.
   *
   * ⚠️ **`forceContextLoss` y no sólo `dispose`.** `renderer.dispose()` libera los recursos
   * de three pero deja el contexto vivo hasta que el recolector se lleve el lienzo, y el
   * navegador admite unos dieciséis: con el doble montaje del modo estricto y unas cuantas
   * recargas en caliente se llega al tope y el más antiguo se pierde sin avisar. Perderlo a
   * propósito lo devuelve ya. Por eso mismo el lienzo NO se reutiliza: un `<canvas>` cuyo
   * contexto se perdió devuelve ese mismo contexto perdido a `getContext`, así que quien
   * monte otra escena tiene que traer un lienzo nuevo (ver `Visor`).
   */
  dispose(): void {
    this.vigia.disconnect();
    this.fondo.geometry.dispose();
    this.fondo.material.dispose();
    this.controles.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  /** Aplica una vista guardada, que llega ya en el marco de la escena (ver `vistasDe` en `Caso`). */
  aplicaVista(v: Camara): void {
    this.camera.position.set(v.position[0]!, v.position[1]!, v.position[2]!);
    this.camera.up.set(v.up[0]!, v.up[1]!, v.up[2]!);
    this.camera.lookAt(new Vector3(v.target[0]!, v.target[1]!, v.target[2]!));
    // El `fov` de una vista guardada es de la cámara en perspectiva; en ortográfica no
    // existe, pero se guarda para que volver a perspectiva lo recupere.
    if (v.fov) {
      this.perspectiva.fov = v.fov;
      this.proyecta();
    }
    // El pivote de la orbita pasa a ser lo que la vista mira. Si no, seguir orbitando
    // despues de saltar a una pieza giraria alrededor del centro de la arcada y la pieza
    // se escaparia de cuadro al primer arrastre. Y el eje pasa a ser el `up` de la vista.
    this.rehaceControles(new Vector3(v.target[0]!, v.target[1]!, v.target[2]!));
  }

  /**
   * Encuadra la cámara sobre una caja cualquiera.
   *
   * Es el unico encuadre que hay: lo que se encuadra es la nube de gaussianas, porque
   * es lo unico que el contenedor lleva.
   */
  encuadraCaja(caja: Box3): void {
    const centro = caja.getCenter(new Vector3());
    const radio = caja.getSize(new Vector3()).length() / 2;
    // La distancia se calcula SIEMPRE con el fov de la perspectiva: en ortográfica la
    // cámara no se acerca ni se aleja —el encuadre lo da el frustum— pero conviene dejarla
    // a la misma distancia para que alternar entre las dos no dé un salto.
    const d = radio / Math.tan((this.perspectiva.fov / 2) * (Math.PI / 180));
    this.medioAlto = radio * 1.15;
    this.proyecta();
    this.camera.position.copy(centro).add(new Vector3(0, 0, d * 1.2));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(centro);
    // La escena sobrevive a cerrar un caso: sin rehacerlos, un caso sin vistas abierto
    // después de uno con vistas orbitaría alrededor del eje del anterior.
    this.rehaceControles(centro);
  }

  get pose(): Pose {
    return {
      ojo: this.camera.position.clone(), mira: this.controles.target.clone(),
      arriba: this.camera.up.clone(), ortografica: this.esOrtografica,
      fov: this.perspectiva.fov, medioAlto: this.medioAlto, zoom: this.camera.zoom,
    };
  }

  /** Pone la cámara entera como diga `p`. Es como una escena sigue a otra: ver `Pareja`. */
  ponPose(p: Pose): void {
    const camara = p.ortografica ? this.ortografica : this.perspectiva;
    // Sólo se rehacen si cambia la cámara o el eje de la órbita: esto se llama en cada fotograma.
    const rehace = camara !== this.activa || camara.up.distanceToSquared(p.arriba) > 1e-12;
    // ⚠️ La inercia que quedara de un arrastre aquí se gasta ANTES. Si no, se sumaría a la pose que
    // llega y esta escena se quedaría a unas décimas de milímetro de la que sigue.
    this.controles.enableDamping = false;
    this.controles.update();
    this.controles.enableDamping = true;
    this.activa = camara;
    camara.position.copy(p.ojo);
    camara.up.copy(p.arriba);
    camara.lookAt(p.mira);
    camara.zoom = p.zoom;
    this.perspectiva.fov = p.fov;
    this.medioAlto = p.medioAlto;
    this.proyecta();
    if (rehace) this.rehaceControles(p.mira);
    else {
      this.controles.target.copy(p.mira);
      this.controles.update();
    }
  }

  /**
   * El fondo del lienzo: el centro, donde cae la luz, y el borde. Lo cambia el tema.
   *
   * ⚠️ El fondo es un objeto de la escena, y el pase de selección de `Splats.piezaEn`
   * apaga todo lo que no es suyo antes de leer el píxel: si no, su color se leería como un
   * código FDI. El color de limpieza se iguala al del borde para el primer fotograma.
   */
  ponFondo(centro: number, borde: number): void {
    // Los hex del tema son sRGB y el shader no convierte: se cargan SIN gestión de color.
    this.fondo.material.uniforms['centro']!.value.setHex(centro, 'srgb-linear');
    this.fondo.material.uniforms['borde']!.value.setHex(borde, 'srgb-linear');
    this.renderer.setClearColor(borde, 1);
  }

  dibuja(): void {
    this.controles.update();
    this.renderer.render(this.scene, this.camera);
  }

  private redimensiona(): void {
    const { clientWidth: w, clientHeight: h } = this.lienzo;
    this.renderer.setSize(w, h, false);
    const aspecto = w / Math.max(h, 1);
    this.fondo.material.uniforms['aspecto']!.value = aspecto;
    this.perspectiva.aspect = aspecto;
    this.proyecta();
  }

  /** Las dos proyecciones, con el aspecto, el `fov` y el medio alto de ahora. */
  private proyecta(): void {
    const { aspect: aspecto } = this.perspectiva;
    this.perspectiva.updateProjectionMatrix();
    // El frustum ortográfico se deriva del encuadre: `medioAlto` lo fija `encuadraCaja`,
    // que es lo único que sabe de qué tamaño es lo que hay delante.
    this.ortografica.top = this.medioAlto;
    this.ortografica.bottom = -this.medioAlto;
    this.ortografica.left = -this.medioAlto * aspecto;
    this.ortografica.right = this.medioAlto * aspecto;
    this.ortografica.updateProjectionMatrix();
  }

  /**
   * Rehace los controles sobre la cámara activa, con su `up` de ahora como eje de la
   * órbita y `pivote` como centro.
   *
   * ⚠️ Rehacerlos, y no escribir en su `_quat`, porque ese campo es interno de three y
   * construir es API pública. De paso se descarta la inercia que quedara de un arrastre
   * anterior, que si no seguiría girando la vista recién aplicada.
   */
  private rehaceControles(pivote: Vector3): void {
    this.controles.dispose();
    this.controles = this.creaControles();
    this.controles.target.copy(pivote);
    this.controles.update();
    // Los controles no siempre lo anuncian: nacen mirando al origen, y si el pivote está ahí no ven
    // que haya cambiado nada.
    this.alMover?.();
  }

  /** Los controles se atan a UNA cámara y a su `up`: cambiar cualquiera obliga a rehacerlos. */
  private creaControles(): OrbitControls {
    const c = new OrbitControls(this.activa, this.lienzo);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.zoomToCursor = true;
    c.panSpeed = 0.8;
    c.addEventListener('change', () => this.alMover?.());
    return c;
  }

  /**
   * Cambia entre perspectiva y ortográfica conservando de dónde se mira y hacia dónde.
   *
   * ⚠️ El rasterizador de splats lee `isOrthographicCamera` de la cámara que le llega en
   * cada `onBeforeRender`, así que no hay que avisarle: cambiar la cámara aquí basta.
   */
  ponOrtografica(si: boolean): void {
    const destino = si ? this.ortografica : this.perspectiva;
    if (destino === this.activa) return;
    destino.position.copy(this.activa.position);
    destino.quaternion.copy(this.activa.quaternion);
    destino.up.copy(this.activa.up);
    this.activa = destino;
    this.proyecta();
    this.rehaceControles(this.controles.target.clone());
  }
}

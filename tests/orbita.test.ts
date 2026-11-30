import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * Lo que guardan estos tests: que la órbita gire alrededor del `up` MEDIDO de la vista que
 * se aplicó, y no del eje Y del mundo. OrbitControls lee el `up` una sola vez, al
 * construirse, así que `Escena` tiene que rehacerlos cada vez que lo cambia.
 *
 * Los números son los del caso de noviembre: su vista frontal trae un `up` a 9,1° del eje Y.
 * Sin rehacer los controles, una vuelta completa subía la cámara hasta 17,8° sobre el plano
 * oclusal.
 */

// `Escena` crea un `WebGLRenderer`, y en Node no hay WebGL: se sustituye por uno que no
// dibuja. La cámara y los controles, que es lo que se prueba, son los de verdad.
vi.mock('three', async (original) => {
  const three = await original<typeof import('three')>();
  class RendererFalso {
    setPixelRatio(): void {}
    setSize(): void {}
    setClearColor(): void {}
    render(): void {}
    dispose(): void {}
    forceContextLoss(): void {}
  }
  return { ...three, WebGLRenderer: RendererFalso };
});

const { Escena } = await import('../src/app/Escena');

/** Lo mínimo de un `<canvas>` que piden `Escena` y OrbitControls. */
function lienzoFalso(): HTMLCanvasElement {
  const el = {
    clientWidth: 800,
    clientHeight: 600,
    style: {} as CSSStyleDeclaration,
    addEventListener(): void {},
    removeEventListener(): void {},
    getRootNode(): unknown {
      return el;
    },
    get ownerDocument(): unknown {
      return el;
    },
  };
  return el as unknown as HTMLCanvasElement;
}

/** El `up` medido de la vista frontal del caso de noviembre: 9,1° fuera del eje Y. */
const UP_NOVIEMBRE = [0.048, 0.987, -0.151] as const;

/** Una vista frontal con ese `up`: la cámara mira perpendicular a él, a 95 mm. */
function vistaFrontal(): { position: number[]; target: number[]; up: number[] } {
  const up = new Vector3(...UP_NOVIEMBRE).normalize();
  const delante = new Vector3(1, 0, 0).cross(up).normalize();
  return { position: delante.multiplyScalar(95).toArray(), target: [0, 0, 0], up: up.toArray() };
}

/** Grados de la cámara sobre el plano perpendicular a `up` que pasa por el pivote. */
function elevacion(camara: PerspectiveCamera, pivote: Vector3, up: Vector3): number {
  const dir = camara.position.clone().sub(pivote).normalize();
  return (Math.asin(dir.dot(up.clone().normalize())) * 180) / Math.PI;
}

/** Una vuelta entera en doce pasos; devuelve la mayor elevación que alcanza. */
function vuelta(controles: OrbitControls, camara: PerspectiveCamera, up: Vector3): number {
  controles.enableDamping = false;
  let max = 0;
  for (let i = 0; i < 12; i++) {
    controles.rotateLeft(Math.PI / 6);
    max = Math.max(max, Math.abs(elevacion(camara, controles.target, up)));
  }
  return max;
}

type EscenaPorDentro = { controles: OrbitControls; camera: PerspectiveCamera };

describe('la órbita gira alrededor del up de la vista', () => {
  beforeAll(() => {
    vi.stubGlobal('devicePixelRatio', 1);
    vi.stubGlobal('addEventListener', () => {});
    vi.stubGlobal('removeEventListener', () => {});
  });
  afterAll(() => vi.unstubAllGlobals());

  it('la premisa: OrbitControls fija su eje al construirse, y cambiar el up después no lo mueve', () => {
    // Si una versión nueva de three sigue el `up` en vivo, este test falla y rehacer los
    // controles deja de hacer falta (aunque no estorba).
    const camara = new PerspectiveCamera(35, 1, 0.1, 5000);
    const controles = new OrbitControls(camara, null);
    const v = vistaFrontal();
    camara.position.fromArray(v.position);
    camara.up.fromArray(v.up);
    camara.lookAt(0, 0, 0);
    controles.update();
    expect(vuelta(controles, camara, camara.up)).toBeGreaterThan(15);
  });

  it('tras aplicaVista, una vuelta completa no se separa del plano oclusal', () => {
    const escena = new Escena(lienzoFalso());
    escena.aplicaVista(vistaFrontal());
    const { controles, camera } = escena as unknown as EscenaPorDentro;
    expect(vuelta(controles, camera, new Vector3(...UP_NOVIEMBRE))).toBeLessThan(0.01);
    escena.dispose();
  });

  it('encuadraCaja devuelve el eje al del mundo aunque antes se aplicara una vista inclinada', () => {
    // La `Escena` sobrevive a cerrar un caso: un caso sin vistas no hereda el eje del anterior.
    const escena = new Escena(lienzoFalso());
    escena.aplicaVista(vistaFrontal());
    // Ida y vuelta por la ortográfica: era lo único que rehacía los controles, y los dejaba
    // atados al eje de la vista inclinada.
    escena.ponOrtografica(true);
    escena.ponOrtografica(false);
    escena.encuadraCaja(new Box3(new Vector3(-30, -10, -30), new Vector3(30, 10, 30)));
    const { controles, camera } = escena as unknown as EscenaPorDentro;
    expect(vuelta(controles, camera, new Vector3(0, 1, 0))).toBeLessThan(0.01);
    escena.dispose();
  });

  it('al pasar a ortográfica conserva el eje de la vista', () => {
    const escena = new Escena(lienzoFalso());
    escena.aplicaVista(vistaFrontal());
    escena.ponOrtografica(true);
    const { controles, camera } = escena as unknown as EscenaPorDentro;
    expect(vuelta(controles, camera, new Vector3(...UP_NOVIEMBRE))).toBeLessThan(0.01);
    escena.dispose();
  });
});

/**
 * Lo que `Escena` pide del navegador, sin dibujar: en Node no hay WebGL ni DOM. La cámara y los
 * controles de órbita, que es lo que se prueba, son los de verdad.
 */

import { vi } from 'vitest';

/** Para `vi.mock('three', …)`, en lugar del `WebGLRenderer`. */
export class RendererFalso {
  setPixelRatio(): void {}
  setSize(): void {}
  setClearColor(): void {}
  render(): void {}
  compile(): void {}
  dispose(): void {}
  forceContextLoss(): void {}
}

/** Lo mínimo de un `<canvas>` que piden `Escena` y OrbitControls. */
export function lienzoFalso(): HTMLCanvasElement {
  const el = {
    clientWidth: 800,
    clientHeight: 600,
    style: {} as CSSStyleDeclaration,
    addEventListener(): void {},
    removeEventListener(): void {},
    remove(): void {},
    getRootNode(): unknown {
      return el;
    },
    get ownerDocument(): unknown {
      return el;
    },
  };
  return el as unknown as HTMLCanvasElement;
}

/** Lo que `Escena` lee de la ventana. Se quita con `vi.unstubAllGlobals`. */
export function ponVentanaFalsa(): void {
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} });
}

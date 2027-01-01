/**
 * El Worker: sólo el sobre. El cálculo vive en `ColorMalla.ts` para poder probarlo.
 *
 * ⚠️ Va en un Worker por una razón medible, no por higiene: son 112.067 vértices contra
 * 113.218 gaussianas, y en el hilo principal la página se queda congelada varios segundos
 * — sin poder ni dibujar la barra de progreso que diría que sigue viva.
 */

import { calculaColor, type Peticion } from '../uos/ColorMalla';

self.onmessage = (ev: MessageEvent<Peticion>) => {
  try {
    const fuera = calculaColor(ev.data, (frac) =>
      (self as unknown as Worker).postMessage({ progreso: frac }),
    );
    (self as unknown as Worker).postMessage(fuera, [fuera.rgb.buffer, fuera.medido.buffer]);
  } catch (e) {
    (self as unknown as Worker).postMessage({
      error: e instanceof Error ? e.message : String(e),
    });
  }
};

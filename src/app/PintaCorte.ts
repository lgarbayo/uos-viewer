/** De los grises de un corte a píxeles de pantalla. */

import type { Ventana } from '../uos/Dicom';
import type { Imagen } from '../uos/Serie';

/**
 * Los píxeles RGBA de una imagen con una ventana: por debajo, negro; por encima, blanco.
 *
 * ⚠️ Donde no hay imagen el píxel sale TRANSPARENTE, no negro: negro es aire medido, y quien mira
 * no podría distinguir un hueco entre cortes de una cavidad.
 */
export function aPixeles({ gris }: Imagen, { nivel, ancho }: Ventana): Uint8ClampedArray<ArrayBuffer> {
  const px = new Uint8ClampedArray(gris.length * 4);
  const negro = nivel - ancho / 2;
  gris.forEach((g, i) => {
    if (Number.isNaN(g)) return;
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = ((g - negro) / ancho) * 255;
    px[i * 4 + 3] = 255;
  });
  return px;
}

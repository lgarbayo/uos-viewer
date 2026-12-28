/**
 * `npm run sintetico -- carpeta`: escribe en disco los casos sintéticos para abrirlos en el visor.
 *
 * Los `.uos` no se versionan (ver `.gitignore`), y éstos no hace falta: salen iguales cada vez.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { casoSintetico } from './caso';
import { alturasSeguidas, serieSintetica } from './dicom';

const carpeta = process.argv[2] ?? 'casos-sinteticos';

async function escribe(nombre: string, bytes: Uint8Array): Promise<void> {
  const ruta = join(carpeta, nombre);
  await writeFile(ruta, bytes);
  console.log(`${ruta} · ${(bytes.length / 1e6).toFixed(1)} MB`);
}

const detalle = { porCorona: 700, paso: 0.75 };

// Uno con el CBCT fuera, en una carpeta DICOM, que es como llegan los casos de verdad.
const serie = { paso: 0.3 };
await mkdir(join(carpeta, 'cbct-sintetico'), { recursive: true });
await escribe('sintetico.uos', await casoSintetico({ ...detalle, cbct: 'fuera', serie }));
for (const corte of serieSintetica(serie)) {
  await writeFile(join(carpeta, 'cbct-sintetico', corte.nombre), corte.datos);
}
console.log(`${join(carpeta, 'cbct-sintetico')} · la serie DICOM que declara`);

// Y otro con el CBCT dentro y con cortes sueltos: una serie de la que faltan más de la mitad.
const sueltos = alturasSeguidas(0.3).filter((_, i) => i % 13 < 4 || (i > 55 && i % 5 === 0));
await escribe('sintetico-cbct-dentro.uos',
  await casoSintetico({ ...detalle, cbct: 'dentro', serie: { paso: 0.3, alturas: sueltos } }));

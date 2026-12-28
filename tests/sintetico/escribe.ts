/**
 * `npm run sintetico -- carpeta`: escribe en disco el caso sintético para abrirlo en el visor.
 *
 * Los `.uos` no se versionan (ver `.gitignore`), y éste no hace falta: sale igual cada vez.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { casoSintetico } from './caso';

const carpeta = process.argv[2] ?? 'casos-sinteticos';
await mkdir(carpeta, { recursive: true });

async function escribe(nombre: string, bytes: Uint8Array): Promise<void> {
  const ruta = join(carpeta, nombre);
  await writeFile(ruta, bytes);
  console.log(`${ruta} · ${(bytes.length / 1e6).toFixed(1)} MB`);
}

await escribe('sintetico.uos', await casoSintetico({ porCorona: 700, paso: 0.75 }));

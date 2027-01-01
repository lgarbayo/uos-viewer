/**
 * `npm run sintetico -- carpeta`: escribe en disco los casos sintéticos para abrirlos en el visor.
 *
 * Los `.uos` no se versionan (ver `.gitignore`), y éstos no hace falta: salen iguales cada vez.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { casoSintetico, CBCT_A_ESCANER_2, enEtiquetas } from './caso';
import { alturasSeguidas, serieSintetica } from './dicom';
import { fichaSintetica } from './ficha';

const carpeta = process.argv[2] ?? 'casos-sinteticos';

async function escribe(nombre: string, bytes: Uint8Array): Promise<void> {
  const ruta = join(carpeta, nombre);
  await writeFile(ruta, bytes);
  console.log(`${ruta} · ${(bytes.length / 1e6).toFixed(1)} MB`);
}

const detalle = { porCorona: 700, paso: 0.75, malla: 24, color: 'derived' } as const;

// Uno con el CBCT fuera, en una carpeta DICOM, que es como llegan los casos de verdad. Y con un borde
// corregido en las etiquetas de su escaneo.
const serie = { paso: 0.3 };
const corregido = enEtiquetas('asset.seg_scene', { model_output: 'changed', corrections: {
  16: { by: 'dentist', date: '2026-01-20', source: 'curva inventada', vertices_changed: 40 } } });
await mkdir(join(carpeta, 'cbct-sintetico'), { recursive: true });
await escribe('sintetico.uos', await casoSintetico({ ...detalle, cbct: 'fuera', serie, cambia: corregido }));
for (const corte of serieSintetica(serie)) {
  await writeFile(join(carpeta, 'cbct-sintetico', corte.nombre), corte.datos);
}
console.log(`${join(carpeta, 'cbct-sintetico')} · la serie DICOM que declara`);

// Dos visitas en un contenedor: la segunda sólo trae escaneo, y le falta una muela.
const revision = { sin: [26], desgaste: { 21: 1.5 } };
await escribe('sintetico-dos-visitas.uos',
  await casoSintetico({ ...detalle, segunda: { arcada: revision, unida: true } }));
await escribe('sintetico-dos-visitas-sin-unir.uos',
  await casoSintetico({ ...detalle, segunda: { arcada: revision, unida: false } }));
// Y la misma revisión como contenedor aparte, para abrirlo a la vez que `sintetico.uos`.
await escribe('sintetico-revision.uos', await casoSintetico({ ...detalle, arcada: revision,
  aEscaner: CBCT_A_ESCANER_2, caso: 'urn:uuid:00000000-0000-4000-8000-000000000002',
  visita: { id: 'v1', date: '2026-12-10', label: 'revisión sintética' } }));

// El mismo caso con lo que una persona escribió de él, enviado para una segunda opinión.
await escribe('sintetico-ficha.uos', await casoSintetico({ ...detalle, cbct: 'fuera', serie,
  ficha: fichaSintetica(), cambia: (d) => ({ ...d, destino: 'second_opinion' }) }));

// Y otro con el CBCT dentro y con cortes sueltos: una serie de la que faltan más de la mitad.
const sueltos = alturasSeguidas(0.3).filter((_, i) => i % 13 < 4 || (i > 55 && i % 5 === 0));
await escribe('sintetico-cbct-dentro.uos',
  await casoSintetico({ ...detalle, cbct: 'dentro', serie: { paso: 0.3, alturas: sueltos } }));

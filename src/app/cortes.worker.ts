/**
 * El Worker de los cortes del CBCT: sólo el sobre. El cálculo vive en `uos/Serie.ts`.
 *
 * ⚠️ Va aparte porque cada pieza lee, comprueba y descomprime unos ciento cincuenta cortes: más
 * de un segundo en un caso real. En el hilo principal, la página se quedaría parada ese rato.
 */

import type { Vec3 } from '../uos/Dicom';
import { BlobReader } from '../uos/Reader';
import { SerieCbct, type DescriptorVolumen } from '../uos/Serie';
import { UosLoader } from '../uos/UosLoader';

export type Peticion = { readonly id: number } & (
  | { readonly tipo: 'abre'; readonly contenedor: Blob; readonly volumen: string;
    /** Los ficheros de la carpeta, o `null` si la serie viaja dentro del contenedor. */
    readonly carpeta: readonly Blob[] | null }
  | { readonly tipo: 'corta'; readonly centro: Vec3 }
);

export type Respuesta = { readonly id: number } & (
  | { readonly hechos: number; readonly total: number }
  | { readonly resultado: unknown }
  | { readonly error: string }
);

let serie: SerieCbct | null = null;
let ultima = 0;

self.onmessage = async ({ data }: MessageEvent<Peticion>) => {
  const { id } = data;
  ultima = id;
  const di = (r: Respuesta): void => (self as unknown as Worker).postMessage(r);
  const avanza = (hechos: number, total: number): void => di({ id, hechos, total });
  try {
    if (data.tipo === 'abre') {
      const uos = await UosLoader.abrir(new BlobReader(data.contenedor));
      const asset = uos.porPrioridad.find((a) => a.id === data.volumen)!;
      const volumen = await uos.sidecar<DescriptorVolumen>(asset);
      if (!volumen) throw new Error('el volumen no trae el descriptor que dice dónde va cada corte');
      serie = await SerieCbct.abre(asset.parts ?? [], volumen,
        data.carpeta?.map((f) => new BlobReader(f)) ?? uos.lectoresDe(asset), avanza);
      di({ id, resultado: serie.resumen });
    } else {
      // Pedir otra pieza deja a medias la anterior: ya nadie la está mirando.
      di({ id, resultado: await serie!.enTorno(data.centro, avanza, () => id === ultima) });
    }
  } catch (e) {
    di({ id, error: e instanceof Error ? e.message : String(e) });
  }
};

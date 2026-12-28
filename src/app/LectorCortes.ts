/** Pide cortes al Worker (`cortes.worker.ts`). Uno por serie abierta: `dispose` lo termina. */

import type { Vec3 } from '../uos/Dicom';
import type { Avance, ResumenSerie, TresCortes } from '../uos/Serie';
import type { Peticion, Respuesta } from './cortes.worker';

type SinId<T> = T extends unknown ? Omit<T, 'id'> : never;

export class LectorCortes {
  private readonly worker =
    new Worker(new URL('./cortes.worker.ts', import.meta.url), { type: 'module' });
  private readonly esperan = new Map<number, {
    avanza: Avance; bien: (r: unknown) => void; mal: (e: Error) => void }>();
  private ultima = 0;

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<Respuesta>) => {
      const quien = this.esperan.get(data.id);
      if ('hechos' in data) { quien?.avanza(data.hechos, data.total); return; }
      this.esperan.delete(data.id);
      if ('error' in data) quien?.mal(new Error(data.error));
      else quien?.bien(data.resultado);
    };
    this.worker.onerror = () => {
      for (const { mal } of this.esperan.values()) mal(new Error('el lector de cortes no arranca'));
      this.esperan.clear();
    };
  }

  /** `carpeta` es `null` cuando la serie viaja dentro del contenedor. */
  abre(contenedor: Blob, volumen: string, carpeta: readonly Blob[] | null, avanza: Avance) {
    return this.pide<ResumenSerie>({ tipo: 'abre', contenedor, volumen, carpeta }, avanza);
  }

  /** Los tres cortes por un punto del marco del CBCT, o `null` si se pidió otro entre medias. */
  corta(centro: Vec3, avanza: Avance) {
    return this.pide<TresCortes | null>({ tipo: 'corta', centro }, avanza);
  }

  dispose(): void {
    this.worker.terminate();
    this.esperan.clear();
  }

  private pide<T>(que: SinId<Peticion>, avanza: Avance): Promise<T> {
    const id = ++this.ultima;
    return new Promise((bien, mal) => {
      this.esperan.set(id, { avanza, bien: bien as (r: unknown) => void, mal });
      this.worker.postMessage({ ...que, id } satisfies Peticion);
    });
  }
}

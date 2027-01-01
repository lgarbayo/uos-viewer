/** Cómo se llama una vista guardada en el idioma de la interfaz. */

import type { VistaJSON } from '../Caso';
import type { Idioma } from './idioma';

const es = {
  oclusal: 'Oclusal',
  frontal: 'Frontal',
  vestibular_derecha: 'Vestibular derecha',
  vestibular_izquierda: 'Vestibular izquierda',
  pieza: (fdi: string) => `Pieza ${fdi}`,
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    oclusal: 'Occlusal',
    frontal: 'Frontal',
    vestibular_derecha: 'Right buccal',
    vestibular_izquierda: 'Left buccal',
    pieza: (fdi) => `Tooth ${fdi}`,
  },
};

/** Los ids del convenio del spec (§7), y lo que lleven detrás. */
const CONVENIO = /^view\.(?:(oclusal|frontal|vestibular_derecha|vestibular_izquierda)|pieza_(\d\d))(?:_(.+))?$/;

/**
 * Los ids del convenio dicen qué enseña la vista, así que se puede nombrar en los dos idiomas. De
 * cualquier otra sólo se sabe la etiqueta que le puso quien la guardó, y va tal cual.
 *
 * En un contenedor con dos visitas los ids no se pueden repetir: `view.oclusal_v2` es la oclusal de `v2`.
 */
export function nombreDeVista({ id, label, visit }: VistaJSON, idioma: Idioma): string {
  const t = TEXTOS[idioma];
  const [, cual, fdi, detras] = CONVENIO.exec(id) ?? [];
  if (detras !== undefined && detras !== visit) return label;
  return cual ? t[cual as Exclude<keyof typeof es, 'pieza'>] : fdi ? t.pieza(fdi) : label;
}

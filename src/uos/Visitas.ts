/**
 * Las visitas de un contenedor, y si dos contenedores dicen ser del mismo paciente.
 *
 * Aquí sólo se lee lo que declaran. Ni se calcula cuánto tiempo hay entre dos visitas ni qué ha
 * cambiado de una a otra: este visor las enseña, y nada más.
 */

import type { Manifiesto, Visita } from './Manifest';

/**
 * De la más antigua a la más reciente. Las fechas son ISO, así que se ordenan como texto, y eso
 * vale también para las que sólo traen el año. A igual fecha, en el orden en que vengan.
 */
export const porFecha = (a: Visita, b: Visita): number =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : 0;

/** Todas las visitas, por fecha. */
export const visitasDe = (m: Manifiesto): Visita[] => [...m.visits ?? []].sort(porFecha);

/** Las que traen alguna capa que dibujar. Una visita puede ser sólo unas fotos o un informe. */
export const visitasConModelo = (m: Manifiesto): Visita[] => visitasDe(m).filter((v) =>
  m.assets.some((a) => a.visit === v.id && a.kind === 'mesh_gs_scene' && !a.external));

/**
 * Si los dos `subject` nombran a la misma persona.
 *
 * ⚠️ **Es lo que DECLARAN, no una prueba.** Que coincidan los seudónimos no demuestra nada si los
 * puso quien quiso, y que no coincidan tampoco demuestra que sean dos personas: cada emisor pone
 * los suyos. Lo que sí impide es dar por el mismo paciente a dos que nadie ha dicho que lo sean.
 */
export function mismoSujeto(a: Manifiesto, b: Manifiesto): boolean {
  const x = a.subject, y = b.subject;
  if (!x?.pseudonym || x.pseudonym !== y?.pseudonym) return false;
  return !x.fhir_patient || !y.fhir_patient || x.fhir_patient === y.fhir_patient;
}

/** Si el emisor desplazó las fechas al quitar la identidad: entonces no son las de verdad. */
export const fechasDesplazadas = (m: Manifiesto): boolean =>
  !!m.deidentification?.date_shift_days
  || m.deidentification?.options?.includes('RetainLongitudinalTemporalInformationModifiedDates') === true;

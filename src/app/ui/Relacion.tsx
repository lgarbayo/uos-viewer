/**
 * Qué relación hay entre las dos visitas que se ven: si sus marcos están unidos y si los dos
 * contenedores dicen ser del mismo paciente.
 *
 * ⚠️ **Va siempre a la vista y no se puede cerrar.** Dos arcadas parecidas, una al lado de otra y
 * girando a la vez, se leen como alineadas y del mismo paciente. Cuando no consta, hay que decirlo
 * donde se está mirando.
 */

import { mismoSujeto } from '../../uos/Visitas';
import type { Caso } from '../Caso';
import type { Colocacion } from '../Marcos';
import { useIdioma, type Idioma } from './idioma';
import { Registros } from './Registros';

const es = {
  otroPaciente: (a: string, b: string) => <><b>No consta que sean del mismo paciente:</b> un
    contenedor declara el seudónimo <code>{a}</code> y el otro <code>{b}</code>.</>,
  mismoSeudonimo: `Los dos contenedores declaran el mismo seudónimo, y el visor no puede comprobar
    más: asegúrate de que son del mismo paciente.`,
  sinUnir: 'Las visitas no están alineadas:',
  sinUnirFicheros: 'son dos contenedores, y ninguno dice cómo se coloca respecto al otro.',
  sinUnirVisitas: 'ninguna registración declarada une sus marcos.',
  sinUnirMarco: `declaran el mismo marco, y dos escaneos de visitas distintas no lo comparten. Falta la
    registración entre ellos.`,
  soloVista: `Las dos se ven desde la misma vista guardada y giran a la vez, pero el mismo punto de
    la pantalla no es el mismo punto de la boca.`,
  sinVista: `No guardan ninguna vista en común: cada una sale encuadrada por su cuenta y giran a la vez
    desde ahí.`,
  unidas: 'Alineadas con',
  provisional: 'provisional',
  sinVerificar: 'sin verificar por una persona',
  verificada: 'verificada',
  soloEnsena: 'El visor no calcula qué ha cambiado entre ellas.',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    otroPaciente: (a, b) => <><b>Nothing says they belong to the same patient:</b> one container
      declares the pseudonym <code>{a}</code> and the other <code>{b}</code>.</>,
    mismoSeudonimo: `Both containers declare the same pseudonym, and the viewer cannot check any
      further: make sure they belong to the same patient.`,
    sinUnir: 'The visits are not aligned:',
    sinUnirFicheros: 'they are two containers, and neither says how it sits relative to the other.',
    sinUnirVisitas: 'no declared registration joins their frames.',
    sinUnirMarco: `they declare the same frame, and two scans from different visits do not share one. The
      registration between them is missing.`,
    soloVista: `Both are shown from the same saved view and turn together, but the same point on the
      screen is not the same point in the mouth.`,
    sinVista: `They have no saved view in common: each one is framed on its own, and they turn together
      from there.`,
    unidas: 'Aligned with',
    provisional: 'provisional',
    sinVerificar: 'not verified by a person',
    verificada: 'verified',
    soloEnsena: 'The viewer does not compute what has changed between them.',
  },
};

export function Relacion({ a, b, union, conVista }: {
  a: Caso; b: Caso;
  /** Cómo se lleva el marco de una al de la otra, o `null` si nadie lo ha declarado. */
  union: Colocacion | null;
  /** Hay alguna vista que guardan las dos. */
  conVista: boolean;
}) {
  const t = TEXTOS[useIdioma()];
  const dosFicheros = a.uos !== b.uos;
  const porque = dosFicheros ? t.sinUnirFicheros
    : a.marcos.origen === b.marcos.origen ? t.sinUnirMarco : t.sinUnirVisitas;
  return (
    <p className="relacion">
      {dosFicheros && (mismoSujeto(a.manifiesto, b.manifiesto)
        ? <span>{t.mismoSeudonimo} </span>
        : <span className="error">{t.otroPaciente(a.manifiesto.subject?.pseudonym ?? '—',
          b.manifiesto.subject?.pseudonym ?? '—')} </span>)}
      {union === null
        ? <span className="aviso"><b>{t.sinUnir}</b> {porque} {conVista ? t.soloVista : t.sinVista} </span>
        : <span>{t.unidas} <Registros de={union} /> · {union.provisional
          ? <span className="prov">{t.provisional}</span>
          : union.sinVerificar ? <span className="aviso">{t.sinVerificar}</span> : t.verificada}. </span>}
      <span className="nota">{t.soloEnsena}</span>
    </p>
  );
}

/** Qué visita es la de un lado, y qué se puede hacer con ella: cambiarla, dejarla sola o traer otra. */

import type { Visita } from '../../uos/Manifest';
import { fechasDesplazadas } from '../../uos/Visitas';
import type { Abierto } from '../Caso';
import { fecha, useIdioma, type Idioma } from './idioma';

const es = {
  visita: 'Visita',
  sinFecha: 'sin fecha',
  desplazada: 'fecha desplazada',
  desplazadaPorque: 'El emisor movió las fechas al quitar la identidad: no es la de verdad.',
  dos: 'ver dos visitas',
  sola: 'ver sólo ésta',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    visita: 'Visit',
    sinFecha: 'no date',
    desplazada: 'shifted date',
    desplazadaPorque: 'The emitter moved the dates when removing the identity: this is not the real one.',
    dos: 'show two visits',
    sola: 'show only this one',
  },
};

interface Props {
  readonly abierto: Abierto;
  /** Las que se pueden poner en este lado, con la suya. */
  readonly elegibles: readonly Visita[];
  /** El otro lado es otro fichero: hay que decir de cuál es éste. */
  readonly conCaso: boolean;
  readonly alCambiar: (v: Visita) => void;
  /** Trae otra visita al lado. Falta si ya hay dos o si el contenedor no tiene más. */
  readonly alDoblar?: (() => void) | undefined;
  /** Deja sólo ésta. Falta si ya está sola. */
  readonly alQuedarse?: (() => void) | undefined;
}

export function CabeceraVisita({
  abierto: { uos, visita }, elegibles, conCaso, alCambiar, alDoblar, alQuedarse,
}: Props) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];
  const m = uos.manifiesto;
  const cuando = (v: Visita): string => (v.date ? fecha(idioma, v.date) : t.sinFecha);
  return (
    <div className="visita">
      {elegibles.length > 1 && visita
        ? <select aria-label={t.visita} value={visita.id}
          onChange={(e) => alCambiar(elegibles.find((v) => v.id === e.target.value)!)}>
          {elegibles.map((v) => (
            <option key={v.id} value={v.id}>{cuando(v)}{v.label && ` · ${v.label}`}</option>
          ))}
        </select>
        : <span><b>{visita ? cuando(visita) : t.sinFecha}</b>{visita?.label && ` · ${visita.label}`}</span>}
      {fechasDesplazadas(m) && <span className="sinver" title={t.desplazadaPorque}>{t.desplazada}</span>}
      {conCaso && <>
        <span className="caso" title={m.case_id}>{m.case_id}</span>
        <span className={`phi phi-${m.phi_state}`}>{m.phi_state}</span>
      </>}
      {alDoblar && <button className="guardar" onClick={alDoblar}>{t.dos}</button>}
      {alQuedarse && <button className="guardar" onClick={alQuedarse}>{t.sola}</button>}
    </div>
  );
}

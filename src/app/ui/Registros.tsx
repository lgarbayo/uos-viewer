import type { Colocacion } from '../Marcos';
import { numero, useIdioma } from './idioma';

/** Con qué registraciones se colocó algo, y el residuo que declara cada una. */
export function Registros({ de }: { de: Colocacion }) {
  const idioma = useIdioma();
  return <>{de.pasos.map(({ registro: r }, i) => (
    <span key={r.id}>{i > 0 && ' + '}<code>{r.id}</code>
      {r.rms_error_mm != null && ` · rms ${numero(idioma, r.rms_error_mm, 2)} mm`}</span>
  ))}</>;
}

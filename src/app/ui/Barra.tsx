/**
 * La barra superior lleva SOLO lo que identifica el contenedor abierto: caso, estado PHI,
 * versión del formato y quién lo generó. Es lo único que un clínico necesita ver
 * permanentemente; todo lo demás se pide y se cierra. Con dos contenedores, cada uno se
 * identifica en su lado.
 */

import type { ReactNode } from 'react';

import type { Manifiesto } from '../../uos/Manifest';
import { visitasDe } from '../../uos/Visitas';
import { useIdioma, type Idioma } from './idioma';

interface Props {
  readonly manifiesto: Manifiesto | null;
  /** Uno, o dos para verlos lado a lado. */
  readonly alAbrir: (f: readonly File[]) => void;
  /** Pone otro contenedor al lado del que ya se ve. Falta si no hay ninguno, o si ya hay dos. */
  readonly alComparar?: ((f: File) => void) | undefined;
  /** Lo que va a la derecha del botón de abrir (el interruptor de tema). */
  readonly extremo?: ReactNode;
}

const es = {
  marco: 'marco',
  visitas: 'visitas',
  abrir: 'abrir',
  comparar: 'poner otro al lado',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    marco: 'frame',
    visitas: 'visits',
    abrir: 'open',
    comparar: 'put another beside it',
  },
};

export function Barra({ manifiesto: m, alAbrir, alComparar, extremo }: Props) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];
  return (
    <header id="barra">
      <div id="marca">uos<span>-viewer</span></div>
      <div id="identidad">
        {m && (
          <>
            <span className="caso" title={m.case_id}>{m.case_id}</span>
            <span className={`phi phi-${m.phi_state}`}>{m.phi_state}</span>
            <span className="campo">uos <b>{m.uos_version}</b></span>
            <span className="campo">{m.generator['name'] ?? '—'} <b>{m.generator['version'] ?? ''}</b></span>
            <span className="campo">{t.marco} <b>{m.canonical_frame.id}</b> ({m.canonical_frame.units})</span>
            <span className="campo">{t.visitas} <b>{visitasDe(m).map((v) => v.id).join(', ') || '—'}</b></span>
          </>
        )}
      </div>
      {alComparar && (
        <label className="boton otro">
          {t.comparar}
          <Fichero alElegir={([f]) => alComparar(f!)} />
        </label>
      )}
      <label className="boton">
        {t.abrir} <code>.uos</code>
        <Fichero varios alElegir={alAbrir} />
      </label>
      {extremo}
    </header>
  );
}

function Fichero({ varios, alElegir }: { varios?: boolean; alElegir: (f: readonly File[]) => void }) {
  return (
    <input type="file" accept=".uos" multiple={varios} hidden onChange={(e) => {
      const ficheros = [...e.target.files ?? []];
      // Para que volver a elegir EL MISMO fichero dispare `change` otra vez.
      e.target.value = '';
      if (ficheros.length) alElegir(ficheros);
    }} />
  );
}

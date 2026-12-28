/** La esquina «Clínico»: medidas globales del informe y motivos de la revisión humana. */

import type { ReactNode } from 'react';

import type { CapaClinica, Medida } from '../../uos/Clinico';
import type { InferenciaClinica } from '../../uos/Inferencia';
import { useIdioma, type Idioma } from './idioma';

const es = {
  medidas: 'Medidas globales',
  sinMedidas: 'el informe no trae medidas globales',
  // `out_of_range` de la medida: fuera del rango normal, no un recurso externo.
  fuera: 'fuera',
  extension: 'extensión del formato, no de su núcleo',
  capa: 'Layer',
  propuestas: 'Propuestas por un modelo, no transcritas del informe',
  modelo: 'modelo',
  noDeclarado: 'no declarado',
  sinResolver: 'el emisor no identifica de qué documento salen',
  revision: 'Revisión humana',
  motivos: (n: ReactNode) => <>{n} motivo(s)</>,
  ninguno: 'ninguno: nada de este contenedor pide revisión',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    medidas: 'Global measurements',
    sinMedidas: 'the report carries no global measurements',
    fuera: 'out of range',
    extension: 'extension of the format, not part of its core',
    capa: 'Layer',
    propuestas: 'Proposed by a model, not transcribed from the report',
    modelo: 'model',
    noDeclarado: 'not declared',
    sinResolver: 'the emitter does not identify which document they come from',
    revision: 'Human review',
    motivos: (n) => <>{n} reason(s)</>,
    ninguno: 'none: nothing in this container asks for review',
  },
};

function Medidas({ medidas }: { medidas: readonly Medida[] }) {
  const t = TEXTOS[useIdioma()];
  return medidas.map((x, i) => (
    <li key={i} className={x.out_of_range ? 'fuera' : ''}>{x.name}{' '}
      {x.side && <span className="b">{x.side}</span>}{' '}
      <b>{x.value}{x.unit}</b>{' '}
      <span className="b">{x.normal_min ?? '—'}–{x.normal_max ?? '—'}</span>{' '}
      {x.out_of_range && <span className="l3">{t.fuera}</span>}
    </li>
  ));
}

/** `clinico` puede faltar: un caso puede traer sólo valores que propuso un modelo. */
export function PanelClinico({ clinico, inferencias }: {
  clinico: CapaClinica | null; inferencias: readonly InferenciaClinica[];
}) {
  const t = TEXTOS[useIdioma()];
  const medidas = clinico?.measurements ?? [];
  const motivos = clinico?.review.reasons ?? [];
  return (
    <div className="cols cols-2">
      <div className="bloque">
        <h3>{t.medidas} · <span className="n">{medidas.length}</span></h3>
        <div className="desliza">
          <ul className="medidas">
            {medidas.length === 0 && <li className="nota">{t.sinMedidas}</li>}
            <Medidas medidas={medidas} />
          </ul>
          {inferencias.filter((x) => x.medidas.length > 0).map((x) => (
            <div key={x.id} className="inferida">
              <p className="nota"><span className="l3">{t.capa} {x.capa}</span> {t.propuestas}</p>
              <ul className="medidas"><Medidas medidas={x.medidas} /></ul>
              <p className="nota">{t.modelo} {x.modelo ?? <span className="sinver">{t.noDeclarado}</span>}
                {x.sinResolver && <> · <span className="sinver">{t.sinResolver}</span></>}</p>
            </div>
          ))}
          {clinico && (
            <p className="nota">{clinico.schema} — {t.extension} ·{' '}
              {t.capa} {clinico.regulatory.layer} · {clinico.vocabulary}</p>
          )}
        </div>
      </div>
      <div className="bloque">
        <h3>{t.revision} · {t.motivos(<span className="n">{motivos.length}</span>)}</h3>
        <div className="desliza">
          <ul className="gate">
            {motivos.length === 0
              && <li className="nota">{t.ninguno}</li>}
            {motivos.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        </div>
      </div>
    </div>
  );
}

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
  error: { precision: 'Error de precisión', accuracy: 'Error de exactitud' },
  queEsElError: {
    precision: 'Es cuánto cambia el número al medirlo de otra forma. No dice si es correcto.',
    accuracy: 'Es cuánto se aparta el número de una medida de referencia independiente.',
  },
  errorSinConocer: 'se intentó calcular y no se conoce, que no es lo mismo que cero',
  comoSeCalculo: 'Cómo se calculó:',
  porQueNoSeConoce: 'Por qué no se conoce:',
  errorRaro: 'Trae un error escrito de una forma que este visor no entiende.',
  sinError: 'Donde no se dice el error, nadie lo ha declarado. No quiere decir que sea cero.',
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
    error: { precision: 'Precision error', accuracy: 'Accuracy error' },
    queEsElError: {
      precision: 'It is how much the number changes when measured another way. It does not say whether it is right.',
      accuracy: 'It is how far the number is from an independent reference measurement.',
    },
    errorSinConocer: 'someone tried to work it out and it is not known, which is not the same as zero',
    comoSeCalculo: 'How it was worked out:',
    porQueNoSeConoce: 'Why it is not known:',
    errorRaro: 'It carries an error written in a way this viewer does not understand.',
    sinError: 'Where no error is given, nobody has declared it. That does not mean it is zero.',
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

/** ⚠️ Siempre con su clase: un `±0.4` a secas parecería decir que el valor es correcto. */
function ErrorDeMedida({ medida: { error, unit } }: { medida: Medida }) {
  const t = TEXTOS[useIdioma()];
  if (error === undefined) return null;
  if (error === null) return <p className="nota sinver">{t.errorRaro}</p>;
  const { kind, value, method } = error;
  return (
    <p className="nota">{t.error[kind]}: {value === null ? t.errorSinConocer : <>{value}{unit}</>}.{' '}
      {t.queEsElError[kind]}
      {method && <> {value === null ? t.porQueNoSeConoce : t.comoSeCalculo} <q><bdi>{method}</bdi></q></>}</p>
  );
}

function Medidas({ medidas }: { medidas: readonly Medida[] }) {
  const t = TEXTOS[useIdioma()];
  return medidas.map((x, i) => (
    <li key={i} className={x.out_of_range ? 'fuera' : ''}>{x.name}{' '}
      {x.side && <span className="b">{x.side}</span>}{' '}
      <b>{x.value}{x.unit}</b>{' '}
      <span className="b">{x.normal_min ?? '—'}–{x.normal_max ?? '—'}</span>{' '}
      {x.out_of_range && <span className="l3">{t.fuera}</span>}
      <ErrorDeMedida medida={x} />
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
  const todas = [...medidas, ...inferencias.flatMap((x) => x.medidas)];
  const unasSiYOtrasNo = new Set(todas.map((x) => x.error === undefined)).size > 1;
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
          {unasSiYOtrasNo && <p className="nota">{t.sinError}</p>}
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

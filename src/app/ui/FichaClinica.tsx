/**
 * Lo que dice el informe de UNA pieza: cada valor, con de dónde sale pegado a él.
 *
 * Lo que trae el contenedor —agente, nota del emisor, espacio de color— va tal cual, sin traducir. De un
 * hallazgo se lee su nombre, con el código al pasar por encima.
 */

import type { ReactNode } from 'react';

import { aCss, type ColorCorona, type DetalleValor, type Pieza } from '../../uos/Clinico';
import type { Asset } from '../../uos/Manifest';
import { Confianza, DeDondeSale, Huella, TEXTOS_ORIGEN } from './DeDondeSale';
import { nombreDeHallazgo } from './hallazgos';
import { numero, useIdioma, type Idioma } from './idioma';

const es = {
  pieza: (fdi: number) => `Pieza ${fdi}`,
  raices: 'raíces',
  conductos: 'conductos',
  hallazgos: 'hallazgos',
  otro: 'otro valor',
  cervical: 'cervical',
  medio: 'medio',
  incisal: 'incisal',
  noMenciona: 'el informe no menciona esta pieza',
  noEncontrada: 'la segmentación no la encontró',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    pieza: (fdi) => `Tooth ${fdi}`,
    raices: 'roots',
    conductos: 'canals',
    hallazgos: 'findings',
    otro: 'another value',
    cervical: 'cervical',
    medio: 'middle',
    incisal: 'incisal',
    noMenciona: 'the report does not mention this tooth',
    noEncontrada: 'the segmentation did not find it',
  },
};

interface Props {
  readonly fdi: number;
  readonly pieza: Pieza | undefined;
  readonly segmentada: boolean;
  /** Los del manifiesto: por su huella se sabe de qué original sale cada valor. */
  readonly assets: readonly Asset[];
}

/** Un valor tal como vino. El que no es un número ni un texto, en JSON. */
const talCual = (v: unknown): string => typeof v === 'object' ? JSON.stringify(v) : String(v ?? '—');

/**
 * Los valores de una pieza, sin título: los pinta igual la transcripción del informe y lo que
 * propuso un modelo (`Ficha`), que van en bloques distintos. `assets`: los del manifiesto.
 */
export function FilasClinicas({ pieza: p, assets }: { pieza: Pieza | undefined; assets: readonly Asset[] }) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];
  if (!p) return null;
  const details = p.details ?? [];
  const con = (valor: unknown, detalle: DetalleValor | undefined, dicho: ReactNode = talCual(valor)): ReactNode =>
    detalle ? <DeDondeSale detalle={detalle} assets={assets}>{dicho}</DeDondeSale> : dicho;
  const hallazgo = (f: unknown, detalle: DetalleValor | undefined): ReactNode =>
    con(f, detalle, <span title={talCual(f)}>{nombreDeHallazgo(talCual(f), idioma)}</span>);

  const filas: [clave: string, nombre: string, dicho: ReactNode][] = [];
  for (const [field, nombre] of [['ph', 'pH'], ['n_roots', t.raices], ['n_canals', t.conductos]] as const) {
    const suyos = details.filter((d) => d.field === field);
    // El que se enseña es el último de los que no son alternativa, como lo elige `leeClinico`.
    const elegido = suyos.filter((d) => !d.alternative && (p[field] === undefined || d.value === p[field])).at(-1);
    if (p[field] !== undefined || elegido) filas.push([field, nombre, con(p[field] ?? elegido?.value, elegido)]);
    suyos.filter((d) => d !== elegido)
      .forEach((d, i) => filas.push([`${field}-${i}`, `${nombre} · ${t.otro}`, con(d.value, d)]));
  }
  // Cada hallazgo, con lo suyo. Los de antes son sólo su nombre.
  const sueltos = details.filter((d) => d.field === 'hallazgo');
  const hallazgos = p.findings.map((f) => {
    const i = sueltos.findIndex((d) => d.value === f);
    return [f, i < 0 ? undefined : sueltos.splice(i, 1)[0]] as const;
  });
  if (hallazgos.length + sueltos.length) {
    filas.push(['findings', t.hallazgos, <ul>{[...hallazgos, ...sueltos.map((d) => [d.value, d] as const)]
      .map(([f, d], i) => <li key={i}>{hallazgo(f, d)}</li>)}</ul>]);
  }
  const delColor = details.filter((d) => d.field === 'color').at(-1);
  if (delColor && !p.color) filas.push(['color', 'color', con(delColor.value, delColor)]);
  return (
    <>
      {filas.length > 0 && (
        <dl className="ficha">
          {filas.map(([k, dt, dd]) => [<dt key={`${k}-t`}>{dt}</dt>, <dd key={`${k}-d`}>{dd}</dd>])}
        </dl>
      )}
      {p.color && <BloqueColor c={p.color} idioma={idioma}>
        {delColor && <DeDondeSale detalle={delColor} assets={assets} />}</BloqueColor>}
    </>
  );
}

/**
 * ⚠️ **Un diente segmentado puede no tener informe, y al revés**: se dice cuál de los dos
 * falta, en vez de taparlo con un «sin datos» genérico.
 */
export function FichaClinica({ fdi, pieza: p, segmentada, assets }: Props) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];

  const huecos: string[] = [];
  if (!p) huecos.push(t.noMenciona);
  if (!segmentada) huecos.push(t.noEncontrada);

  return (
    <>
      <h4>{t.pieza(fdi)}</h4>
      <FilasClinicas pieza={p} assets={assets} />
      {/* Los contenedores de antes lo dicen una vez, para todo lo del diente. */}
      {p?.confidence !== undefined && (
        <p className="nota">{p.agent ?? '—'} · {TEXTOS_ORIGEN[idioma].confianza}: <Confianza valor={p.confidence} /></p>
      )}
      {huecos.map((h) => <p key={h} className="hueco">{h}</p>)}
    </>
  );
}

/**
 * Los tres tercios con su muestra, su L*a*b* y lo que el color NO es.
 *
 * ⚠️ La nota del emisor se enseña entera, sin resumir ni traducir: es lo que el contenedor
 * afirma sobre su propio color medido. La muestra va AL LADO del número, nunca en su lugar.
 */
function BloqueColor({ c, idioma, children }: { c: ColorCorona; idioma: Idioma; children?: ReactNode }) {
  const t = TEXTOS[idioma];
  const tercios: readonly [string, string, readonly [number, number, number]][] = [
    ['cervical', t.cervical, c.cervical],
    ['middle', t.medio, c.middle],
    ['incisal', t.incisal, c.incisal],
  ];
  return (
    <div className="color">
      <ul className="tonos">
        {tercios.map(([k, nombre, lab]) => (
          <li key={k}>
            <span className="muestra" style={{ background: aCss(lab) }} />
            <span className="tercio">{nombre}</span>
            <span className="lab">L* {lab[0].toFixed(1)} a* {lab[1].toFixed(1)} b* {lab[2].toFixed(1)}</span>
          </li>
        ))}
      </ul>
      <p className="nota">{c.space} · {numero(idioma, c.n_pixels)} px · <Huella de={c.from_photo} /></p>
      <p className="nota">⚠️ {c.note}</p>
      {children}
    </div>
  );
}

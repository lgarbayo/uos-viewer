/**
 * De dónde sale un valor clínico, en palabras y pegado a él: de qué documento, quién lo leyó, qué es, cuánto se
 * fía de que sea de ese diente y de qué día es.
 *
 * ⚠️ **Lo que no viene se dice que no consta, y lo que el visor no conoce sale tal cual.** Callarlo parecería
 * que no lo hay.
 */

import type { ReactNode } from 'react';

import type { DetalleValor } from '../../uos/Clinico';
import { RUTA_FICHA } from '../../uos/FichaCaso';
import type { Asset } from '../../uos/Manifest';
import { opcionDe } from './DatosFicha';
import { fecha, numero, useIdioma, type Idioma } from './idioma';

/** Entre una cosa y otra. Con espacio fijo: el punto no empieza una línea. */
const Y = '\u00a0· ';

/** Por debajo de esto, el emisor pide que lo revise una persona. */
const UMBRAL_CONFIANZA = 0.7;

const es = {
  deDondeSale: 'de dónde sale',
  noConsta: 'no consta',
  fuente: 'Sale de',
  quien: 'Lo leyó o calculó',
  que: 'Qué es',
  confianza: 'Cuánto se fía de que sea de este diente',
  de1: (n: string) => `${n} de 1`,
  bajoUmbral: 'por debajo de 0,7: hay que revisarlo',
  dia: 'De qué día es',
  eleccion: 'Por qué este valor',
  elUltimo: 'hay más de uno: se enseña el último leído, y nadie lo ha revisado',
  version: (v: string) => `versión ${v}`,
  sinVersion: 'su versión no consta',
  porRegla: 'con una regla fija',
  porModelo: 'con un modelo',
  sinModo: 'no consta si con una regla o con un modelo',
  copiado: 'copiado de un documento',
  calculado: 'calculado por un programa',
  conUnModelo: 'calculado por un programa con lo que dijo un modelo',
  propuesto: 'propuesto por un modelo',
  capa: (n: number) => `Capa ${n}`,
  sinCapa: 'su Capa no consta',
  flash: 'Luz del flash que se le ha descontado, por canal',
  informe: 'el informe',
  foto: 'una foto',
  imagen: 'una imagen',
  cbct: 'el CBCT',
  escaneo: 'el escaneo',
  ficha: 'la ficha del caso',
  numeros: 'los números de diente que puso un modelo',
  documento: 'un documento',
  ajeno: 'un original que el caso no declara',
};

export const TEXTOS_ORIGEN: Record<Idioma, typeof es> = {
  es,
  en: {
    deDondeSale: 'where it comes from',
    noConsta: 'not on record',
    fuente: 'Comes from',
    quien: 'Read or computed by',
    que: 'What it is',
    confianza: 'How sure it is that it belongs to this tooth',
    de1: (n) => `${n} out of 1`,
    bajoUmbral: 'below 0.7: it needs review',
    dia: 'Date',
    eleccion: 'Why this value',
    elUltimo: 'there is more than one: the last one read is shown, and nobody has reviewed it',
    version: (v) => `version ${v}`,
    sinVersion: 'its version is not on record',
    porRegla: 'by a fixed rule',
    porModelo: 'by a model',
    sinModo: 'whether by a rule or a model is not on record',
    copiado: 'copied from a document',
    calculado: 'computed by a program',
    conUnModelo: 'computed by a program from what a model said',
    propuesto: 'proposed by a model',
    capa: (n) => `Layer ${n}`,
    sinCapa: 'its Layer is not on record',
    flash: 'Flash light removed from it, per channel',
    informe: 'the report',
    foto: 'a photograph',
    imagen: 'an image',
    cbct: 'the CBCT',
    escaneo: 'the scan',
    ficha: 'the dental record',
    numeros: 'the tooth numbers a model gave',
    documento: 'a document',
    ajeno: 'an original the case does not declare',
  },
};

/** Cuánto se fía de que algo sea de ese diente. ⚠️ No es cuánto se fía del valor. */
export function Confianza({ valor }: { valor: number }) {
  const idioma = useIdioma(), t = TEXTOS_ORIGEN[idioma];
  return <>{t.de1(numero(idioma, valor, 2))}
    {valor < UMBRAL_CONFIANZA && <>{Y}<span className="sinver">{t.bajoUmbral}</span></>}</>;
}

/** Una referencia. De una huella, su principio; la entera, al pasar por encima. */
export function Huella({ de }: { de: string }) {
  return /^sha256:[0-9a-f]{13,}$/.test(de) ? <code title={de}>{de.slice(0, 19)}…</code> : <code>{de}</code>;
}

/** Qué es el original, para quien lo lee. */
function original(a: Asset | undefined, idioma: Idioma): string {
  const t = TEXTOS_ORIGEN[idioma], tipo = a?.projection?.type;
  if (!a) return t.ajeno;
  if (a.kind === 'image2d') return tipo?.includes('photo') ? t.foto : t.imagen + (tipo ? ` (${opcionDe('image_kind', tipo, idioma)})` : '');
  if (a.kind === 'volume') return t.cbct;
  if (a.kind === 'derived_seg') return t.numeros;
  if (a.media_type.startsWith('model/')) return t.escaneo;
  if (a.uri === RUTA_FICHA) return t.ficha;
  return a.kind === 'document' && a.media_type !== 'application/json' ? t.informe : t.documento;
}

/** Un original: qué es, con qué id va en el manifiesto y el principio de su huella. */
function Original({ de, assets }: { de: string; assets: readonly Asset[] }) {
  const a = assets.find((x) => x.id === de || `sha256:${x.sha256}` === de);
  return <>{original(a, useIdioma())}{a && a.id !== de && <>{Y}<code>{a.id}</code></>}{Y}<Huella de={de} /></>;
}

interface Props {
  readonly detalle: DetalleValor;
  /** Los del manifiesto: por su huella se sabe cuál es el original. */
  readonly assets: readonly Asset[];
  /** El valor del que se habla, que va delante. */
  readonly children?: ReactNode;
}

const esTexto = (x: unknown): x is string => typeof x === 'string' && x !== '';
const esNumero = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const sonTextos = (x: unknown): x is string[] => Array.isArray(x) && x.every(esTexto);

export function DeDondeSale({ detalle: { provenance, value }, assets, children }: Props) {
  const idioma = useIdioma(), t = TEXTOS_ORIGEN[idioma];
  // Lo que se va entendiendo se quita de aquí, y lo que quede sale tal cual.
  const { value: _, alternatives: _otros, ...crudo }: Record<string, unknown> = provenance;
  const regulatory = crudo['regulatory'];
  if (regulatory !== null && typeof regulatory === 'object') {
    delete crudo['regulatory'];
    for (const [k, v] of Object.entries(regulatory)) crudo[k === 'layer' ? 'layer' : `regulatory.${k}`] = v;
  }
  // Del color, lo que no se ve al lado de sus tonos.
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const { space, cervical, middle, incisal, from_photo, n_pixels, note, measured, ...resto } = value as Record<string, unknown>;
    Object.assign(crudo, resto, measured === true || measured === undefined ? {} : { measured });
  }
  const saca = <T,>(k: string, vale: (x: unknown) => x is T): T | undefined => {
    const v = crudo[k];
    if (v !== null && v !== undefined && v !== '' && !vale(v)) return undefined;
    delete crudo[k];
    return vale(v) ? v : undefined;
  };

  const fuentes = [...new Set([saca('source_ref', esTexto) ?? [], saca('source_refs', sonTextos) ?? [],
    saca('derived_from', sonTextos) ?? []].flat())];
  const [agente, version] = (saca('agent', esTexto) ?? '').split(/@(?=[^@]*$)/);
  const modo = saca('derivation', (x): x is 'deterministic' | 'inferred' => x === 'deterministic' || x === 'inferred');
  const capa = saca('layer', esNumero);
  const confianza = saca('confidence', esNumero), dia = saca('observed', esTexto);
  const eleccion = saca('selection', (x): x is string => x === 'last-observation-unreviewed');
  const flash = saca('illumination_slope', (x): x is number[] => Array.isArray(x) && x.every(esNumero));
  const que = modo === 'inferred' ? t.propuesto : capa === 1 ? t.copiado : capa === 2 ? t.calculado
    : capa === 3 ? modo ? t.conUnModelo : t.propuesto : t.noConsta;

  // Con el nombre que tiene cada cosa en el formato, para quien lo conozca: sale al pasar por encima.
  const filas: [clave: string, nombre: string, dicho: ReactNode][] = [
    ['source_ref', t.fuente, fuentes.length
      ? <ul>{fuentes.map((f) => <li key={f}><Original de={f} assets={assets} /></li>)}</ul> : t.noConsta],
    ['agent', t.quien, [...(agente ? [agente, version ? t.version(version) : t.sinVersion] : [t.noConsta]),
      modo ? modo === 'inferred' ? t.porModelo : t.porRegla : t.sinModo].join(Y)],
    ['regulatory', t.que, que + Y + (capa === undefined ? t.sinCapa : t.capa(capa))],
    ['confidence', t.confianza, confianza === undefined ? t.noConsta : <Confianza valor={confianza} />],
    ['observed', t.dia, dia ? fecha(idioma, dia) : t.noConsta],
  ];
  if (eleccion) filas.push(['selection', t.eleccion, t.elUltimo]);
  if (flash) filas.push(['illumination_slope', t.flash, flash.map((v) => numero(idioma, v, 2)).join(' · ')]);
  return (
    <details className="origen">
      <summary>{children}{children && ' '}<span>{t.deDondeSale}</span></summary>
      <dl>
        {filas.map(([k, nombre, dicho]) => <div key={k}><dt title={k}>{nombre}</dt><dd>{dicho}</dd></div>)}
        {Object.entries(crudo).map(([k, v]) => <div key={k}><dt><code>{k}</code></dt><dd>{JSON.stringify(v)}</dd></div>)}
      </dl>
    </details>
  );
}

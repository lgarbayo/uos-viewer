/**
 * La esquina «Ficha del caso»: para qué se envía, qué falta y lo que una persona escribió del caso.
 *
 * ⚠️ **El visor no calcula lo que falta: lo lee.** Lo apuntó quien escribió el fichero, y aquí se ordena
 * de lo más grave a lo menos. Que la lista esté vacía no quiere decir que el caso esté bien.
 *
 * ⚠️ **Un hueco no es un «no».** Al final de cada grupo salen, plegadas, las preguntas que nadie ha
 * contestado: sin ellas, lo que no aparece se leería como que no lo hay.
 */

import { Fragment, type ReactNode } from 'react';

import {
  CAMPOS, esDeOtraVisita, FUENTES, MOTIVOS, NOTAS, type Dato, type FichaLeida, type Hueco, type Motivo,
} from '../../uos/FichaCaso';
import type { Manifiesto } from '../../uos/Manifest';
import { visitasDe } from '../../uos/Visitas';
import { LeyendaEstados, Marca, nombreDe, nombreEn, opcionDe, PorEncargo, Sitios } from './DatosFicha';
import { fecha, useIdioma, type Idioma } from './idioma';

type Clase = 'block' | 'warn' | 'unchecked';

const es = {
  ficha: 'Ficha del caso',
  noSeEnsena: 'no se enseña',
  deOtraVisita: 'de otra visita',
  cuantos: (n: number) => n === 1 ? '1 dato' : `${n} datos`,
  bloquean: (n: number) => n === 1 ? ' · 1 hueco bloquea' : ` · ${n} huecos bloquean`,
  avisan: (n: number) => n === 1 ? ' · 1 aviso' : ` · ${n} avisos`,
  destinos: { treatment: 'tratamiento', lab_manufacturing: 'fabricación en el laboratorio',
    second_opinion: 'segunda opinión', research: 'investigación',
    model_training: 'entrenamiento de modelos' } as Record<string, string>,
  paraQue: 'El caso se envía para:',
  noLoDice: 'El contenedor no dice para qué se envía.',
  comprobada: (suyo: string) => `La ficha se comprobó para ${suyo}.`,
  otroDestino: (suyo: string, del: string) => <><b>Lo que falta se calculó para otro envío.</b> La ficha
    se comprobó para {suyo}, y el contenedor dice que se envía para {del}.</>,
  otraVisita: (cual: string) => `Esta ficha es de otra visita${cual && `: ${cual}`}.`,
  titulos: { block: 'Bloquea', warn: 'Avisa', unchecked: 'Sin comprobar' } satisfies Record<Clase, string>,
  quiereDecir: {
    block: 'Sin esto, el caso no se debería enviar.',
    warn: 'El caso se puede enviar, y quien lo recibe tiene que saberlo.',
    unchecked: 'No se sabe si falta algo, porque depende de una pregunta sin respuesta.',
  } satisfies Record<Clase, string>,
  falta: 'falta',
  faltaEn: 'no lo llevan:',
  o: ' o ',
  outdated: 'consta, pero es antiguo',
  unusual: 'conviene mirarlo',
  sinComprobar: (que: string) => que ? `no consta, y de eso depende si hace falta: ${que}` : 'no consta',
  loPide: 'Lo pide',
  nadaFalta: 'Quien escribió el caso no apuntó que falte nada para ese envío.',
  sinDestino: 'La ficha no dice para qué envío se comprobó, así que no se sabe si falta algo.',
  propuesta: 'Esta lista es una propuesta, y ningún dentista la ha revisado todavía.',
  soloHuecos: 'Encuentra huecos, no errores: lo que está escrito puede estar mal. La calculó el programa que '
    + 'escribió el caso. El visor sólo la enseña.',
  faltaDeElla: 'Falta de esta pieza:',
  datos: 'Lo que dice la ficha',
  personales: (n: number) => <><b>El fichero trae {n === 1 ? 'una anotación personal' : `${n} anotaciones
    personales`} del clínico, que no debería{n > 1 && 'n'} viajar.</b> No se enseña{n > 1 && 'n'}. Avisa a
    quien te envió el caso.</>,
  deModelo: (n: number) => <><b>{n === 1 ? 'Un dato lo propuso' : `${n} datos los propuso`} un modelo.</b> La
    ficha es sólo para lo que escribe una persona, así que no se enseña{n > 1 && 'n'}.</>,
  grupos: { 'The visit': 'La visita', Health: 'Salud', Habits: 'Hábitos', Teeth: 'Dientes',
    Implants: 'Implantes', 'Gum and bone': 'Encía y hueso', 'Pulp and root tip': 'Pulpa y ápice',
    Diagnosis: 'Diagnóstico', Treatment: 'Tratamientos', Bite: 'Mordida', 'Soft tissue': 'Mucosa',
    'Laboratory order': 'Encargo al laboratorio',
    'Request and images': 'Petición e imágenes' } as Record<string, string>,
  otros: 'Campos que este visor no conoce',
  enBlanco: (n: number) => n === 1 ? '1 pregunta más' : `${n} preguntas más`,
  sinNada: 'Nadie ha contestado a nada de:',
  rechazo: 'No se enseña ningún dato de esta ficha',
  // En español lo dice el lector, con las mismas palabras que en la lista de reparos.
  motivos: MOTIVOS,
  resto: 'El resto del caso se abre igual.',
  pideOtro: 'Pide a quien te lo envió que lo vuelva a exportar.',
  porHttps: 'Abre el visor por https y se podrá comprobar.',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    ficha: 'Dental record',
    noSeEnsena: 'not shown',
    deOtraVisita: 'of another visit',
    cuantos: (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`,
    bloquean: (n) => n === 1 ? ' · 1 gap blocks' : ` · ${n} gaps block`,
    avisan: (n) => n === 1 ? ' · 1 warning' : ` · ${n} warnings`,
    destinos: { treatment: 'treatment', lab_manufacturing: 'manufacturing in the laboratory',
      second_opinion: 'second opinion', research: 'research', model_training: 'model training' },
    paraQue: 'The case is sent for:',
    noLoDice: 'The container does not say what it is sent for.',
    comprobada: (suyo) => `The record was checked for ${suyo}.`,
    otroDestino: (suyo, del) => <><b>What is missing was worked out for another purpose.</b> The record was
      checked for {suyo}, and the container says that it is sent for {del}.</>,
    otraVisita: (cual) => `This record belongs to another visit${cual && `: ${cual}`}.`,
    titulos: { block: 'Blocks', warn: 'Warns', unchecked: 'Not checked' },
    quiereDecir: {
      block: 'Without this, the case should not be sent.',
      warn: 'The case can be sent, and whoever receives it has to know.',
      unchecked: 'It is not known whether something is missing: it depends on a question with no answer.',
    },
    falta: 'missing',
    faltaEn: 'not stated in:',
    o: ' or ',
    outdated: 'on record, but old',
    unusual: 'worth a look',
    sinComprobar: (que) => que ? `not on record, and whether this is needed depends on it: ${que}` : 'not on record',
    loPide: 'Asked for by',
    nadaFalta: 'Whoever wrote the case noted nothing missing for that purpose.',
    sinDestino: 'The record does not say for which purpose it was checked, so it is not known whether '
      + 'something is missing.',
    propuesta: 'This list is a proposal, and no dentist has reviewed it yet.',
    soloHuecos: 'It finds gaps, not mistakes: what is written can still be wrong. The software that wrote '
      + 'the case worked it out. The viewer only shows it.',
    faltaDeElla: 'Missing about this tooth:',
    datos: 'What the record says',
    personales: (n) => <><b>The file carries {n === 1 ? 'a private note' : `${n} private notes`} of the
      clinician, which should not travel.</b> {n === 1 ? 'It is' : 'They are'} not shown. Tell whoever sent
      you the case.</>,
    deModelo: (n) => <><b>{n === 1 ? 'One entry was' : `${n} entries were`} proposed by a model.</b> The
      record is only for what a person writes, so {n === 1 ? 'it is' : 'they are'} not shown.</>,
    grupos: {},
    otros: 'Fields this viewer does not know',
    enBlanco: (n) => n === 1 ? '1 more question' : `${n} more questions`,
    sinNada: 'Nobody has answered anything about:',
    rechazo: 'Nothing from this record is shown',
    motivos: {
      falta: 'The container says that it carries a record, and it is not inside.',
      huella: 'The file is not the one the container declares: it has changed or it is damaged.',
      sinComprobar: 'It could not be checked that the file is the one the container declares.',
      version: 'It is of a version of the record this viewer does not know.',
      forma: 'It does not have the shape the format asks for.',
      convenios: 'It does not carry the exact text of the conventions. The sign of the gum margin depends '
        + 'on it: with another text, the same number can mean the opposite.',
    } satisfies Record<Motivo, string>,
    resto: 'The rest of the case opens as usual.',
    pideOtro: 'Ask whoever sent it to export it again.',
    porHttps: 'Open the viewer over https and it can be checked.',
  },
};

/** Lo más grave primero. Lo que bloquea, bloquea aunque además no se haya podido comprobar. */
const CLASES: readonly Clase[] = ['block', 'warn', 'unchecked'];
const claseDe = (h: Hueco): Clase =>
  h.action === 'block' ? 'block' : h.state === 'unchecked' ? 'unchecked' : 'warn';

interface Props {
  readonly ficha: FichaLeida;
  readonly manifiesto: Manifiesto;
  /** La visita que se está viendo. */
  readonly visita: string | null;
}

/**
 * El botón de la esquina. La cuenta dice lo más grave: si algo bloquea, cuánto; y si no, los avisos. Los
 * de otra visita no se cuentan: junto a la fecha de ésta se leerían como suyos.
 */
export function EsquinaFicha({ ficha: f, manifiesto, visita, puesto, alPulsar }: Props & {
  readonly puesto: 'ar2' | 'ar3'; readonly alPulsar: () => void;
}) {
  const t = TEXTOS[useIdioma()];
  const deOtra = esDeOtraVisita(f, manifiesto, visita);
  const huecos = f.rechazo || deOtra ? [] : f.huecos;
  const bloquean = huecos.filter((h) => claseDe(h) === 'block').length;
  return (
    <button className={`dock ${puesto} de-ficha${f.rechazo || bloquean ? ' aviso-grave' : ''}`} onClick={alPulsar}>
      {t.ficha} <span className="cuenta">{f.rechazo ? t.noSeEnsena : deOtra ? t.deOtraVisita
        : <>{t.cuantos(f.datos.length)}
          {bloquean ? t.bloquean(bloquean) : huecos.length > 0 && t.avisan(huecos.length)}</>}</span>
    </button>
  );
}

export function PanelFichaCaso({ ficha: f, manifiesto: m, visita }: Props) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];
  const suya = visitasDe(m).find((v) => v.id === f.visita);
  const deOtra = esDeOtraVisita(f, m, visita) && (
    <p className="aviso-frontera">{t.otraVisita([suya?.date && fecha(idioma, suya.date), suya?.label]
      .filter(Boolean).join(' · '))}</p>);
  if (f.rechazo) {
    return (
      <div className="ficha-caso">
        {deOtra}
        <div className="huecos block">
          <h3>{t.rechazo}</h3>
          <p>{t.motivos[f.rechazo.motivo]}</p>
          {f.rechazo.detalle && <p className="nota" lang="es">{f.rechazo.detalle}</p>}
          <p>{t.resto} {f.rechazo.motivo === 'sinComprobar' ? t.porHttps : t.pideOtro}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="ficha-caso">
      {deOtra}
      {f.personales > 0 && <p className="huecos block">{t.personales(f.personales)}</p>}
      {f.deModelo > 0 && <p className="huecos block">{t.deModelo(f.deModelo)}</p>}
      <LoQueFalta huecos={f.huecos} suyo={f.destino}
        del={typeof m.purpose_of_use === 'string' ? m.purpose_of_use : null} />
      <h3>{t.datos}</h3>
      <LeyendaEstados />
      <Grupos datos={f.datos} />
    </div>
  );
}

/**
 * `suyo` es el destino para el que se comprobó la ficha; `del`, el que declara el contenedor.
 *
 * ⚠️ **Para qué se envía lo dice sólo el contenedor.** Si calla, puede ser porque el paciente no ha dado
 * su permiso para ese uso, y el de la ficha no se puede poner en su lugar.
 */
function LoQueFalta({ huecos, suyo, del }: {
  huecos: readonly Hueco[]; suyo: string | null; del: string | null;
}) {
  const t = TEXTOS[useIdioma()];
  const dice = (d: string): string => nombreEn(t.destinos, d);
  return (
    <section>
      <p className="destino">{del ? <>{t.paraQue} <b>{dice(del)}</b></>
        : <><b>{t.noLoDice}</b> {suyo && t.comprobada(dice(suyo))}</>}</p>
      {suyo && del && suyo !== del && <p className="huecos warn">{t.otroDestino(dice(suyo), dice(del))}</p>}
      {huecos.length === 0 ? <p>{suyo ? t.nadaFalta : t.sinDestino}</p> : (
        <div className="falta">
          {CLASES.map((clase) => {
            const suyos = huecos.filter((h) => claseDe(h) === clase);
            return suyos.length > 0 && (
              <div key={clase} className={`huecos ${clase}`}>
                <h3>{t.titulos[clase]} · <span className="n">{suyos.length}</span></h3>
                <p className="nota">{t.quiereDecir[clase]}</p>
                <ul>{suyos.map((h, i) => <li key={i}><FraseHueco hueco={h} /></li>)}</ul>
              </div>
            );
          })}
        </div>
      )}
      <p className="nota"><b>{t.propuesta}</b> {t.soloHuecos}</p>
    </section>
  );
}

/** Lo que falta de una pieza, para su tarjeta: cuánto pesa cada hueco, y que la lista es una propuesta. */
export function HuecosDePieza({ huecos, fdi }: { huecos: readonly Hueco[]; fdi: string }) {
  const t = TEXTOS[useIdioma()];
  return (
    <>
      <p className="nota">{t.faltaDeElla}</p>
      <ul>{CLASES.flatMap((clase) => huecos.filter((h) => claseDe(h) === clase).map((h, i) => (
        <li key={clase + i}><b className={`clase ${clase}`}>{t.titulos[clase]}</b> · <FraseHueco hueco={h} fdi={fdi} /></li>
      )))}</ul>
      <p className="nota">{t.propuesta}</p>
    </>
  );
}

/** Un hueco en una frase: qué falta, por qué no basta lo que hay, dónde y quién lo pide. */
function FraseHueco({ hueco: h, fdi }: { hueco: Hueco; fdi?: string }) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];
  const [primero = ''] = h.fields;
  const nombre = (field: string): string => nombreDe(field, idioma).split('; ')[0]!;
  // Con punto y coma: hay nombres que ya llevan una coma dentro.
  const nombres = (fields: readonly string[]): string => fields.map(nombre).join('; ');
  // De un atributo —la fecha, quién lo puso—, `values` son los datos que no lo llevan.
  const deAtributo = CAMPOS.get(primero)?.tipo === 'attribute';
  // Y de un campo, las opciones que faltan. `a|b` es que basta con una de las dos.
  const faltan = deAtributo ? nombres(h.values) : h.values.map((v) =>
    v.split('|').map((x) => opcionDe(primero, x, idioma)).join(t.o)).join(', ');
  let porque: ReactNode = null;
  if (h.state === 'unchecked') porque = t.sinComprobar(nombres(h.values));
  else if (h.state === 'outdated') porque = t.outdated;
  else if (h.state === 'unusual') porque = h.fields.length > 0 && t.unusual;
  // Con opciones o con datos sueltos, el campo no está en blanco: le falta algo.
  else if (h.state !== 'blank' || !faltan) porque = <Marca estado={h.state} />;
  const nota = h.note && (idioma === 'es' && NOTAS.get(h.note) || h.note);
  return (
    <>
      {h.fields.map((x, i) => <Fragment key={i}>{i > 0 && t.o}<b>{nombre(x)}</b></Fragment>)}
      {h.fields.length > 0 && ': '}
      {porque}
      {h.state !== 'unchecked' && faltan && <> {deAtributo ? t.faltaEn : t.falta} {faltan}</>}
      {nota && <>{h.state === 'unchecked' ? '. ' : ' '}<b>{nota}</b></>}
      {' '}<Sitios lugares={h.targets} dicho={fdi ? { fdi } : {}} />
      {h.source.length > 0 && <span className="fuentes nota">{t.loPide}: {
        h.source.map((u) => FUENTES.get(u) ?? u).join('; ')}</span>}
    </>
  );
}

/** Los campos de cada grupo, en el orden de la tabla. */
const GRUPOS = new Map<string, string[]>();
for (const [field, c] of CAMPOS) {
  if (c.tipo === 'attribute' || c.tipo === 'manifest') continue;
  GRUPOS.set(c.grupo, [...GRUPOS.get(c.grupo) ?? [], field]);
}

function Grupos({ datos }: { datos: readonly Dato[] }) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];
  const contestados = new Set(datos.map((d) => d.field));
  const conocidos = new Set([...GRUPOS.values()].flat());
  const nombre = (g: string): string => nombreEn(t.grupos, g);
  const vacios = [...GRUPOS].filter(([, campos]) => !campos.some((c) => contestados.has(c)));
  const ajenos = datos.filter((d) => !conocidos.has(d.field));
  return (
    <>
      {[...GRUPOS].filter(([g]) => !vacios.some(([v]) => v === g)).map(([g, campos]) => {
        const enBlanco = campos.filter((c) => !contestados.has(c));
        return (
          <section key={g} className="grupo-ficha">
            <h4>{nombre(g)}</h4>
            <PorEncargo datos={datos.filter((d) => campos.includes(d.field))} />
            {enBlanco.length > 0 && (
              <details className="blancos"><summary><Marca estado="blank" /> {t.enBlanco(enBlanco.length)}</summary>
                {enBlanco.map((c) => nombreDe(c, idioma).split('; ')[0]).join(' · ')}</details>
            )}
          </section>
        );
      })}
      {ajenos.length > 0 && (
        <section className="grupo-ficha"><h4>{t.otros}</h4><PorEncargo datos={ajenos} /></section>
      )}
      {vacios.length > 0 && (
        <p className="blancos"><Marca estado="blank" /> {t.sinNada} {vacios.map(([g]) => nombre(g)).join(' · ')}</p>
      )}
    </>
  );
}

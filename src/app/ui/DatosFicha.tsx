/**
 * Los datos de la ficha del caso: el campo, a qué se refiere, qué se contestó, quién y cuándo.
 * Los pintan igual el panel de la ficha y la tarjeta de cada diente.
 *
 * ⚠️ **«No lo tiene», «no se sabe», «no se preguntó» y el blanco se distinguen por el signo, la palabra
 * y el borde, y no sólo por el color.** Para quien trata al paciente, «no tiene alergias» y «nadie se lo
 * preguntó» son lo contrario.
 *
 * ⚠️ **Todo lo que trae el fichero se pinta como texto**, y lo escrito a mano que nadie consta que haya
 * revisado sale plegado: puede nombrar a alguien.
 */

import { Fragment, type ReactNode } from 'react';

import {
  CAMPOS, campoDe, esDeLaBoca, PEGAS, SIN_DECLARAR, type Dato, type Estado, type Lugar, type Pega,
} from '../../uos/FichaCaso';
import { fecha, useIdioma, type Idioma } from './idioma';

/** Los estados que no traen valor, y el blanco, que es que no hay entrada. */
export type SinValor = Exclude<Estado, 'known'> | 'blank';
const SIGNOS: Record<SinValor, string> = { absent: '∅', unknown: '?', not_asked: '…', blank: '□' };

const es = {
  estados: { absent: 'no lo tiene', unknown: 'no se sabe', not_asked: 'no se preguntó',
    blank: 'en blanco' } satisfies Record<SinValor, string>,
  explica: {
    absent: 'se preguntó o se miró, y no lo tiene',
    unknown: 'se preguntó y nadie supo contestar',
    not_asked: 'nadie lo preguntó ni lo miró',
    blank: 'nadie ha contestado, que no es lo mismo que «no»',
  } satisfies Record<SinValor, string>,
  si: 'sí',
  no: 'no',
  unidades: { 'units/week': 'unidades por semana', weeks: 'semanas' } as Record<string, string>,
  conFurca: '* es que hay furca',
  sinPuntuar: 'X es que no se puede puntuar',
  sinRevisar: 'Sin revisar: puede nombrar a alguien',
  oculto: 'no se enseña',
  autores: { dentist: 'dentista', hygienist: 'higienista', technician: 'personal técnico',
    software: 'copiado por el programa' } as Record<string, string>,
  sinAutor: 'no dice quién',
  sinFecha: 'sin fecha',
  saleDe: 'sale de',
  documentoAjeno: 'un documento que el caso no declara',
  arch: { upper: 'arcada de arriba', lower: 'arcada de abajo' } as Record<string, string>,
  sextant: { upper_right: 'arriba, lado derecho del paciente', upper_front: 'arriba, delante',
    upper_left: 'arriba, lado izquierdo del paciente', lower_left: 'abajo, lado izquierdo del paciente',
    lower_front: 'abajo, delante', lower_right: 'abajo, lado derecho del paciente' } as Record<string, string>,
  surface: { M: 'cara mesial', D: 'cara distal', O: 'cara oclusal', I: 'borde incisal',
    B: 'cara vestibular', L: 'cara lingual', cervical: 'zona cervical',
    root: 'superficie de la raíz' } as Record<string, string>,
  site: { MB: 'mesiovestibular', B: 'vestibular', DB: 'distovestibular', ML: 'mesiolingual',
    L: 'lingual', DL: 'distolingual' } as Record<string, string>,
  root: { single: 'raíz única', mesial: 'raíz mesial', distal: 'raíz distal',
    mesiobuccal: 'raíz mesiovestibular', distobuccal: 'raíz distovestibular',
    palatal: 'raíz palatina' } as Record<string, string>,
  entrance: { B: 'entrada vestibular', L: 'entrada lingual', M: 'entrada mesial',
    D: 'entrada distal' } as Record<string, string>,
  seisPuntos: 'los seis puntos',
  entero: 'el diente entero',
  deMas: (fdi: string) => `el diente de más junto a la ${fdi}`,
  todaLaBoca: 'toda la boca',
  todoElCaso: 'todo el caso',
  // Con espacio fijo: un número solo en la línea siguiente se lee como otra cosa.
  order: (n: number) => `encargo\u00a0${n}`,
  lesion: (n: number) => `lesión\u00a0${n}`,
  image: (id: string) => id === SIN_DECLARAR ? 'una imagen que el caso no declara' : `imagen ${id}`,
  item: (n: number) => `n.º\u00a0${n}`,
  yMas: (n: number) => `y ${n} más`,
  // En español la frase es la del lector tal cual: así no hay dos redacciones que se separen.
  pegas: PEGAS,
};

export type TextosFicha = typeof es;

export const TEXTOS_FICHA: Record<Idioma, TextosFicha> = {
  es,
  en: {
    estados: { absent: 'none', unknown: 'not known', not_asked: 'not asked', blank: 'blank' },
    explica: {
      absent: 'asked or examined, and there is none',
      unknown: 'asked, and nobody could say',
      not_asked: 'nobody asked, or nobody looked',
      blank: 'nobody has answered, which is not the same as “no”',
    },
    si: 'yes',
    no: 'no',
    unidades: { 'units/week': 'units a week' },
    conFurca: '* means there is furcation',
    sinPuntuar: 'X means it cannot be scored',
    sinRevisar: 'Not reviewed: it may name someone',
    oculto: 'not shown',
    autores: { dentist: 'dentist', hygienist: 'hygienist', technician: 'technician',
      software: 'copied by the software' },
    sinAutor: 'does not say who',
    sinFecha: 'no date',
    saleDe: 'comes from',
    documentoAjeno: 'a document the case does not declare',
    arch: { upper: 'upper arch', lower: 'lower arch' },
    sextant: { upper_right: 'upper, patient’s right', upper_front: 'upper front',
      upper_left: 'upper, patient’s left', lower_left: 'lower, patient’s left',
      lower_front: 'lower front', lower_right: 'lower, patient’s right' },
    surface: { M: 'mesial surface', D: 'distal surface', O: 'occlusal surface', I: 'incisal edge',
      B: 'buccal surface', L: 'lingual surface', cervical: 'cervical area', root: 'root surface' },
    site: { MB: 'mesiobuccal', B: 'buccal', DB: 'distobuccal', ML: 'mesiolingual', L: 'lingual',
      DL: 'distolingual' },
    root: { single: 'single root', mesial: 'mesial root', distal: 'distal root',
      mesiobuccal: 'mesiobuccal root', distobuccal: 'distobuccal root', palatal: 'palatal root' },
    entrance: { B: 'buccal entrance', L: 'lingual entrance', M: 'mesial entrance', D: 'distal entrance' },
    seisPuntos: 'all six sites',
    entero: 'the whole tooth',
    deMas: (fdi) => `the extra tooth next to ${fdi}`,
    todaLaBoca: 'the whole mouth',
    todoElCaso: 'the whole case',
    order: (n) => `order\u00a0${n}`,
    lesion: (n) => `lesion\u00a0${n}`,
    image: (id) => id === SIN_DECLARAR ? 'an image the case does not declare' : `image ${id}`,
    item: (n) => `no.\u00a0${n}`,
    yMas: (n) => `and ${n} more`,
    pegas: {
      desconocido: 'this viewer does not know the field',
      escala: 'it is a grade and does not name its scale; not shown, because it can be read as another one',
      valor: 'the format does not admit this answer here',
      medida: 'its unit or its scale is not the one the format asks for',
      fecha: 'its date cannot be right: it is before 1900 or after 2100',
      fichero: 'it names a file the case does not declare; the name is not shown, as it may hold the '
        + 'patient’s',
      contradice: 'it contradicts another entry of the record',
      identifica: 'it leads to the patient, and the container says that it does not identify them',
    },
  },
};

// ── Los nombres ────────────────────────────────────────────────────────────────────────

/** El nombre de algo que trae el fichero, o ello mismo si no lo tiene. `__proto__` no lo tiene. */
export const nombreEn = (nombres: Readonly<Record<string, string>>, x: string): string =>
  Object.hasOwn(nombres, x) ? nombres[x]! : x;

/** El nombre de un campo. ⚠️ Uno que no se conoce sale con el suyo tal cual: no se calla. */
export const nombreDe = (field: string, idioma: Idioma): string => CAMPOS.get(field)?.[idioma] ?? field;

/** Cómo se dice una opción. En inglés es su propio código, que está en inglés. */
export function opcionDe(field: string, codigo: string, idioma: Idioma): string {
  const opciones = CAMPOS.get(field)?.opciones ?? {};
  if (!Object.hasOwn(opciones, codigo)) return codigo;
  const enEspanol = opciones[codigo]!;
  // `cbct` se escribe CBCT en los dos.
  return idioma === 'es' || enEspanol.toLowerCase() === codigo ? enEspanol : codigo.replaceAll('_', ' ');
}

/** El nombre, y en inglés qué quiere decir su signo, aparte: la tabla lo escribe detrás de un punto y coma. */
export function NombreCampo({ field }: { field: string }) {
  const idioma = useIdioma();
  if (!CAMPOS.has(field)) return <code>{field}</code>;
  const [nombre, ...aclara] = nombreDe(field, idioma).split('; ');
  return <>{nombre}{aclara.length > 0 && <span className="nota"> · {aclara.join('; ')}</span>}</>;
}

/** El valor de un dato, en palabras. */
function enPalabras({ field, value: v, unit, scale }: Dato, idioma: Idioma, t: TextosFicha): string {
  const tipo = campoDe(field)?.tipo;
  const uno = (x: string): string => tipo === 'date' || tipo === 'day' ? fecha(idioma, x)
    : opcionDe(field, x, idioma);
  if (v === true) return t.si;
  const dicho = typeof v === 'number'
    // Sin separar los miles: un año no es una cantidad. Y con su signo donde el signo decide algo.
    ? ((CAMPOS.get(field)?.min ?? 0) < 0 && v > 0 ? '+' : '')
      + v.toLocaleString(idioma, { useGrouping: false, maximumFractionDigits: 20 })
    : typeof v === 'string' ? uno(v) : Array.isArray(v) ? v.map(uno).join(', ') : String(v);
  const unidad = unit === undefined ? '' : unit === '%' ? ' %' : ` ${nombreEn(t.unidades, unit)}`;
  return dicho + unidad + (scale === undefined ? '' : ` · ${scale}`);
}

// ── Los sitios ─────────────────────────────────────────────────────────────────────────

const PUNTOS = ['MB', 'B', 'DB', 'ML', 'L', 'DL'];
/** En el orden de la carta dental: de la derecha del paciente a su izquierda, y arriba primero. */
function enCarta(fdi: string): number {
  const cuadrante = (Number(fdi[0]) - 1) % 4, posicion = Number(fdi[1]);
  const deLeche = Number(fdi[0]) > 4 ? 100 : 0;
  return deLeche + (cuadrante < 2 ? 0 : 50) + (cuadrante === 0 || cuadrante === 3 ? -posicion : posicion);
}

/** Lo que ya dice el título que hay encima, y no hace falta repetir. */
interface Dicho {
  readonly fdi?: string;
  /** El encargo, la lesión o la imagen. */
  readonly aparte?: boolean;
  /** Cuál de ellos: en un dato, el número va delante de su valor. */
  readonly item?: boolean;
}

/** El encargo, la lesión o la imagen de la que habla un dato: va de título, no en cada línea. */
export function aparteDe(l: Lugar, t: TextosFicha): string {
  return [l.order && t.order(l.order), l.lesion && t.lesion(l.lesion),
    l.image !== undefined && t.image(l.image)].filter(Boolean).join(', ');
}

/**
 * Los sitios, en palabras y sin repetir: `16 15 (los seis puntos)` y no doce líneas. Los que comparten
 * las mismas partes van juntos.
 */
export function sitiosDe(lugares: readonly Lugar[], t: TextosFicha, dicho: Dicho = {}): string[] {
  const partes = new Map<string, { lugar: Lugar; puntos: Set<string>; otras: Set<string>; entero: boolean }>();
  for (const l of lugares) {
    const k = JSON.stringify([l.tooth, l.supernumerary, l.sextant, l.arch, l.item, aparteDe(l, t)]);
    const p = partes.get(k) ?? { lugar: l, puntos: new Set(), otras: new Set(), entero: false };
    partes.set(k, p);
    if (l.site) p.puntos.add(l.site);
    if (l.surface) p.otras.add(nombreEn(t.surface, l.surface));
    if (l.root) p.otras.add(nombreEn(t.root, l.root));
    if (l.entrance) p.otras.add(nombreEn(t.entrance, l.entrance));
    p.entero ||= !(l.site || l.surface || l.root || l.entrance);
  }
  const juntos = new Map<string, { zonas: string[]; detalle: string; aparte: string }>();
  const enOrden = [...partes.values()].sort(({ lugar: a }, { lugar: b }) =>
    a.tooth && b.tooth ? enCarta(a.tooth) - enCarta(b.tooth) : 0);
  for (const { lugar: l, puntos, otras, entero } of enOrden) {
    const deParte = [...(PUNTOS.every((p) => puntos.has(p)) ? [t.seisPuntos]
      : PUNTOS.filter((p) => puntos.has(p)).map((p) => t.site[p]!)), ...otras];
    // Del diente entero y de una cara: si sólo se dice la cara, lo del diente se pierde.
    const detalle = [...(entero && deParte.length > 0 ? [t.entero] : []), ...deParte].join(', ');
    const aparte = [!dicho.aparte && aparteDe(l, t), !dicho.item && l.item && t.item(l.item)]
      .filter(Boolean).join(' · ');
    const zona = l.tooth ? l.supernumerary ? t.deMas(l.tooth) : l.tooth === dicho.fdi ? '' : l.tooth
      : l.sextant ? nombreEn(t.sextant, l.sextant) : l.arch ? nombreEn(t.arch, l.arch) : '';
    // Las piezas se juntan; una arcada o un sextante se dice entero.
    const k = JSON.stringify([detalle, aparte, l.tooth && !l.supernumerary ? '' : zona]);
    const j = juntos.get(k) ?? { zonas: [], detalle, aparte };
    juntos.set(k, j);
    if (zona) j.zonas.push(zona);
  }
  return [...juntos.values()].map(({ zonas, detalle, aparte }) => [
    zonas.length && detalle ? `${zonas.join(' ')} (${detalle})` : zonas.join(' ') || detalle, aparte,
  ].filter(Boolean).join(' · ')).filter(Boolean);
}

/** A qué se refiere. Si es largo, el resto se despliega. */
export function Sitios({ lugares, dicho }: { lugares: readonly Lugar[]; dicho?: Dicho }) {
  const t = TEXTOS_FICHA[useIdioma()];
  const todos = sitiosDe(lugares, t, dicho);
  const CABEN = 6;
  if (todos.length === 0) return null;
  return (
    <span className="sitios">{todos.slice(0, CABEN).join('; ')}
      {todos.length > CABEN && (
        <details><summary>{t.yMas(todos.length - CABEN)}</summary>{todos.slice(CABEN).join('; ')}</details>
      )}</span>
  );
}

// ── Las respuestas ─────────────────────────────────────────────────────────────────────

/** Un estado sin valor, con su signo. `children` es la frase propia del campo, si la tiene. */
export function Marca({ estado, children }: { estado: SinValor; children?: ReactNode }) {
  const t = TEXTOS_FICHA[useIdioma()];
  return (
    <span className={`estado-dato ${estado}`} title={t.explica[estado]}>
      <i aria-hidden="true">{SIGNOS[estado]}</i> {children ?? t.estados[estado]}
    </span>
  );
}

/** Qué quiere decir cada signo. */
export function LeyendaEstados() {
  const t = TEXTOS_FICHA[useIdioma()];
  return (
    <ul className="leyenda-estados nota">
      {(Object.keys(SIGNOS) as SinValor[]).map((e) => (
        <li key={e}><Marca estado={e} /> {t.explica[e]}</li>
      ))}
    </ul>
  );
}

function Respuesta({ dato: d }: { dato: Dato }) {
  const idioma = useIdioma();
  const t = TEXTOS_FICHA[idioma];
  const c = campoDe(d.field);
  if (d.status === 'absent') {
    return <Marca estado="absent">{(idioma === 'es' ? c?.nada : c?.nadaEn)
      || (c?.tipo === 'flag' ? t.no : t.estados.absent)}</Marca>;
  }
  if (d.status !== 'known') return <Marca estado={d.status} />;
  // Por qué, lo dice su pega. Sin decir nada aquí, el sitio se leería como si fuera el valor.
  if (d.value === undefined) return <span className="b">{t.oculto}</span>;
  // `bdi`: un texto con marcas de dirección no puede dar la vuelta a lo que tiene al lado.
  const dicho = <bdi className="valor">{enPalabras(d, idioma, t)}</bdi>;
  if (d.sinRevisar) return <details className="sin-revisar"><summary>{t.sinRevisar}</summary>{dicho}</details>;
  // Las notas de esta revisión llevan signos que no se explican solos.
  const signo = d.field === 'gum_screening' ? /[*X]/.exec(String(d.value))?.[0] : undefined;
  return <>{dicho}{signo && <span className="nota"> · {signo === '*' ? t.conFurca : t.sinPuntuar}</span>}</>;
}

/** Quién lo puso, por su función, y cuándo. */
function Quien({ dato: d }: { dato: Dato }) {
  const idioma = useIdioma();
  const t = TEXTOS_FICHA[idioma];
  return (
    <span className="quien">
      {d.author ? nombreEn(t.autores, d.author) : t.sinAutor}
      {/* Lo que copió el programa no lleva fecha: nadie ha leído la del documento. */}
      {(d.observed || d.author !== 'software') && <> · {d.observed ? fecha(idioma, d.observed) : t.sinFecha}</>}
      {d.de !== undefined && <> · {t.saleDe} {d.de === SIN_DECLARAR ? t.documentoAjeno : <code>{d.de}</code>}</>}
    </span>
  );
}

/** Los que dan la misma `clave`, juntos y en el orden en que vienen. */
function agrupa<T>(xs: readonly T[], clave: (x: T) => string): T[][] {
  const grupos = new Map<string, T[]>();
  for (const x of xs) grupos.set(clave(x), [...grupos.get(clave(x)) ?? [], x]);
  return [...grupos.values()];
}

/** Lo que puso la misma persona el mismo día y sale del mismo sitio. */
const quienLoPuso = (d: Dato): string => JSON.stringify([d.author, d.observed, d.de]);

/** Lo mismo dicho de varios sitios es una respuesta: 28 piezas presentes, una línea. */
function mismaRespuesta(d: Dato): string {
  const { order, lesion, image, item, ...sitio } = d.target;
  // «No se sondó» dicho de toda la boca no se junta con lo que se diga de una pieza.
  const sinSitio = Object.keys(sitio).length === 0;
  return JSON.stringify({ ...d, target: { order, lesion, image, item, sinSitio } });
}

const ORDEN = new Map([...CAMPOS.keys()].map((field, i) => [field, i]));

/** Los datos, un renglón por campo y en el orden de la tabla del formato. */
export function DatosFicha({ datos, dicho = {} }: { datos: readonly Dato[]; dicho?: Dicho }) {
  const t = TEXTOS_FICHA[useIdioma()];
  const lugar = (field: string): number => ORDEN.get(field) ?? Infinity;
  const porCampo = agrupa(datos, (d) => d.field).sort(([a], [b]) => lugar(a!.field) - lugar(b!.field));
  return (
    <ul className="datos-ficha">
      {porCampo.map((suyos) => {
        const { field } = suyos[0]!;
        const c = campoDe(field);
        return (
          <li key={field}>
            <span className="campo-ficha"><NombreCampo field={field} /></span>
            <div>{agrupa(suyos, quienLoPuso).map((tanda, i) => (
              <div key={i} className="tanda">
                <ul>{agrupa(tanda, mismaRespuesta).map(([d, ...resto], j) => {
                  const lugares = [d!, ...resto].map((x) => x.target);
                  return (
                    <li key={j} data-estado={d!.status}>
                      {d!.target.item !== undefined && <span className="b">{t.item(d!.target.item)} </span>}
                      <Respuesta dato={d!} />{' '}
                      {/* Sin sitio, si el campo es del paciente no hay nada que decir. Si es de un
                          diente, lo que se dice vale para todos. */}
                      {lugares.every((l) => Object.keys(l).every((k) => k === 'item'))
                        ? c && !c.niveles.includes('case') && (
                          <span className="sitios">{esDeLaBoca(c) ? t.todaLaBoca : t.todoElCaso}</span>)
                        : <Sitios lugares={lugares} dicho={{ ...dicho, item: true }} />}
                      {d!.pegas.map((p: Pega) => <span key={p} className="pega">{t.pegas[p]}</span>)}
                    </li>
                  );
                })}</ul>
                <Quien dato={tanda[0]!} />
              </div>
            ))}</div>
          </li>
        );
      })}
    </ul>
  );
}

/** Primero lo que es de todo el grupo, y luego cada encargo, cada lesión y cada imagen con lo suyo. */
export function PorEncargo({ datos }: { datos: readonly Dato[] }) {
  const t = TEXTOS_FICHA[useIdioma()];
  const aparte = (d: Dato): string => aparteDe(d.target, t);
  const sinAparte = datos.filter((d) => !aparte(d)), con = datos.filter(aparte);
  return (
    <>
      {sinAparte.length > 0 && <DatosFicha datos={sinAparte} />}
      {agrupa(con, aparte).map((suyos) => (
        <Fragment key={aparte(suyos[0]!)}>
          <h5>{aparte(suyos[0]!)}</h5>
          <DatosFicha datos={suyos} dicho={{ aparte: true }} />
        </Fragment>
      ))}
    </>
  );
}

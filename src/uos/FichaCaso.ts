/**
 * `clinical/record.json` — la ficha del caso: por qué viene el paciente, su salud, el estado de cada
 * diente, los tratamientos y lo que se le pide al laboratorio (extensión `uos_record` 1.0).
 *
 * La escribe una persona. Aquí sólo se lee: ⚠️ **ni se calcula, ni se completa, ni se opina.** Lo que
 * falta ya viene apuntado en el fichero (`notices`), y lo que está en blanco se queda en blanco.
 *
 * ⚠️ **Si el fichero no es de fiar, no se enseña ni un dato suyo.** El signo del margen de la encía lo
 * fija el texto de `conventions`: con otro, el mismo número quiere decir lo contrario, y un signo que
 * hay que adivinar se puede adivinar al revés. Se dice por qué no, y el resto del caso se abre igual.
 *
 * ⚠️ **Ningún mensaje de aquí lleva un valor de la ficha ni el nombre de un fichero**: suelen llevar el
 * del paciente. Se dice el campo y nada más, como hace el lector de referencia.
 */

import crudo from './catalogo-ficha.json';
import type { Manifiesto } from './Manifest';
import type { Reparo, UosLoader } from './UosLoader';
import { visitasDe } from './Visitas';

export const RUTA_FICHA = 'clinical/record.json';
export const EXTENSION_FICHA = 'uos_record';
export const ESQUEMA_FICHA = 'uos-record/1.0';

/** Los convenios que tienen que venir en cada fichero, letra por letra (spec, apéndice de la ficha). */
export const CONVENIOS: Readonly<Record<string, string>> = {
  gingival_margin: 'millimetres from the cement-enamel junction to the gum margin: positive when the gum '
    + 'has receded and the root shows, negative when the gum covers the junction',
  overjet: 'positive when the upper teeth are ahead of the lower ones, negative when behind',
  overbite: 'positive when the upper teeth cover the lower ones, negative for an open bite',
  tooth: 'ISO 3950 (FDI)',
};

// ── El catálogo ────────────────────────────────────────────────────────────────────────

/** Una fila de `campos.csv`: qué campo es, de qué habla y qué admite. */
export interface Campo {
  readonly grupo: string;
  /** `text`, `code`, `grade`, `flag`… y dos que no son de una entrada: `attribute` y `manifest`. */
  readonly tipo: string;
  /** A qué se puede referir: `case`, `tooth`, `site`, `order`… */
  readonly niveles: readonly string[];
  readonly es: string;
  readonly en: string;
  readonly unidad?: string;
  readonly min?: number;
  readonly max?: number;
  readonly repite?: boolean;
  /** Si su valor lleva hasta el paciente, como el número de serie de un implante. */
  readonly identifica?: boolean;
  /** Qué quiere decir `absent` en este campo. Sin ello, no es una respuesta. En inglés sólo lo dicen algunos. */
  readonly nada?: string;
  readonly nadaEn?: string;
  /** Las opciones de una lista cerrada: el código y cómo se dice en español. */
  readonly opciones?: Readonly<Record<string, string>>;
  /** Las notas de cada escala, y si se puede usar otra que no esté aquí. */
  readonly escalas?: Readonly<Record<string, readonly string[]>>;
  readonly otraEscala?: boolean;
}

// Con `Map` y no con el objeto: un campo que se llamara `constructor` saldría como conocido.
/** Los campos de la ficha, en el orden de la tabla. */
export const CAMPOS: ReadonlyMap<string, Campo> =
  new Map(Object.entries(crudo.campos as Readonly<Record<string, Campo>>));
/** Las frases que viajan en inglés dentro de un aviso → cómo se dicen en español. */
export const NOTAS: ReadonlyMap<string, string> = new Map(Object.entries(crudo.notas));
/** La dirección de cada fuente → su nombre. */
export const FUENTES: ReadonlyMap<string, string> = new Map(Object.entries(crudo.fuentes));

/** El campo de una entrada, o nada si no lo hay. Los atributos y lo del manifiesto no son entradas. */
export function campoDe(field: string): Campo | undefined {
  const c = CAMPOS.get(field);
  return c && c.tipo !== 'attribute' && c.tipo !== 'manifest' ? c : undefined;
}

const UNIDADES = new Set([...CAMPOS.values()].flatMap((c) => c.unidad ?? []));
const ESCALAS = new Set([...CAMPOS.values()].flatMap((c) => Object.keys(c.escalas ?? {})));

// ── Lo que se lee ──────────────────────────────────────────────────────────────────────

/** Qué se sabe de un dato. ⚠️ El blanco no está aquí: es que no hay entrada, y no quiere decir «no». */
export type Estado = 'known' | 'absent' | 'unknown' | 'not_asked';
export type Valor = boolean | number | string | readonly string[];

/** A qué se refiere un dato. Vacío es el caso entero. */
export interface Lugar {
  readonly arch?: string;
  readonly sextant?: string;
  readonly tooth?: string;
  /** ⚠️ El diente de más que hay junto a `tooth`, y no `tooth`. */
  readonly supernumerary?: boolean;
  readonly surface?: string;
  readonly site?: string;
  readonly root?: string;
  readonly entrance?: string;
  readonly order?: number;
  readonly lesion?: number;
  /** El id de su asset, o el número de una imagen que no está en el caso. Ver `SIN_DECLARAR`. */
  readonly image?: string;
  /** Cuál es, de un campo que se repite. Sólo si hay más de una: con un medicamento, el número sobra. */
  readonly item?: number;
}

/** En lugar del nombre de un fichero que el caso no declara. El nombre no sale del lector. */
export const SIN_DECLARAR = '';

/** Lo que un dato incumple de la norma, y que hay que saber al leerlo. */
export type Pega =
  | 'desconocido' | 'escala' | 'valor' | 'medida' | 'fecha' | 'fichero' | 'contradice' | 'identifica';

export interface Dato {
  readonly field: string;
  readonly target: Lugar;
  readonly status: Estado;
  /** Falta si no se puede enseñar: una nota sin su escala, un fichero que el caso no declara. */
  readonly value?: Valor;
  readonly unit?: string;
  readonly scale?: string;
  /** Cuándo se preguntó, se miró o se midió. */
  readonly observed?: string;
  /** Quién lo puso, por su función. Nunca un nombre. */
  readonly author?: string;
  /** El id del asset del que salió, o `SIN_DECLARAR`. */
  readonly de?: string;
  readonly pegas: readonly Pega[];
  /** Nadie consta que haya comprobado que no nombra a una persona: se enseña plegado. */
  readonly sinRevisar: boolean;
}

/** Algo que falta, o que no se pudo comprobar. Lo calculó quien escribió el caso. */
export interface Hueco {
  readonly action: 'block' | 'warn';
  /** Con cualquiera de ellos habría bastado. Vacío: sólo lo dice `note`. */
  readonly fields: readonly string[];
  readonly state: 'blank' | 'unknown' | 'not_asked' | 'outdated' | 'unusual' | 'unchecked';
  readonly targets: readonly Lugar[];
  readonly values: readonly string[];
  readonly note?: string;
  readonly source: readonly string[];
}

/** Por qué no se enseña una ficha que el contenedor dice traer. */
export type Motivo = 'falta' | 'huella' | 'sinComprobar' | 'version' | 'forma' | 'convenios';

export type FichaLeida = {
  /** La visita de su asset. */
  readonly visita: string | null;
} & ({
  readonly rechazo: { readonly motivo: Motivo; readonly detalle: string };
} | {
  readonly rechazo: null;
  /** Para qué envío se calculó lo que falta, o `null` si el fichero no lo dice. */
  readonly destino: string | null;
  readonly huecos: readonly Hueco[];
  readonly datos: readonly Dato[];
  /** Cuántas anotaciones personales traía. No deberían viajar, y no están en `datos`. */
  readonly personales: number;
  /** Cuántos datos propuso un modelo. Su sitio es `derived/`, y tampoco están en `datos`. */
  readonly deModelo: number;
});

/** En español los dice el lector; la interfaz los traduce. */
export const MOTIVOS: Readonly<Record<Motivo, string>> = {
  falta: 'El contenedor dice que trae una ficha y no la lleva dentro.',
  huella: 'El fichero no es el que declara el contenedor: ha cambiado o se ha estropeado.',
  sinComprobar: 'No se ha podido comprobar que el fichero sea el que declara el contenedor.',
  version: 'Es de una versión de la ficha que este visor no conoce.',
  forma: 'No tiene la forma que pide el formato.',
  convenios: 'No lleva el texto exacto de los convenios. De él depende el signo de la encía: con '
    + 'otro, el mismo número puede querer decir lo contrario.',
};

export const PEGAS: Readonly<Record<Pega, string>> = {
  desconocido: 'este visor no conoce el campo',
  escala: 'es una nota y no dice su escala; no se enseña, porque se puede leer como otra',
  valor: 'el formato no admite esta respuesta aquí',
  medida: 'su unidad o su escala no es la que pide el formato',
  fecha: 'su fecha no puede ser: es de antes de 1900 o de después de 2100',
  fichero: 'nombra un fichero que el caso no declara; no se enseña su nombre, que puede llevar el del '
    + 'paciente',
  contradice: 'se contradice con otro dato de la ficha',
  identifica: 'lleva hasta el paciente, y el contenedor dice que no lo identifica',
};

// ── La forma ───────────────────────────────────────────────────────────────────────────

/** Comprueba la forma de algo y lanza si no la tiene. Dice dónde, y nunca el valor. */
type Forma = (x: unknown, donde: string) => void;

const pide = (vale: (x: unknown) => boolean, que: string): Forma => (x, donde) => {
  if (!vale(x)) throw new Error(`\`${donde}\` ${que}`);
};
const texto = pide((x) => typeof x === 'string', 'no es un texto');
const siNo = pide((x) => typeof x === 'boolean', 'no es `true` ni `false`');
const desdeUno = pide((x) => Number.isInteger(x) && (x as number) >= 1, 'no es un número entero desde 1');
const uno = (...v: string[]): Forma =>
  pide((x) => v.includes(x as string), `no es ninguno de: ${v.join(', ')}`);
const como = (patron: RegExp, que: string): Forma =>
  pide((x) => typeof x === 'string' && patron.test(x), `no es ${que}`);
const nulo = (f: Forma): Forma => (x, donde) => { if (x !== null) f(x, donde); };
const lista = (cada: Forma): Forma => (x, donde) => {
  if (!Array.isArray(x)) throw new Error(`\`${donde}\` no es una lista`);
  x.forEach((y, i) => cada(y, `${donde}[${i}]`));
};

const esObjeto = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

function mapa(cada: Forma): Forma {
  return (x, donde) => {
    if (!esObjeto(x)) throw new Error(`\`${donde}\` no es un objeto`);
    for (const v of Object.values(x)) cada(v, donde);
  };
}

/** Un objeto con esas claves y ninguna más: «no other key is valid». */
function objeto(exige: Record<string, Forma>, admite: Record<string, Forma> = {}): Forma {
  const claves = new Map(Object.entries({ ...exige, ...admite }));
  return (x, donde) => {
    if (!esObjeto(x)) throw new Error(`\`${donde}\` no es un objeto`);
    for (const [k, v] of Object.entries(x)) {
      const f = claves.get(k);
      // Sin decir cuál: una clave inventada también puede ser un nombre.
      if (!f) throw new Error(`\`${donde}\` lleva una clave que no es del formato`);
      f(v, `${donde}.${k}`);
    }
    for (const k of Object.keys(exige)) {
      if (!Object.hasOwn(x, k)) throw new Error(`\`${donde}\` no lleva \`${k}\``);
    }
  };
}

const FDI = /^([1-4][1-8]|[5-8][1-5])$/;
/** Un día que existe, en ISO. */
const esDia = (v: string): boolean => {
  const dia = new Date(`${v}T00:00:00Z`);
  return /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(dia.getTime()) && dia.toISOString().startsWith(v);
};
/** Los años de la ficha van de 1900 a 2100. */
const anioPosible = (v: string): boolean => v >= '1900' && v < '2101';
/** Con la forma de una fecha, exista o no. */
const FECHA = /^\d{4}(-\d\d){0,2}$/;
/** Una fecha de la ficha. `2026` y `2026-05` valen: se completan sólo para ver si existen. */
const esFecha = (v: string): boolean => FECHA.test(v) && esDia(`${v}-01-01`.slice(0, 10)) && anioPosible(v);

const DESTINO = uno('treatment', 'lab_manufacturing', 'second_opinion', 'research', 'model_training');

const SITIO = objeto({}, {
  arch: nulo(uno('upper', 'lower')),
  sextant: nulo(uno('upper_right', 'upper_front', 'upper_left', 'lower_left', 'lower_front',
    'lower_right')),
  tooth: nulo(como(FDI, 'un código FDI')),
  supernumerary: siNo,
  surface: nulo(uno('M', 'D', 'O', 'I', 'B', 'L', 'cervical', 'root')),
  site: nulo(uno('MB', 'B', 'DB', 'ML', 'L', 'DL')),
  root: nulo(uno('single', 'mesial', 'distal', 'mesiobuccal', 'distobuccal', 'palatal')),
  entrance: nulo(uno('B', 'L', 'M', 'D')),
  order: nulo(desdeUno),
  lesion: nulo(desdeUno),
  image: nulo(como(/./s, 'un texto con algo escrito')),
  item: nulo(desdeUno),
});

const ENTRADA = objeto({ field: texto, status: uno('known', 'absent', 'unknown', 'not_asked') }, {
  id: nulo(como(/^(urn:uuid:)?[0-9a-f]{8}(-?[0-9a-f]{4}){3}-?[0-9a-f]{12}$/i, 'un UUID')),
  target: SITIO,
  value: (x, donde) => Array.isArray(x) ? lista(texto)(x, donde)
    : pide((v) => v === null || ['boolean', 'number', 'string'].includes(typeof v),
      'no es un valor')(x, donde),
  unit: nulo(texto),
  scale: nulo(texto),
  observed: nulo(pide((x) => typeof x === 'string' && esDia(x), 'no es una fecha')),
  author: nulo(uno('dentist', 'hygienist', 'technician', 'software', 'model')),
  source_ref: nulo(texto),
  reviewed: nulo(siNo),
  personal: siNo,
});

const FORMA = objeto({ schema: texto }, {
  purpose: nulo(DESTINO),
  consent: nulo(lista(DESTINO)),
  conventions: mapa(texto),
  vocabulary: nulo(objeto({
    mapping: texto,
    systems: mapa(texto),
    codes: lista(objeto({ when: mapa(nulo(pide((x) => ['boolean', 'string'].includes(typeof x),
      'no es un valor'))), system: texto, code: texto, display: texto }, { scale: nulo(texto) })),
    attribution: lista(texto),
  })),
  notices: lista(objeto({
    action: uno('block', 'warn'),
    fields: lista(texto),
    state: uno('blank', 'unknown', 'not_asked', 'outdated', 'unusual', 'unchecked'),
    source: lista(como(/^https?:\/\/\S+$/, 'una dirección web')),
  }, { targets: lista(SITIO), values: lista(texto), note: nulo(texto) })),
  entries: lista(ENTRADA),
});

/** Una entrada tal como viene en el fichero, ya comprobada su forma. */
interface Entrada {
  readonly field: string;
  readonly target?: { readonly [K in keyof Lugar]?: Lugar[K] | null };
  readonly status: Estado;
  readonly value?: Valor | null;
  readonly unit?: string | null;
  readonly scale?: string | null;
  readonly observed?: string | null;
  readonly author?: string | null;
  readonly source_ref?: string | null;
  readonly reviewed?: boolean | null;
  readonly personal?: boolean;
}
interface Fichero {
  readonly purpose?: string | null;
  readonly conventions?: Readonly<Record<string, string>>;
  readonly notices?: readonly (Omit<Hueco, 'targets' | 'values' | 'note'> & {
    readonly targets?: readonly NonNullable<Entrada['target']>[];
    readonly values?: readonly string[];
    readonly note?: string | null;
  })[];
  readonly entries?: readonly Entrada[];
}

function compruebaForma(doc: unknown): Fichero {
  FORMA(doc, 'record');
  const fichero = doc as Fichero;
  const lugares = [
    ...(fichero.entries ?? []).map((e, i) => [e.target, `entries[${i}].target`] as const),
    ...(fichero.notices ?? []).flatMap((n, i) =>
      (n.targets ?? []).map((l, j) => [l, `notices[${i}].targets[${j}]`] as const)),
  ];
  for (const [l, donde] of lugares) {
    if (l && !l.tooth && (l.surface || l.site || l.root || l.entrance || l.supernumerary)) {
      throw new Error(`\`record.${donde}\` nombra una parte de un diente y no dice cuál`);
    }
  }
  (fichero.entries ?? []).forEach((e, i) => {
    if ((e.status === 'known') !== (e.value != null)) {
      throw new Error(`\`record.entries[${i}]\`: el valor va con \`known\`, y sólo con \`known\``);
    }
  });
  return fichero;
}

// ── Contra el catálogo ─────────────────────────────────────────────────────────────────

/** Algo que se pueda leer: ni espacios ni letras invisibles. */
const SE_VE = /[^\p{C}\p{Z}]/u;
/** Una nota de una escala que no está en la tabla: corta, sin espacios. Un nombre no cabe. */
const NOTA = /^(?=.{1,10}$)(\S*\d\S*|[IVX]+|[A-Z]{1,3})$/;
const HUELLA = /^sha256:[0-9a-f]{64}$/;
/** La forma de los códigos que puede escribir una persona, por sistema (spec, «Code systems»). */
const CODIGOS: ReadonlyMap<string, RegExp> = new Map([
  ['snomed', /^\d{6,18}$/],
  ['loinc', /^\d{1,7}-\d$/],
  // Hay procedimientos sin ninguna cifra, y acaban en ZZ. Un apellido no.
  ['icd10es', /^([A-Z]\d[0-9A-Z](\.[0-9A-Z]{1,4})?|(?=.*\d|.{5}ZZ)[0-9A-HJ-NP-Z]{7})$/],
  ['atc', /^[A-Z](\d\d([A-Z]([A-Z](\d\d)?)?)?)?$/],
  ['omd', /^\d\d\.(\d\d|[A-Z]\d)\.\d\d\.\d\d$/],
]);
/**
 * `sistema|código` o `sistema|versión|código`. Un nombre propio no cabe. La cifra de control de SNOMED la
 * comprueba el validador, no el visor.
 */
function esCodigo(x: string): boolean {
  const [, sistema = '', codigo = ''] = /^([a-z0-9]+)(?:\|\d[\w.-]{0,19})?\|([^|\s]+)$/.exec(x) ?? [];
  return CODIGOS.get(sistema)?.test(codigo) === true;
}

/** Si el valor es de los que admite su campo. */
function encaja(c: Campo, { value: v, scale }: Entrada, ficheros: ReadonlyMap<string, string>): boolean {
  const suelto = (vale: (x: string) => boolean): boolean => typeof v === 'string' && vale(v);
  const cada = (vale: (x: string) => boolean): boolean => Array.isArray(v) && v.length > 0
    && new Set(v).size === v.length && v.every(vale);
  const opcion = (x: string): boolean => Object.hasOwn(c.opciones ?? {}, x);
  switch (c.tipo) {
    case 'flag': return v === true;
    case 'integer': case 'number':
      return typeof v === 'number' && (c.tipo === 'number' || Number.isInteger(v))
        && v >= (c.min ?? -Infinity) && v <= (c.max ?? Infinity);
    case 'code': return suelto(opcion);
    case 'codes': return cada(opcion);
    case 'teeth': return cada((x) => FDI.test(x));
    case 'date': return suelto(esFecha);
    case 'day': return suelto((x) => x.length === 10 && esFecha(x));
    case 'coding': return suelto(esCodigo);
    case 'file': return suelto((x) => ficheros.has(x));
    case 'grade': return suelto((x) => deTabla(c, scale)?.includes(x) ?? NOTA.test(x));
    default: return suelto((x) => SE_VE.test(x) && x.trim().length <= 2000);
  }
}

/** Las partes del sitio que nombra cada nivel (spec, apéndice de la ficha). */
const NIVELES: Readonly<Record<string, readonly (keyof Lugar)[]>> = {
  case: [], arch: ['arch'], sextant: ['sextant'], tooth: ['tooth'], surface: ['surface', 'tooth'],
  site: ['site', 'tooth'], root: ['root', 'tooth'], furcation: ['entrance', 'tooth'],
  order: ['order'], order_tooth: ['order', 'tooth'], image: ['image'], lesion: ['lesion'],
};

/**
 * Si una respuesta dice de qué es. Un valor nombra las partes de uno de los niveles de su campo, ni una
 * más ni una menos: un «falta» que no dice qué pieza se leería de toda la boca. Sin valor puede hablar
 * de algo más ancho: «no se sondó», de la arcada o de la boca entera.
 */
function enSuSitio(c: Campo, { item, supernumerary, ...sitio }: Lugar, conValor: boolean): boolean {
  if (item !== undefined && !c.repite) return false;
  const suyas = Object.keys(sitio);
  return c.niveles.some((n) => {
    const nivel: readonly string[] | undefined = NIVELES[n];
    if (!nivel) return false;
    const cabeEn = (partes: readonly string[]): boolean => suyas.every((k) => partes.includes(k));
    if (conValor) return suyas.length === nivel.length && cabeEn(nivel);
    const encargo = nivel.filter((k) => k === 'order');
    return cabeEn(nivel) || (nivel.includes('tooth') && cabeEn([...encargo, 'sextant']))
      || (nivel.some((k) => k === 'tooth' || k === 'sextant') && cabeEn([...encargo, 'arch']));
  });
}

/** Los valores de esa escala, si el campo la trae en la tabla. */
const deTabla = (c: Campo, scale: string | null | undefined): readonly string[] | undefined =>
  scale != null && Object.hasOwn(c.escalas ?? {}, scale) ? c.escalas![scale] : undefined;

/** Lo que no viene o viene a `null` se quita, y la imagen pasa a llamarse por su asset. */
function lugarDe(l: Entrada['target'], ficheros: ReadonlyMap<string, string>): Lugar {
  const partes = Object.entries(l ?? {}).filter(([, v]) => v !== null && v !== false);
  return Object.fromEntries(partes.map(([k, v]) => [k,
    k === 'image' && !/^[1-9]\d*$/.test(String(v)) ? ficheros.get(String(v)) ?? SIN_DECLARAR : v]));
}

/** A qué contesta una entrada, dicho de una sola manera: sin número es el número 1. */
const clave = ({ field, target }: Entrada, conNumero = true): string => {
  const { item, ...sitio } = target ?? {};
  return JSON.stringify([field, conNumero ? item ?? 1 : 0, Object.entries(sitio)
    .filter(([, v]) => v !== null && v !== false).sort(([a], [b]) => a < b ? -1 : 1)]);
};

function datosDe(entradas: readonly Entrada[], ficheros: ReadonlyMap<string, string>,
  identificado: boolean): Dato[] {
  // Dos respuestas a lo mismo; o «no tiene alergias» y una alergia, a la vez.
  const veces = new Map<string, number>();
  const algunos = new Set<string>(), ningunos = new Set<string>();
  for (const e of entradas) {
    const c = campoDe(e.field);
    veces.set(clave(e), (veces.get(clave(e)) ?? 0) + 1);
    if (e.status === 'known') algunos.add(clave(e, false));
    if (e.status === 'absent' && c?.repite && c.tipo === 'text') ningunos.add(clave(e, false));
  }

  return entradas.map((e): Dato => {
    const c = campoDe(e.field);
    const target = lugarDe(e.target, ficheros);
    const pegas: Pega[] = [];
    const v = e.status === 'known' ? e.value! : undefined;
    const bien = v === undefined ? e.status !== 'absent' || !c || c.nada !== undefined
      : c !== undefined && encaja(c, e, ficheros);
    const sinEscala = v !== undefined && c?.tipo === 'grade' && !SE_VE.test(e.scale ?? '');
    const ajeno = v !== undefined && c?.tipo === 'file' && !bien;
    if (!c) pegas.push('desconocido');
    else if (sinEscala) pegas.push('escala');
    else if ((!bien && !ajeno) || !enSuSitio(c, target, v !== undefined)) pegas.push('valor');
    // La huella de un documento que no viaja no nombra a nadie. Cualquier otro nombre, quizá.
    if (ajeno || target.image === SIN_DECLARAR
      || (e.source_ref != null && !ficheros.has(e.source_ref) && !HUELLA.test(e.source_ref))) {
      pegas.push('fichero');
    }
    const suEscala = c?.tipo === 'grade' ? sinEscala || c.otraEscala || deTabla(c, e.scale) : !e.scale;
    if (v !== undefined && c && ((e.unit ?? undefined) !== c.unidad || !suEscala)) pegas.push('medida');
    if (e.observed != null && !anioPosible(e.observed)) pegas.push('fecha');
    if (v !== undefined && c?.identifica && !identificado) pegas.push('identifica');
    const suya = clave(e, false);
    if (veces.get(clave(e))! > 1 || (algunos.has(suya) && ningunos.has(suya))) pegas.push('contradice');

    // Lo que va escrito a mano: un texto, una nota de una escala que no está en la tabla, y todo lo que
    // no se reconoce. Un número, una fecha, exista o no, o una opción de la lista no pueden nombrar a nadie.
    const deFecha = (c?.tipo === 'date' || c?.tipo === 'day') && typeof v === 'string' && FECHA.test(v);
    const aMano = ((typeof v === 'string' || Array.isArray(v)) && (!bien || c?.tipo === 'text') && !deFecha)
      || (e.scale != null && !ESCALAS.has(e.scale)) || (e.unit != null && !UNIDADES.has(e.unit));
    const seVe = v !== undefined && !sinEscala && !ajeno;
    return {
      field: e.field, target, status: e.status, pegas,
      sinRevisar: seVe && (e.reviewed === false || (aMano && e.reviewed !== true)
        || pegas.includes('identifica')),
      ...(seVe ? { value: c?.tipo === 'file' ? ficheros.get(v as string)! : v } : {}),
      ...(seVe && e.unit != null ? { unit: e.unit } : {}),
      ...(seVe && e.scale != null ? { scale: e.scale } : {}),
      ...(e.observed != null ? { observed: e.observed } : {}),
      ...(e.author != null ? { author: e.author } : {}),
      ...(e.source_ref != null ? { de: ficheros.get(e.source_ref) ?? SIN_DECLARAR } : {}),
    };
  });
}

/**
 * Deja el número sólo donde dice algo. Con dos diagnósticos, la certeza que consta y la que falta dicen de
 * cuál son, también la del primero, que en el fichero puede venir sin número. Con uno, «n.º 1» sobra.
 */
function numera(datos: readonly Dato[], huecos: readonly Hueco[]): { datos: Dato[]; huecos: Hueco[] } {
  // Un campo y sus detalles empiezan por la misma palabra: `diagnosis`, `diagnosis_certainty`.
  const familia = (field: string): string => field.split('_')[0]!;
  const repetido = (h: Hueco): string => h.fields.find((f) => campoDe(f)?.repite) ?? '';
  const varios = new Set([...datos.map((d) => ({ field: d.field, item: d.target.item })),
    ...huecos.flatMap((h) => h.targets.map((l) => ({ field: repetido(h), item: l.item })))]
    .filter(({ item = 1 }) => item > 1).map(({ field }) => familia(field)));
  const pon = (field: string, l: Lugar): Lugar => {
    if (!campoDe(field)?.repite) return l;
    const { item = 1, ...sitio } = l;
    return varios.has(familia(field)) ? { ...sitio, item } : sitio;
  };
  return { datos: datos.map((d) => ({ ...d, target: pon(d.field, d.target) })),
    huecos: huecos.map((h) => ({ ...h, targets: h.targets.map((l) => pon(repetido(h), l)) })) };
}

// ── Abrirla ────────────────────────────────────────────────────────────────────────────

/** La ficha del contenedor, o `null` si no trae ninguna. No lanza: lo que falle va en `rechazo`. */
export async function leeFicha(uos: UosLoader): Promise<FichaLeida | null> {
  const m = uos.manifiesto;
  const asset = m.assets.find((a) => a.uri === RUTA_FICHA && !a.external);
  const extension = Object.entries(m.extensions ?? {})
    .find(([n]) => uos.canonico(n) === EXTENSION_FICHA)?.[1];
  if (!asset && !extension) return null;
  const visita = asset?.visit ?? null;
  const no = (motivo: Motivo, detalle = ''): FichaLeida => ({ visita, rechazo: { motivo, detalle } });
  if (!asset) return no('falta');
  if ((extension?.version ?? '1.0') !== '1.0') return no('version');

  let bytes: Uint8Array;
  try {
    bytes = await uos.bytes(asset);
  } catch {
    return no('falta');
  }
  try {
    if (!await uos.verifica(asset)) return no('huella');
  } catch (e) {
    // Por http el navegador no calcula huellas. No es que el fichero esté mal: no se sabe.
    return no('sinComprobar', e instanceof Error ? e.message : String(e));
  }

  let doc: unknown;
  try {
    doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    // El mensaje del navegador cita un trozo del fichero, así que no se enseña.
    return no('forma', 'no es un JSON');
  }
  const esquema = esObjeto(doc) ? doc['schema'] : undefined;
  if (typeof esquema === 'string' && uos.canonico(esquema) !== ESQUEMA_FICHA) return no('version');
  let fichero: Fichero;
  try {
    fichero = compruebaForma(doc);
  } catch (e) {
    return no('forma', (e as Error).message);
  }
  const suyos = fichero.conventions ?? {};
  const mal = [...new Set([...Object.keys(CONVENIOS), ...Object.keys(suyos)])]
    .filter((k) => !Object.hasOwn(suyos, k) || suyos[k] !== CONVENIOS[k]);
  if (mal.length) {
    return no('convenios', mal.map((k) => Object.hasOwn(CONVENIOS, k) ? `\`${k}\`` : 'una clave de más')
      .join(', '));
  }

  const ficheros = new Map(m.assets.map((a) => [a.uri, a.id]));
  const entradas = fichero.entries ?? [];
  const suyas = entradas.filter((e) => !e.personal);
  return {
    visita,
    rechazo: null,
    destino: fichero.purpose ?? null,
    ...numera(datosDe(suyas.filter((e) => e.author !== 'model'), ficheros, m.phi_state === 'identified'),
      (fichero.notices ?? []).map(({ targets, values, note, ...n }) => ({ ...n,
        targets: (targets ?? []).map((l) => lugarDe(l, ficheros)), values: values ?? [],
        ...(note != null ? { note } : {}) }))),
    personales: entradas.length - suyas.length,
    deModelo: suyas.filter((e) => e.author === 'model').length,
  };
}

/** Lo que la ficha incumple, para la lista de reparos del contenedor. */
export function reparosDeFicha(f: FichaLeida, m: Manifiesto): Reparo[] {
  const di = (que: string, grave = true): Reparo => ({ grave, texto: `Ficha del caso: ${que}` });
  if (f.rechazo) {
    const { motivo, detalle } = f.rechazo;
    return [di(`no se enseña ningún dato suyo. ${MOTIVOS[motivo]}${detalle && ` (${detalle})`}`)];
  }
  const reparos: Reparo[] = [];
  if (!Object.keys(m.extensions ?? {}).includes(EXTENSION_FICHA)) {
    reparos.push(di(`viaja y el contenedor no declara su extensión, \`${EXTENSION_FICHA}\`.`));
  }
  if (f.personales) {
    reparos.push(di(`trae ${f.personales} anotación(es) personal(es) del clínico, que no deberían `
      + 'viajar. No se enseñan.'));
  }
  if (f.deModelo) {
    reparos.push(di(`${f.deModelo} dato(s) los propuso un modelo, y su sitio es \`derived/\`. No se `
      + 'enseñan como parte de la ficha.'));
  }
  if (f.destino && m.purpose_of_use && f.destino !== m.purpose_of_use) {
    reparos.push(di(`lo que falta se calculó para \`${f.destino}\`, y el contenedor se envía para `
      + `\`${m.purpose_of_use}\`.`));
  }
  for (const pega of Object.keys(PEGAS) as Pega[]) {
    const suyos = new Set(f.datos.filter((d) => d.pegas.includes(pega)).map((d) => `\`${d.field}\``));
    if (suyos.size) reparos.push(di(`${[...suyos].join(', ')}: ${PEGAS[pega]}.`, pega !== 'desconocido'));
  }
  return reparos;
}

// ── De qué visita y de qué diente habla ────────────────────────────────────────────────

/** Si la ficha es de otra visita que la que se ve. Hay una por contenedor, y es de una sola. */
export const esDeOtraVisita = (f: FichaLeida, m: Manifiesto, visita: string | null): boolean =>
  f.visita !== null && f.visita !== visita && visitasDe(m).length > 1;

/** El sextante de una pieza, también de leche, con los nombres del formato. */
export function sextanteDe(fdi: string): string {
  const cuadrante = (Number(fdi[0]) - 1) % 4;
  if (Number(fdi[1]) <= 3) return cuadrante < 2 ? 'upper_front' : 'lower_front';
  return ['upper_right', 'upper_left', 'lower_left', 'lower_right'][cuadrante]!;
}

/** Si el campo es de la boca, y no del paciente ni de un encargo. */
export const esDeLaBoca = (c: Campo | undefined): boolean =>
  c?.niveles.some((n) => n === 'sextant' || NIVELES[n]?.includes('tooth')) === true;

/**
 * Lo que la ficha dice de una pieza.
 *
 * `suyo` es lo que la nombra. `deSuZona`, lo que dice de algo más ancho que la incluye: «no se sondó»
 * puede ir una sola vez para toda la boca. ⚠️ El diente de más que hay junto a la 16 no es la 16, y una
 * respuesta de todo el caso en un campo que ya es del caso tampoco habla de ninguna pieza.
 *
 * `deSuEncargo` es lo demás del encargo que la incluye: la ficha dice el color de la 16 en la 16, y
 * que es una corona de circonio, en el encargo.
 */
export function deLaPieza(datos: readonly Dato[], fdi: string): {
  suyo: Dato[]; deSuZona: Dato[]; deSuEncargo: Dato[];
} {
  const sextante = sextanteDe(fdi), arcada = sextante.split('_')[0];
  const suyo = datos.filter((d) => d.target.tooth
    ? d.target.tooth === fdi && !d.target.supernumerary
    : campoDe(d.field)?.tipo === 'teeth' && Array.isArray(d.value) && d.value.includes(fdi));
  const deSuZona = datos.filter(({ field, status, target: t }) => {
    const c = campoDe(field);
    if (!c || !esDeLaBoca(c) || t.tooth || t.order || t.lesion || t.image !== undefined) return false;
    if (t.sextant) return t.sextant === sextante;
    // «No se sondó la arcada de arriba» vale para cada uno de sus dientes. Un implante de esa arcada no
    // es de ninguno de ellos: ahí la arcada es donde está, y no de cuántos dientes se habla.
    if (status === 'known') return false;
    return t.arch ? t.arch === arcada && !c.niveles.includes('arch') : !c.niveles.includes('case');
  });
  const encargos = new Set(suyo.map((d) => d.target.order).filter((n) => n !== undefined));
  const deSuEncargo = datos.filter((d) => d.target.order !== undefined && encargos.has(d.target.order)
    && !d.target.tooth && !suyo.includes(d));
  return { suyo, deSuZona, deSuEncargo };
}

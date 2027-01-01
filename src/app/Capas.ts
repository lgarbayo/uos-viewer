/**
 * Qué es cada capa de gaussianas, según su SIDECAR `.gs.json`.
 *
 * ⚠️ **La decide el perfil, no el nombre de las columnas ni el tipo MIME.** Un `.ply` de 3DGS
 * de facto y uno de este formato se llaman igual por dentro y no significan lo mismo: allí
 * `density` es opacidad aprendida y las escalas van en logaritmo. Un perfil que no se conoce
 * no se pinta.
 *
 * Está aparte de `Visor` porque es una decisión sobre el contenedor, no sobre el render, y
 * así se puede probar sin WebGL.
 */

import { PERFIL_APARIENCIA, PERFIL_GEMELO, PERFIL_GEMELO_AJUSTADO } from '../uos/Identificadores';

/**
 * Una columna del campo, tal y como la declara el sidecar.
 *
 * ⚠️ **Es la fuente de procedencia de las etiquetas que se dibujan.** Lo que dice de sí
 * misma la columna `region_id` (`measured`, `derived_from`, `vocabulary`) es lo que la
 * interfaz tiene que enseñar: sin eso, unas etiquetas de inferencia se leerían como medidas.
 */
export interface ColumnaGS {
  readonly name?: string;
  readonly unit?: string;
  readonly measured?: boolean;
  readonly derived_from?: string | null;
  readonly meaning?: string;
  readonly vocabulary?: string | null;
}

export interface DescriptorGS {
  readonly role?: string;
  readonly measured?: boolean;
  readonly note?: string;
  readonly profile?: string;
  readonly n_primitives?: number;
  readonly columns?: readonly ColumnaGS[];
  readonly density?: { readonly reading?: unknown; readonly grey_range?: unknown } | null;
}

/**
 * Cómo se lee la densidad de una capa. En la que midió el CBCT (`sample`), donde está centrada cada gaussiana
 * la densidad es la suya. En la ajustada a ella (`sum`), en cada sitio es lo que suman todas. ⚠️ La columna se
 * llama igual en las dos: leída al revés sale casi el doble, o la mitad.
 */
export interface Densidad {
  readonly lectura: 'sample' | 'sum';
  /** Los grises del CBCT que valen densidad 0 y 1, o `null` si no consta. No son unidades Hounsfield. */
  readonly grises: readonly [number, number] | null;
  /** Lo que dice su descriptor, si no es lo que dice su perfil. Manda el perfil. */
  readonly contradice: string | null;
}

const esCompuesta = (d: DescriptorGS): boolean => d.columns?.some((c) => c.name === 'source_modality') === true;

const LECTURA_DEL_PERFIL: Readonly<Record<string, Densidad['lectura']>> = {
  [PERFIL_GEMELO]: 'sample', [PERFIL_GEMELO_AJUSTADO]: 'sum',
};

/** `null` si la capa no lleva densidad, o si no consta cómo se lee. `canonico`: el del contenedor. */
export function densidadDe(d: DescriptorGS, canonico: (ident: string) => string): Densidad | null {
  // En un compuesto van también las del escáner, que no mide densidad: no hay una lectura que valga para todas.
  if (esCompuesta(d)) return null;
  const { reading, grey_range: rango } = d.density ?? {};
  // Los contenedores de antes de 2027 no traen el bloque: lo dice el perfil.
  const lectura = LECTURA_DEL_PERFIL[canonico(String(d.profile))]
    ?? (reading === 'sample' || reading === 'sum' ? reading : null);
  if (!lectura) return null;
  const valen = Array.isArray(rango) && rango.length === 2 && rango.every(Number.isFinite) && rango[0] < rango[1];
  return { lectura, grises: valen ? [rango[0], rango[1]] : null,
    contradice: reading === undefined || reading === lectura ? null : String(reading) };
}

export interface ClaseCapa {
  /** Apariencia 3DGS: la dibuja el rasterizador de splats. Si no, es un campo de densidad. */
  readonly apariencia: boolean;
  /**
   * El campo que se enseña como hueso: densidad MEDIDA del CBCT y nada más.
   *
   * Perfil de gemelo —no el ajustado, cuyas escalas son un ajuste y no una medida— y sin
   * columna `source_modality`, que es la marca del compuesto CBCT + escáner: en ese, la encía
   * viaja con densidad 0 y no es hueso. Lo que se dibuja es TEJIDO DURO por encima del umbral
   * del emisor: hueso y raíces, y también coronas. No es una segmentación de hueso, y la
   * interfaz no lo llama así sin decirlo.
   */
  readonly hueso: boolean;
  /** Compuesto CBCT + escáner en un solo campo. */
  readonly compuesto: boolean;
  /**
   * Declara gaussianas MEDIDAS. Un compuesto que no lo haga no se pinta como «forma medida
   * del escáner», que es como se rotulan las coronas que salen de él.
   */
  readonly medida: boolean;
}

/** `null` si el perfil no es de los que este visor sabe leer. `canonico`: el del contenedor. */
export function clasificaCapa(
  d: DescriptorGS, canonico: (ident: string) => string,
): ClaseCapa | null {
  const perfil = d.profile === undefined ? null : canonico(d.profile);
  const compuesto = esCompuesta(d);
  switch (perfil) {
    case PERFIL_APARIENCIA:
      return { apariencia: true, hueso: false, compuesto: false, medida: false };
    case PERFIL_GEMELO: {
      const medida = d.measured === true;
      return { apariencia: false, hueso: medida && !compuesto, compuesto, medida };
    }
    case PERFIL_GEMELO_AJUSTADO:
      return { apariencia: false, hueso: false, compuesto, medida: false };
    default:
      return null;
  }
}

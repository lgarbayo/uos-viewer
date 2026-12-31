/**
 * Los identificadores que define el formato, y cómo se llamaron antes. **Un solo sitio.**
 *
 * El resto del visor sólo nombra los de la 0.4. Lo que declare un contenedor anterior pasa
 * por `canonico`, que lo traduce con la misma regla que el lector de referencia
 * (`uos.identificadores`):
 *
 * - **`histora*` vale como alias SÓLO en un contenedor que declara la 0.3.** La 0.4 cambió
 *   esos nombres y nada de lo que significan. En una 0.4 un `histora_*` no es un alias: es el
 *   identificador de un tercero, y se trata como cualquier otro que no se conoce.
 * - **`ash-*` es de antes de que el formato tuviera nombres propios.** Este visor ya los
 *   aceptaba, sin mirar la versión, y los sigue aceptando igual.
 *
 * ⚠️ Lo que NO está aquí a propósito: el nombre del modelo de `derived/`
 * (`histora-seg-teeth`, `ash-seg-teeth`). Es lo que el emisor dice de su modelo, no un
 * identificador del formato: se enseña tal cual y nadie lo compara.
 */

/** La versión del formato que este visor conoce. */
export const UOS_VERSION = '0.4';

/** Perfil `.gs.json`: el campo de densidad MEDIDO por el CBCT. */
export const PERFIL_GEMELO = 'uos-twin/1.0';
/** Perfil `.gs.json`: el mismo campo con gaussianas AJUSTADAS a la densidad. */
export const PERFIL_GEMELO_AJUSTADO = 'uos-twin-fitted/1.0';
/** Perfil `.gs.json`: la apariencia 3DGS, que es reconstrucción y no medida. */
export const PERFIL_APARIENCIA = 'uos-gs-appearance/1.0';

/** La capa clínica: cada valor lleva su propia procedencia. */
export const ESQUEMA_CLINICO = 'uos-clinical/2.0';
/**
 * La generación anterior de la capa clínica, con valores sueltos y una procedencia por pieza.
 *
 * ⚠️ No es la 2.0 con otro nombre, así que no se traduce a ella: `leeClinico` sabe leer las
 * dos formas. Se queda con el único nombre con el que llegó a escribirse.
 */
export const ESQUEMA_CLINICO_ANTERIOR = 'ash-clinical/1.0';
/** Sidecar de un valor clínico que propuso un modelo. Vive en `derived/`, Capa 3. */
export const ESQUEMA_INFERENCIA_CLINICA = 'uos-clinical-inference/1.0';

/**
 * Las extensiones que este visor entiende. Las demás se declaran sin leer, y si el contenedor
 * las EXIGE (`extensions_required`) no se abre: es lo que pide el §Extensions del spec.
 */
export const EXTENSIONES_CONOCIDAS: ReadonlySet<string> = new Set([
  'uos_clinical',
  'uos_clinical_inference',
  'uos_fidelity_provenance',
  'uos_gs_measured',
  'uos_record',
  'uos_reversible',
]);

/** Nombre de la 0.3 → nombre de la 0.4. Tabla CERRADA: la misma que trae el spec. */
const DE_LA_0_3: ReadonlyMap<string, string> = new Map([
  ['histora_clinical', 'uos_clinical'],
  ['histora_clinical_inference', 'uos_clinical_inference'],
  ['histora_gs_measured', 'uos_gs_measured'],
  ['histora_reversible', 'uos_reversible'],
  ['histora-clinical/2.0', ESQUEMA_CLINICO],
  ['histora-clinical-inference/1.0', ESQUEMA_INFERENCIA_CLINICA],
  ['histora-reversible/1.0', 'uos-reversible/1.0'],
  ['histora-twin/1.0', PERFIL_GEMELO],
  ['histora-twin-fitted/1.0', PERFIL_GEMELO_AJUSTADO],
  ['histora-gs-appearance/1.0', PERFIL_APARIENCIA],
  // Ésta no está en la tabla del spec, que sólo renombra la 2.0. Hay contenedores 0.3 que la
  // declaran y este visor ya la leía: quitarla dejaría de abrir algo que hoy se abre.
  ['histora-clinical/1.0', ESQUEMA_CLINICO_ANTERIOR],
]);

/** Los nombres de antes del formato (contenedores 0.2) → nombre de la 0.4. */
const DE_ANTES: ReadonlyMap<string, string> = new Map([
  ['ash_clinical', 'uos_clinical'],
  ['ash_gs_measured', 'uos_gs_measured'],
  ['ash_reversible', 'uos_reversible'],
  ['ash-clinical/2.0', ESQUEMA_CLINICO],
  ['ash-reversible/1.0', 'uos-reversible/1.0'],
  ['ash-twin/1.0', PERFIL_GEMELO],
  ['ash-gs-apariencia/1.0', PERFIL_APARIENCIA],
]);

/** El nombre 0.4 de `ident` en un contenedor que declara `version`. Si no hay, él mismo. */
export function canonico(ident: string, version: string): string {
  const deLa03 = version.trim() === '0.3' ? DE_LA_0_3.get(ident) : undefined;
  return deLa03 ?? DE_ANTES.get(ident) ?? ident;
}

/** Cómo se lee un contenedor según la versión que declara. */
export type Lectura =
  /** La que este visor conoce. */
  | 'propia'
  /** Una menor anterior: se lee con los nombres traducidos. */
  | 'anterior'
  /** Una menor posterior: lo que añadió no se conoce, y se dice. */
  | 'posterior';

/**
 * La rama del §Versioning que toca, o un error si el contenedor no se debe abrir.
 *
 * ⚠️ **Una mayor superior NO se abre, y el peligro no son los campos que no se conocen.** Son
 * los que sí se conocen y han cambiado de significado: si en una 1.0 `density` dejara de ser
 * sigma, este visor reconocería la columna y la pintaría mal sin que nada fallara.
 */
export function comoLeer(version: string): Lectura {
  const [suya, mia] = [partes(version), partes(UOS_VERSION)];
  if (suya[0] > mia[0]) {
    throw new Error(
      `Este contenedor declara UOS ${version} y este visor conoce la ${UOS_VERSION}. No se ` +
        'abre: una versión mayor puede haber cambiado el significado de campos que aquí se ' +
        'reconocerían y se leerían mal sin avisar.',
    );
  }
  if (suya[0] === mia[0] && suya[1] > mia[1]) return 'posterior';
  return suya[0] === mia[0] && suya[1] === mia[1] ? 'propia' : 'anterior';
}

function partes(version: string): [number, number] {
  const n = /^\s*(\d+)(?:\.(\d+))?(?:\.\d+)*\s*$/.exec(version);
  if (!n) {
    throw new Error(
      `\`uos_version\` vale \`${version}\`, que no es <mayor>.<menor>: no se sabe cómo leer ` +
        'este contenedor.',
    );
  }
  return [Number(n[1]), Number(n[2] ?? 0)];
}

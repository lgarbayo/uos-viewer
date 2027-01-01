/**
 * `manifest.json` — el contrato del contenedor (spec §4).
 *
 * Los tipos van aquí y no repartidos por el visor porque el manifiesto es lo único que
 * este visor puede dar por cierto de un `.uos` que escribió otro. Todo lo demás —qué
 * assets hay, en qué marco viven, cómo se alinean— sale de aquí.
 */

export type EstadoPHI = 'identified' | 'pseudonymized' | 'anonymized' | 'quarantined';

export type ClaseAsset =
  | 'volume'
  | 'mesh_gs_scene'
  | 'image2d'
  | 'signal'
  | 'derived_seg'
  | 'document';

export interface Regulatorio {
  readonly layer: number;
}

export interface ParteAsset {
  readonly name: string;
  readonly sha256: string;
  readonly bytes: number;
  /**
   * Qué corte es y cuáles son sus píxeles, según DICOM (§Volume). Son lo que permite reconocerlo
   * cuando alguien reescribió su cabecera: ahí el `sha256` del fichero ya no coincide.
   */
  readonly sop_instance_uid?: string | null;
  readonly pixel_data_sha256?: string | null;
}

export interface Asset {
  readonly id: string;
  readonly kind: ClaseAsset;
  readonly visit: string;
  /** Relativa, ASCII y sin `..`. Acabada en `/` si es un directorio (una serie DICOM). */
  readonly uri: string;
  readonly media_type: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly frame: string;
  /** Menor = antes. Es el orden de carga progresiva del §4.1. */
  readonly load_priority: number;
  readonly regulatory: Regulatorio;
  /** Sólo en assets-directorio: un fichero por corte, verificable por separado. */
  readonly parts?: readonly ParteAsset[];
  /** Descriptor que evita parsear el asset para saber qué es. El volumen lo usa (§5.2). */
  readonly sidecar_uri?: string | null;
  /**
   * El asset **no viaja dentro**: el contenedor declara su `sha256` y su tamaño y nada más.
   *
   * ⚠️ **Y entonces la `uri` no es una ruta, es una direccion de contenido** —
   * `sha256:<hex>`, el mismo hash que declara `sha256`. Un fichero que no viaja no tiene
   * sitio dentro del ZIP, y una ruta local sería peor que inútil: llevaría el directorio
   * del paciente fuera del contenedor, que es justo lo que el seudónimo existe para evitar.
   *
   * Cambia la GARANTÍA, no sólo el peso: con el original dentro, el `.uos` afirma «lo que
   * sale es lo que entró» y se puede comprobar aquí mismo; sin él afirma «sé el hash de lo
   * que debería haber ahí». Por eso el visor lo dice en voz alta en vez de fallar como si
   * el fichero se hubiera perdido.
   */
  readonly external?: boolean;
  /** Qué clase de imagen 2D es: `intraoral_photo`, `periapical`… */
  readonly projection?: { readonly type?: string } | null;
}

export interface Frame {
  readonly id: string;
  readonly description: string;
  readonly units: string;
  readonly handedness: string;
}

export interface Registro {
  readonly id: string;
  readonly source_frame: string;
  readonly target_frame: string;
  /** Lleva puntos de `source_frame` a `target_frame`, en mm y mano derecha. */
  readonly transform_4x4_row_major: readonly number[];
  readonly method: string;
  readonly rms_error_mm?: number | null;
  /** Quién o qué la calculó. Un programa firma con `auto:` delante. */
  readonly operator?: string | null;
  readonly verified_by?: string | null;
}

export interface Visita {
  readonly id: string;
  /** ISO, y a veces sólo el año. Desplazada si lo dice `deidentification`. */
  readonly date: string;
  readonly label?: string | null;
}

/**
 * Una extensión declarada: lo que el contenedor lleva de más respecto al núcleo del formato.
 *
 * ⚠️ `description` es lo que permite decir QUÉ se queda sin leer cuando no se conoce, en vez
 * de ignorarla en silencio.
 */
export interface Extension {
  readonly name: string;
  readonly version?: string;
  readonly uri?: string | null;
  readonly schema_id?: string | null;
  readonly description?: string;
}

export interface Manifiesto {
  readonly uos_version: string;
  readonly case_id: string;
  readonly created: string;
  readonly generator: Readonly<Record<string, string>>;
  readonly phi_state: EstadoPHI;
  /** Para qué se emitió este contenedor: `treatment`, `lab_manufacturing`… */
  readonly purpose_of_use?: string | null;
  readonly subject: { readonly pseudonym: string; readonly fhir_patient?: string | null };
  /** Qué se hizo para quitar la identidad. Las opciones, con los nombres de DICOM PS3.15. */
  readonly deidentification?: {
    readonly options?: readonly string[];
    readonly date_shift_days?: number | null;
  } | null;
  readonly canonical_frame: Frame;
  readonly frames: readonly Frame[];
  readonly visits: readonly Visita[];
  readonly assets: readonly Asset[];
  readonly registrations: readonly Registro[];
  readonly fhir_map: Readonly<Record<string, { readonly resource_type: string }>>;
  readonly extensions?: Readonly<Record<string, Extension>>;
  /** «Esto está aquí; ignóralo si no lo conoces», y entonces hay que decirlo. */
  readonly extensions_used?: readonly string[];
  /** «No abras esto sin entenderlo.» */
  readonly extensions_required?: readonly string[];
  readonly provenance: {
    readonly prev_manifest_sha256?: string | null;
    readonly chain?: string | null;
  };
}

/**
 * ⚠️ Una registración automática sin `verified_by` humano es **provisional**, y el visor
 * tiene que indicarlo (§6). Un alineamiento que nadie ha mirado no es lo mismo que uno
 * firmado, y presentarlos igual es exactamente el fallo callado que el spec evita.
 *
 * Cuenta QUIÉN la calculó y no con qué método: el nombre de un algoritmo sólo cubre ese
 * algoritmo. `auto_dl` se queda por los contenedores que no declaran `operator`.
 */
export function esProvisional(r: Registro): boolean {
  return !r.verified_by && (r.operator?.startsWith('auto:') === true || r.method === 'auto_dl');
}

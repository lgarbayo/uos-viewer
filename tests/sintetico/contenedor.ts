/**
 * Escribir un `.uos` de prueba: manifiesto, hashes y ZIP sin comprimir.
 *
 * ⚠️ **No es un escritor del formato**, es lo justo para que los tests abran un contenedor
 * entero sin un caso clínico. El escritor de referencia es el paquete `uos` del emisor.
 */

import { createHash } from 'node:crypto';

import type { ClaseAsset, Extension, Manifiesto, Registro, Visita } from '../../src/uos/Manifest';
import { escribeZip } from '../../src/uos/Zip';

/** Cómo se llaman los identificadores del formato en cada generación de contenedores. */
export interface Nombres {
  readonly gemelo: string;
  readonly ajustado: string;
  readonly apariencia: string;
  readonly clinico: string;
  readonly inferencia: string;
  readonly extClinica: string;
  readonly extInferencia: string;
  readonly extCampo: string;
}

/** Los tres juegos de nombres que ha tenido el formato, escritos a mano a propósito. */
export const NOMBRES: Record<'uos' | 'histora' | 'ash', Nombres> = {
  uos: {
    gemelo: 'uos-twin/1.0', ajustado: 'uos-twin-fitted/1.0', apariencia: 'uos-gs-appearance/1.0',
    clinico: 'uos-clinical/2.0', inferencia: 'uos-clinical-inference/1.0',
    extClinica: 'uos_clinical', extInferencia: 'uos_clinical_inference', extCampo: 'uos_gs_measured',
  },
  histora: {
    gemelo: 'histora-twin/1.0', ajustado: 'histora-twin-fitted/1.0',
    apariencia: 'histora-gs-appearance/1.0', clinico: 'histora-clinical/2.0',
    inferencia: 'histora-clinical-inference/1.0', extClinica: 'histora_clinical',
    extInferencia: 'histora_clinical_inference', extCampo: 'histora_gs_measured',
  },
  // La 0.2 no tenía ni campo ajustado ni inferencia clínica: van con el nombre de hoy.
  ash: {
    gemelo: 'ash-twin/1.0', ajustado: 'uos-twin-fitted/1.0', apariencia: 'ash-gs-apariencia/1.0',
    clinico: 'ash-clinical/2.0', inferencia: 'uos-clinical-inference/1.0',
    extClinica: 'ash_clinical', extInferencia: 'uos_clinical_inference', extCampo: 'ash_gs_measured',
  },
};

export interface AssetSintetico {
  readonly id: string;
  readonly kind: ClaseAsset;
  readonly uri: string;
  readonly datos: Uint8Array | string;
  readonly tipo: string;
  readonly frame: string;
  readonly visit: string;
  readonly prioridad?: number;
  readonly capa?: number;
  /** El `.meta.json`, `.gs.json` o `.volume.json` que lo describe. */
  readonly sidecar?: { readonly uri: string; readonly json: unknown };
}

export interface DescripcionUos {
  readonly version: string;
  readonly seudonimo: string;
  readonly visitas: readonly Visita[];
  readonly marcos: readonly string[];
  readonly registros: readonly Registro[];
  readonly vistas: readonly object[];
  readonly assets: readonly AssetSintetico[];
  readonly extensiones?: readonly Extension[];
  readonly exigidas?: readonly string[];
  readonly caso?: string;
}

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const aBytes = (d: Uint8Array | string): Uint8Array =>
  typeof d === 'string' ? new TextEncoder().encode(d) : d;

/** El primer marco es el canónico. */
export async function escribeUos(d: DescripcionUos): Promise<Uint8Array> {
  const marco = (id: string) => ({ id, description: 'marco sintético', units: 'mm', handedness: 'right' });
  const manifiesto = {
    uos_version: d.version,
    case_id: d.caso ?? 'urn:uuid:00000000-0000-4000-8000-000000000001',
    created: '2026-01-01T00:00:00+00:00',
    generator: { name: 'uos-viewer/tests/sintetico', version: '1' },
    phi_state: 'anonymized',
    subject: { pseudonym: d.seudonimo },
    canonical_frame: marco(d.marcos[0]!),
    frames: d.marcos.slice(1).map(marco),
    visits: d.visitas,
    registrations: d.registros,
    fhir_map: {},
    provenance: {},
    extensions: Object.fromEntries((d.extensiones ?? []).map((e) => [e.name, e])),
    extensions_used: (d.extensiones ?? []).map((e) => e.name),
    extensions_required: d.exigidas ?? [],
    assets: d.assets.map((a) => {
      const datos = aBytes(a.datos);
      return {
        id: a.id, kind: a.kind, visit: a.visit, uri: a.uri, media_type: a.tipo,
        sha256: sha256(datos), bytes: datos.length, frame: a.frame,
        load_priority: a.prioridad ?? 10, regulatory: { layer: a.capa ?? 1, clearances: [] },
        ...(a.sidecar ? { sidecar_uri: a.sidecar.uri } : {}),
      };
    }),
  } satisfies Omit<Manifiesto, 'extensions'> & { extensions: Record<string, Extension> };
  const json = (x: unknown): Uint8Array => aBytes(JSON.stringify(x));
  return escribeZip([
    { nombre: 'manifest.json', datos: json(manifiesto) },
    { nombre: 'views.json', datos: json({ views: d.vistas }) },
    ...d.assets.map((a) => ({ nombre: a.uri, datos: aBytes(a.datos) })),
    ...d.assets.flatMap((a) => a.sidecar ? [{ nombre: a.sidecar.uri, datos: json(a.sidecar.json) }] : []),
  ], { comprime: false });
}

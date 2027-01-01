/**
 * Los valores clínicos que propuso un MODELO, o que dependen de lo que dijo uno, como el color de cada
 * diente: `derived/clinical_NNN.json` (extensión `uos_clinical_inference`).
 *
 * ⚠️ **Se leen aparte de la transcripción y no se mezclan con ella.** El contenido tiene la
 * misma forma que `clinical/observations.json`, y eso es justo el peligro: unidos en la misma
 * pieza, un pH que un modelo dedujo se leería como uno que alguien midió y firmó. Van en
 * `derived/`, son Capa 3 y la interfaz los enseña en su propio bloque, con el modelo al lado.
 *
 * Cada fichero es una observación y trae su sidecar, que dice qué modelo la propuso y de qué
 * documento salió. Si el emisor no pudo identificar ese documento lo declara
 * (`source_status: unresolved`), y eso también se enseña: es un valor que nadie puede ir a
 * comprobar.
 */

import { leeClinico, porPieza, type ColorCorona, type Medida, type Pieza } from './Clinico';
import { ESQUEMA_INFERENCIA_CLINICA } from './Identificadores';
import type { UosLoader } from './UosLoader';

export interface InferenciaClinica {
  /** El id del asset, que es lo que se cita. */
  readonly id: string;
  /** La Capa que declara el manifiesto para ese asset. */
  readonly capa: number;
  readonly modelo: string | null;
  readonly pesos: string | null;
  /** Los assets de los que salió. */
  readonly fuentes: readonly string[];
  /** El emisor no identificó de qué documento sale. */
  readonly sinResolver: boolean;
  readonly piezas: ReadonlyMap<string, Pieza>;
  readonly medidas: readonly Medida[];
}

interface MetaInferencia {
  readonly schema?: unknown;
  readonly model?: { readonly name?: unknown; readonly weights_sha256?: unknown };
  readonly source_assets?: readonly unknown[];
  readonly source_status?: unknown;
}

const texto = (x: unknown): string | null => (typeof x === 'string' && x ? x : null);

/** Si los valores de esa pieza los calculó un programa con lo que dijo un modelo. Si no, los dijo el modelo. */
export const calculada = ({ details = [] }: Pieza): boolean =>
  details.length > 0 && details.every((d) => d.provenance['derivation'] === 'deterministic');

/**
 * El color medido de una pieza, o `undefined` si ninguna foto lo dio. Lo mide un programa, pero qué píxeles
 * son de ese diente lo dice un modelo, y por eso va en `derived/`. Los contenedores de antes lo traen en
 * `clinical/`, con el informe.
 */
export function colorMedido(
  fdi: number, { piezas, inferencias }: { readonly piezas: ReadonlyMap<string, Pieza>;
    readonly inferencias: readonly InferenciaClinica[] },
): ColorCorona | undefined {
  return [piezas, ...inferencias.map((x) => x.piezas)]
    .map((suyas) => suyas.get(String(fdi))?.color).find((c) => c?.measured);
}

/** Las que viajan dentro. Una que no se pueda leer sale en `fallos` y no tumba las demás. */
export async function leeInferencias(uos: UosLoader): Promise<{
  inferencias: InferenciaClinica[];
  fallos: string[];
}> {
  const inferencias: InferenciaClinica[] = [];
  const fallos: string[] = [];
  for (const a of uos.de('document')) {
    if (a.external || !a.sidecar_uri || !a.uri.startsWith('derived/')) continue;
    try {
      const meta = await uos.sidecar<MetaInferencia>(a);
      if (uos.canonico(String(meta?.schema)) !== ESQUEMA_INFERENCIA_CLINICA) continue;
      const capa = leeClinico(
        JSON.parse(new TextDecoder().decode(await uos.bytes(a))), uos.canonico);
      inferencias.push({
        id: a.id,
        capa: a.regulatory.layer,
        modelo: texto(meta?.model?.name),
        pesos: texto(meta?.model?.weights_sha256),
        fuentes: (meta?.source_assets ?? []).map(String),
        sinResolver: meta?.source_status !== 'resolved',
        piezas: porPieza(capa),
        medidas: capa.measurements,
      });
    } catch (e) {
      fallos.push(`No se pudo leer \`${a.id}\`: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { inferencias, fallos };
}

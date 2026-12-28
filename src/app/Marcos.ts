/**
 * Llevar un marco a otro con las registraciones que DECLARA el manifiesto (§6).
 *
 * ⚠️ **Esto no es registrar nada: es leer.** El visor es Layer 1 y no alinea dos
 * modalidades por su cuenta; aplica la matriz que el emisor escribió, con el método, el
 * residuo y la verificación que el emisor declaró, y la interfaz enseña las tres cosas al
 * lado de lo que se dibuja con ella. Si no hay camino de registraciones entre dos marcos, nada
 * se coloca: dibujarlo «donde caiga» sería inventar un alineamiento.
 */

import { Matrix4, Vector3 } from 'three';

import { esProvisional, type Manifiesto, type Registro } from '../uos/Manifest';
import { alcanzablesDesdeCanonico, type UosLoader } from '../uos/UosLoader';
import { clasificaCapa, type DescriptorGS } from './Capas';
import type { Camara } from './Escena';

export interface Paso {
  readonly registro: Registro;
  /** Se recorrió de `target` a `source`, así que se aplicó su inversa. */
  readonly invertido: boolean;
}

export interface Colocacion {
  /** Lleva puntos del marco de origen al de destino. */
  readonly matriz: Matrix4;
  readonly pasos: readonly Paso[];
  /** Alguna registración de la cadena es provisional (§6: automática y sin firmar). */
  readonly provisional: boolean;
  /** Ninguna registración de la cadena la ha verificado una persona. */
  readonly sinVerificar: boolean;
}

/** La matriz de una registración. El manifiesto la escribe por filas; three la quiere así en `set`. */
function matrizDe(r: Registro): Matrix4 {
  const t = r.transform_4x4_row_major;
  if (t.length !== 16 || !t.every(Number.isFinite)) {
    throw new Error(`La registración \`${r.id}\` no trae una matriz 4×4 válida`);
  }
  return new Matrix4().set(
    t[0]!, t[1]!, t[2]!, t[3]!,
    t[4]!, t[5]!, t[6]!, t[7]!,
    t[8]!, t[9]!, t[10]!, t[11]!,
    t[12]!, t[13]!, t[14]!, t[15]!,
  );
}

/**
 * Cómo se lleva `marco` a `destino`, o `null` si ninguna cadena de registraciones los une. El
 * camino es el MÁS CORTO: cada salto añade el error de una registración. Entre dos igual de
 * cortos, el de ids menores leídos desde `marco`, que es la regla del lector de referencia: el
 * resultado no puede depender del orden en que alguien escribió la lista.
 */
export function coloca(m: Manifiesto, marco: string, destino: string): Colocacion | null {
  // Las registraciones que tocan un marco. Recorrida al revés, una registración es su inversa.
  const desde = (f: string): (Paso & { readonly hacia: string })[] => m.registrations.flatMap((r) => [
    ...(r.source_frame === f ? [{ registro: r, invertido: false, hacia: r.target_frame }] : []),
    ...(r.target_frame === f ? [{ registro: r, invertido: true, hacia: r.source_frame }] : []),
  ]);
  // A cuántos saltos está cada marco. Un `Map` se recorre incluyendo lo que se le va añadiendo,
  // así que esto es una búsqueda en anchura.
  const saltos = new Map([[destino, 0]]);
  for (const [f, n] of saltos) {
    for (const { hacia } of desde(f)) if (!saltos.has(hacia)) saltos.set(hacia, n + 1);
  }
  if (!saltos.has(marco)) return null;

  const pasos: Paso[] = [];
  const matriz = new Matrix4();
  for (let f = marco; f !== destino;) {
    const { registro, invertido, hacia } = desde(f)
      .filter((p) => saltos.get(p.hacia) === saltos.get(f)! - 1)
      .reduce((a, b) => (b.registro.id < a.registro.id ? b : a));
    const paso = matrizDe(registro);
    if (invertido) paso.invert();
    matriz.premultiply(paso);
    pasos.push({ registro, invertido });
    f = hacia;
  }
  return {
    matriz,
    pasos,
    provisional: pasos.some((p) => esProvisional(p.registro)),
    sinVerificar: pasos.some((p) => !p.registro.verified_by),
  };
}

/** Un punto del destino de `c` visto desde su origen: las mismas registraciones, al revés. */
export function alReves(c: Colocacion, p: Vector3): Vector3 {
  return p.clone().applyMatrix4(c.matriz.clone().invert());
}

/** Una cámara del marco de origen de `c`, en el de destino. */
export const mueveCamara = (v: Camara, { matriz: m }: Colocacion): Camara => ({ ...v,
  position: new Vector3().fromArray(v.position).applyMatrix4(m).toArray(),
  target: new Vector3().fromArray(v.target).applyMatrix4(m).toArray(),
  up: new Vector3().fromArray(v.up).transformDirection(m).toArray() });

/** Los marcos de lo que se dibuja de una visita. */
export interface MarcosDeVisita {
  /** En el que se dibuja todo. */
  readonly escena: string;
  /** En el que viaja lo principal. Sólo es otro si hubo que colocarlo para dibujarlo. */
  readonly origen: string;
}

/**
 * En qué marco se dibuja lo que da `uos`: todo lo demás se coloca respecto a él.
 *
 * Es el de la apariencia, porque el rasterizador de splats no sabe mover gaussianas, o el del
 * escaneo si no la hay. Casi siempre coincide con el canónico; en la segunda visita de un contenedor
 * no, porque cada escaneo tiene el suyo. A falta de los dos, el canónico si las capas llegan a él.
 */
export async function marcosDe(uos: UosLoader): Promise<MarcosDeVisita> {
  const m = uos.manifiesto, canonico = m.canonical_frame.id;
  const capas = uos.de('mesh_gs_scene').filter((a) => !a.external);
  let principal = capas.find((a) => a.media_type === 'model/gltf-binary');
  for (const a of capas) {
    const d = await uos.sidecar<DescriptorGS>(a);
    if (d && clasificaCapa(d, uos.canonico)?.apariencia) { principal = a; break; }
  }
  if (principal) return { escena: principal.frame, origen: principal.frame };
  const origen = capas[0]?.frame ?? canonico;
  return { escena: alcanzablesDesdeCanonico(m).alcanzables.has(origen) ? canonico : origen, origen };
}

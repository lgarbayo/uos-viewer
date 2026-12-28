/**
 * Lo que decide cómo se enseñan dos visitas lado a lado, sin tocar el render.
 *
 * ⚠️ **Aquí no se calcula ninguna diferencia entre ellas**, ni aquí ni en ningún otro sitio. Decir
 * qué ha cambiado —en milímetros o con un mapa de colores— es una función de producto sanitario.
 */

import type { Manifiesto, Visita } from '../uos/Manifest';
import { BlobReader } from '../uos/Reader';
import { UosLoader } from '../uos/UosLoader';
import { porFecha, visitasConModelo, visitasDe } from '../uos/Visitas';
import type { Abierto, Caso, VistaJSON } from './Caso';
import { coloca, type Colocacion } from './Marcos';

/** Un lado de la pantalla. */
export type Contenido =
  | { readonly fase: 'vacio' | 'abriendo' }
  | { readonly fase: 'error'; readonly mensaje: string }
  | ({ readonly fase: 'abierto' } & Abierto);

/** Abre un fichero por su visita más reciente que traiga algo que dibujar. */
export async function abreFichero(fichero: File): Promise<Contenido> {
  try {
    const uos = await UosLoader.abrir(new BlobReader(fichero));
    const m = uos.manifiesto;
    return { fase: 'abierto', fichero, uos,
      visita: visitasConModelo(m).at(-1) ?? visitasDe(m).at(-1) ?? null };
  } catch (e) {
    return { fase: 'error', mensaje: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Qué va a cada lado al abrir uno o dos ficheros, de la visita más antigua a la más reciente.
 *
 * Uno solo da un lado, o dos si trae más de una visita con modelo. Dos ficheros dan un lado cada
 * uno, y si uno no se puede abrir el otro se enseña igual.
 */
export async function abreFicheros(ficheros: readonly File[]): Promise<Contenido[]> {
  const lados = await Promise.all(ficheros.map(abreFichero));
  const [a, b] = lados;
  if (a && b) return despues(a, b) ? [b, a] : lados;
  const otra = a?.fase === 'abierto' && a.visita && acompanante(a.uos.manifiesto, a.visita);
  return otra ? [{ ...a, visita: otra }, a] : lados;
}

/** Si la visita de `a` es posterior a la de `b`. Sin dos fechas que comparar, no. */
export const despues = (a: Contenido, b: Contenido): boolean => a.fase === 'abierto'
  && b.fase === 'abierto' && !!a.visita && !!b.visita && porFecha(a.visita, b.visita) > 0;

/** Con qué visita del mismo contenedor se enseña `v`: la anterior y, si es la primera, la siguiente. */
export function acompanante(m: Manifiesto, v: Visita): Visita | null {
  const todas = visitasConModelo(m);
  const i = todas.findIndex((x) => x.id === v.id);
  return todas[i - 1] ?? todas[i + 1] ?? null;
}

/**
 * Cómo se lleva la escena de `a` a la de `b`, o `null` si nadie ha declarado cómo.
 *
 * ⚠️ **Que dos marcos se llamen igual no une nada; sólo une una registración.** Un marco sólo existe
 * dentro de su contenedor, y todos los del mismo emisor se llaman igual. Y dentro de uno, dos visitas
 * que declaran el mismo marco tampoco están en el mismo sitio: el spec lo dice falso siempre, porque
 * entre una y otra el paciente se movió o le cambió la mordida.
 *
 * Los pasos son los que van de lo que se ve en un lado a lo que se ve en el otro, aunque cada uno
 * se haya dibujado ya en el canónico: si las dos coinciden es por esas registraciones.
 */
export function union(a: Caso, b: Caso): Colocacion | null {
  if (a.uos !== b.uos) return null;
  const m = a.manifiesto;
  try {
    const pasos = coloca(m, a.marcos.origen, b.marcos.origen);
    const escena = coloca(m, a.marcos.escena, b.marcos.escena);
    return pasos?.pasos.length && escena ? { ...pasos, matriz: escena.matriz } : null;
  } catch {
    // Una registración sin una matriz válida no une nada.
    return null;
  }
}

/** La misma vista en los dos lados. */
export interface VistaDoble {
  readonly label: string;
  readonly a: VistaJSON | null;
  readonly b: VistaJSON | null;
}

/**
 * Las vistas que se pueden poner en los dos lados a la vez. Con los marcos unidos vale cualquiera,
 * porque la cámara de un lado se lleva al otro; sin unir, sólo las que guardan los dos.
 *
 * Se emparejan por id y, si no, por nombre: dentro de un contenedor los ids no se pueden repetir, y
 * el spec no dice cómo se marca que dos vistas son la misma en dos visitas.
 */
export function vistasDobles(a: Caso, b: Caso, unidos: boolean): VistaDoble[] {
  const nombre = (v: VistaJSON): string => v.label.trim().toLowerCase();
  const pareja = (v: VistaJSON): VistaJSON | null => b.generales.find((w) => w.id === v.id)
    ?? b.generales.find((w) => nombre(w) === nombre(v)) ?? null;
  const dobles: VistaDoble[] = a.generales.map((v) => ({ label: v.label, a: v, b: pareja(v) }));
  if (!unidos) return dobles.filter((v) => v.b);
  const yaEstan = new Set(dobles.map((v) => v.b));
  return [...dobles, ...b.generales.filter((v) => !yaEstan.has(v))
    .map((v) => ({ label: v.label, a: null, b: v }))];
}

/** Lo mismo con la vista de una pieza. `null` si no se puede poner en los dos lados. */
export function vistaDoblePieza(a: Caso, b: Caso, unidos: boolean, fdi: number): VistaDoble | null {
  const va = a.vistaDePieza.get(fdi) ?? null, vb = b.vistaDePieza.get(fdi) ?? null;
  return (unidos ? va || vb : va && vb) ? { label: '', a: va, b: vb } : null;
}

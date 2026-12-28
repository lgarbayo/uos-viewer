/**
 * La serie DICOM de un CBCT: comprobar que es la del caso y sacar tres cortes de un punto.
 *
 * Los ficheros pueden venir de dentro del `.uos` o de una carpeta que abre el usuario. Da
 * igual: el manifiesto declara cada corte por su contenido, y aquí **sólo se enseña lo que
 * coincide con esa declaración**. Los nombres de los ficheros no se miran ni salen de aquí.
 *
 * ⚠️ **Nunca se inventa imagen.** Un CBCT puede llegar con cortes sueltos. El corte axial es
 * siempre uno de verdad, el más próximo, y se dice a cuánto está. En el coronal y el sagital
 * cada corte ocupa su altura y su grosor, y lo que queda entre dos cortes va vacío (`NaN`).
 */

import {
  CabeceraCortada, esDicom, leeCabeceraDicom, leeCorteDicom, motivoIlegible, pixelesDe,
  type CabeceraCorte, type CorteDicom, type Vec3, type Ventana,
} from './Dicom';
import { sha256Hex } from './Huella';
import type { ParteAsset } from './Manifest';
import type { Reader } from './Reader';

/** Milímetros que se enseñan a cada lado del centro. */
export const MEDIO_LADO = 25;
/** Diferencia, en mm, por debajo de la cual dos posiciones son la misma. */
const TOLERANCIA = 1e-3;

/** El sidecar `volume/<id>.volume.json` (§5.2), lo que se usa de él. */
export interface DescriptorVolumen {
  readonly frame: string;
  /** Columnas, filas y cortes. */
  readonly dimensions: readonly number[];
  /** Entre columnas, entre filas y entre cortes. */
  readonly spacing_mm: readonly number[];
  /** Las dos direcciones de `ImageOrientationPatient` y su producto. */
  readonly orientation: readonly (readonly number[])[];
  readonly origin_mm: readonly number[] | null;
  readonly rescale: { readonly slope: number; readonly intercept: number };
  readonly value_range?: readonly number[] | null;
  /** La altura de cada corte. Los contenedores de antes de octubre de 2026 no la traen. */
  readonly slice_positions_mm?: readonly number[];
}

/** Cuántos cortes se quedan fuera por cada motivo. */
export type Omitidos = ReadonlyMap<string, number>;

export interface ResumenSerie {
  readonly declarados: number;
  /** Los que están y se pueden enseñar. */
  readonly encontrados: number;
  readonly omitidos: Omitidos;
  /** Con qué ventana empezar: la que propone el equipo o, si no propone, todos los grises. */
  readonly ventana: Ventana;
}

export interface Imagen {
  readonly ancho: number;
  readonly alto: number;
  /** Milímetros por píxel, a lo ancho y a lo alto. */
  readonly paso: readonly [number, number];
  /** Por filas, en grises reescalados. `NaN` donde no hay imagen. */
  readonly gris: Float32Array;
}

/** Los tres cortes que pasan por un punto, en convención radiológica: la derecha, a la izquierda. */
export interface TresCortes {
  /** Un corte de verdad: de derecha a izquierda del paciente y de delante hacia atrás. */
  readonly axial: Imagen;
  /** De derecha a izquierda y de arriba abajo. */
  readonly coronal: Imagen;
  /** De delante hacia atrás y de arriba abajo. */
  readonly sagital: Imagen;
  /** A cuánto del centro está el corte axial, en mm. Positivo si está más arriba. */
  readonly desvio: number;
  readonly leidos: number;
  /** De ésos, cuántos vienen de un fichero que cambió sin que cambiaran sus píxeles. */
  readonly reescritos: number;
  readonly omitidos: Omitidos;
}

export type Avance = (hechos: number, total: number) => void;

interface Corte {
  readonly fichero: Reader;
  readonly parte: ParteAsset;
  readonly z: number;
}

export class SerieCbct {
  private constructor(
    private readonly volumen: DescriptorVolumen,
    private readonly cortes: readonly Corte[],
    /** Lo que ocupa cada corte de alto. */
    private readonly grosor: number,
    readonly resumen: ResumenSerie,
  ) {}

  /**
   * Busca entre `ficheros` los cortes que declara el manifiesto. Le bastan las cabeceras, salvo
   * que haya que reconocerlos por sus píxeles. Lanza con el motivo si ninguno es del caso o si no
   * se pueden enseñar.
   */
  static async abre(
    partes: readonly ParteAsset[], volumen: DescriptorVolumen, ficheros: readonly Reader[],
    avanza: Avance = () => {},
  ): Promise<SerieCbct> {
    const falta = (['dimensions', 'spacing_mm', 'orientation', 'origin_mm', 'rescale'] as const)
      .filter((k) => !volumen[k]);
    if (falta.length) {
      throw new Error(`el descriptor del CBCT no trae ${falta.map((k) => `\`${k}\``).join(', ')}, ` +
        'y sin eso no se sabe dónde va cada corte');
    }
    rejillaDe(volumen, [0, 0, 0]); // lanza si la serie no está en axial
    const leidos: { fichero: Reader; cabecera: CabeceraCorte }[] = [];
    let fallo: string | null = null;
    for (const [i, fichero] of ficheros.entries()) {
      try {
        const cabecera = await cabeceraDe(fichero);
        if (cabecera) leidos.push({ fichero, cabecera });
      } catch (e) {
        fallo ??= mensajeDe(e);
      }
      avanza(i + 1, ficheros.length);
    }
    if (!leidos.length) throw new Error(fallo ?? 'aquí no hay ningún corte DICOM');

    const porUid = new Map(partes.map((p) => [p.sop_instance_uid, p]));
    const suyos = new Map<ParteAsset, (typeof leidos)[number]>(); // uno repetido cuenta una vez
    for (const l of leidos) {
      const parte = l.cabecera.sopInstanceUid && porUid.get(l.cabecera.sopInstanceUid);
      if (parte) suyos.set(parte, l);
    }
    // Sin ningún identificador en común puede ser una copia anonimizada, que los cambia. Los
    // píxeles lo dicen, pero hay que leerlos: sólo los de los cortes que encajan en el volumen.
    if (!suyos.size) {
      const posibles = leidos.filter((l) => desacuerdo(l.cabecera, volumen) === null);
      let deAlguien = false;
      for (const [i, l] of posibles.entries()) {
        const es = await reconoce(l.fichero, partes.filter((p) => !suyos.has(p))).catch(() => null);
        if (es) {
          suyos.set(es.parte, l);
          deAlguien ||= !esLiso(es.dicom);
        }
        avanza(i + 1, posibles.length);
      }
      // ⚠️ Un corte liso es igual en cualquier serie del mismo aparato: que coincidan sólo ésos no
      // dice que la carpeta sea la del caso.
      if (!deAlguien) suyos.clear();
    }
    if (!suyos.size) {
      throw new Error(`no es la serie de este caso: de los ${leidos.length} cortes que hay, ` +
        `ninguno es de los ${partes.length} que declara el contenedor`);
    }
    const buenos: Corte[] = [];
    const omitidos = new Map<string, number>();
    for (const [parte, { fichero, cabecera }] of suyos) {
      const pega = motivoIlegible(cabecera) ?? desacuerdo(cabecera, volumen);
      if (pega) suma(omitidos, pega);
      else buenos.push({ fichero, parte, z: cabecera.posicion![2] });
    }
    if (!buenos.length) throw new Error([...omitidos.keys()][0]);
    const { ventana, grosor } = suyos.get(buenos[0]!.parte)!.cabecera;
    const [oscuro, claro] = volumen.value_range ?? [-1000, 3095]; // los de un CBCT de 12 bits
    const altos = [saltoHabitual(buenos.map((c) => c.z)), grosor, volumen.spacing_mm[2]];
    return new SerieCbct(volumen, buenos, Math.min(...altos.filter((a) => a && a > 0) as number[]),
      { declarados: partes.length, encontrados: buenos.length, omitidos,
        ventana: ventana ?? { nivel: (oscuro! + claro!) / 2, ancho: claro! - oscuro! } });
  }

  /**
   * Los tres cortes que pasan por `centro`, en el marco del CBCT.
   *
   * Lee cada corte cercano entero —su huella lo exige—, se queda con la fila y la columna que
   * hacen falta y lo suelta: la memoria no crece con el tamaño de la serie. Devuelve `null` si
   * `sigue` dice que ya no hace falta.
   */
  async enTorno(
    centro: Vec3, avanza: Avance = () => {}, sigue: () => boolean = () => true,
  ): Promise<TresCortes | null> {
    const r = rejillaDe(this.volumen, centro);
    const lejos = (c: { z: number }) => Math.abs(c.z - centro[2]);
    const cerca = this.cortes.filter((c) => lejos(c) <= MEDIO_LADO + this.grosor)
      .sort((a, b) => lejos(a) - lejos(b));
    if (!cerca.length || r.indice(0, 0) < 0) throw new Error('el CBCT no llega hasta esta pieza');

    const [mx, my] = [Math.round(MEDIO_LADO / r.paso[0]), Math.round(MEDIO_LADO / r.paso[1])];
    const { slope, intercept } = this.volumen.rescale;
    const lineas: { z: number; x: Float32Array; y: Float32Array }[] = [];
    let axial: Imagen | null = null;
    let reescritos = 0;
    const omitidos = new Map<string, number>();
    for (const [k, corte] of cerca.entries()) {
      if (!sigue()) return null;
      try {
        const es = await reconoce(corte.fichero, [corte.parte]);
        if (!es) throw new Error('sus píxeles no son los que declara el contenedor');
        if (es.reescrito && !this.volumen.slice_positions_mm) {
          throw new Error('su fichero cambió, y el contenedor no declara su altura');
        }
        const px = pixelesDe(es.dicom);
        const gris = (i: number, j: number): number => {
          const donde = r.indice(i, j);
          return donde < 0 ? NaN : px[donde]! * slope + intercept;
        };
        lineas.push({ z: corte.z,
          x: Float32Array.from({ length: 2 * mx + 1 }, (_, i) => gris(i - mx, 0)),
          y: Float32Array.from({ length: 2 * my + 1 }, (_, j) => gris(0, j - my)) });
        axial ??= imagen(2 * mx + 1, 2 * my + 1, r.paso, (i, j) => gris(i - mx, j - my));
        if (es.reescrito) reescritos++;
      } catch (e) {
        suma(omitidos, mensajeDe(e));
      }
      avanza(k + 1, cerca.length);
    }
    if (!axial) throw new Error(`no se puede enseñar ningún corte de esta zona: ${[...omitidos.keys()][0]}`);

    // De arriba abajo. Cada altura es del corte que la ocupa, si alguno la ocupa: el margen de
    // una milésima evita que el redondeo deje una raya entre dos cortes seguidos.
    const pasoZ = Math.min(...r.paso, this.grosor);
    const mz = Math.round(MEDIO_LADO / pasoZ);
    const aCadaAltura = Array.from({ length: 2 * mz + 1 }, (_, k) => {
      const z = centro[2] + (mz - k) * pasoZ;
      const l = lineas.reduce((a, b) => Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a);
      return Math.abs(l.z - z) <= this.grosor / 2 + TOLERANCIA ? l : null;
    });
    return {
      axial,
      coronal: imagen(2 * mx + 1, 2 * mz + 1, [r.paso[0], pasoZ], (i, k) => aCadaAltura[k]?.x[i] ?? NaN),
      sagital: imagen(2 * my + 1, 2 * mz + 1, [r.paso[1], pasoZ], (j, k) => aCadaAltura[k]?.y[j] ?? NaN),
      desvio: lineas[0]!.z - centro[2], leidos: lineas.length, reescritos, omitidos,
    };
  }
}

/** La cabecera de un corte, leyendo sólo el principio del fichero. `null` si no es DICOM. */
async function cabeceraDe(f: Reader): Promise<CabeceraCorte | null> {
  const total = await f.size();
  for (let largo = 4096; ; largo *= 16) {
    const principio = await f.slice(0, Math.min(largo, total));
    if (!esDicom(principio)) return null;
    try {
      return leeCabeceraDicom(principio);
    } catch (e) {
      if (!(e instanceof CabeceraCortada)) throw e;
      // Entero y sin píxeles: un informe o un índice DICOM, no un corte.
      if (largo >= total) return null;
    }
  }
}

/**
 * Lee un corte entero y dice cuál de `partes` es, por su contenido. `null` si no es ninguna.
 *
 * `reescrito`: el fichero ya no es byte a byte el declarado, pero sus píxeles sí. Es lo que pasa
 * al anonimizar una serie, que cambia la cabecera y no la imagen.
 */
async function reconoce(
  f: Reader, partes: readonly ParteAsset[],
): Promise<{ dicom: CorteDicom; parte: ParteAsset; reescrito: boolean } | null> {
  const bytes = await f.slice(0, await f.size());
  const huella = await sha256Hex(bytes);
  const igual = partes.find((p) => p.sha256 === huella);
  const dicom = leeCorteDicom(bytes);
  if (igual) return { dicom, parte: igual, reescrito: false };
  const pixeles = await sha256Hex(dicom.pixelData);
  const misma = partes.find((p) => p.pixel_data_sha256 === pixeles);
  return misma ? { dicom, parte: misma, reescrito: true } : null;
}

/** ¿Son iguales todos los píxeles, como en un corte que sólo tiene aire? */
function esLiso(d: CorteDicom): boolean {
  if (motivoIlegible(d)) return false;
  const px = pixelesDe(d);
  return px.every((v) => v === px[0]);
}

/**
 * En qué contradice la cabecera de un corte a lo que declara el contenedor, o `null`.
 *
 * ⚠️ Que los píxeles sean los mismos no dice que estén en el mismo sitio: la huella no cubre la
 * posición ni la escala de grises (§Volume). Un corte que ahora dice otra cosa no se enseña.
 */
function desacuerdo(c: CabeceraCorte, v: DescriptorVolumen): string | null {
  const iguales = (a: readonly number[], b: readonly number[], margen = TOLERANCIA): boolean =>
    a.every((x, i) => Math.abs(x - b[i]!) <= margen);
  const no = (que: string): string => `su cabecera declara ${que} que no es la del contenedor`;
  if (!iguales([c.columnas, c.filas], v.dimensions)
    || !c.espaciado || !iguales([c.espaciado[1], c.espaciado[0]], v.spacing_mm)) return no('una medida');
  const { posicion: p, orientacion: o } = c;
  if (!p || !o || !iguales([p[0], p[1]], v.origin_mm!)
    || !iguales([...o.fila, ...o.columna], v.orientation.flat())
    || v.slice_positions_mm?.every((z) => !iguales([z], [p[2]]))) return no('una posición');
  return iguales([c.pendiente, c.ordenada], [v.rescale.slope, v.rescale.intercept], 1e-6)
    ? null : no('una escala de grises');
}

/** Cómo se va de la pieza a los píxeles de un corte. Todos los de la serie comparten rejilla. */
interface Rejilla {
  /** Milímetros por píxel hacia la izquierda del paciente y hacia atrás. */
  readonly paso: readonly [number, number];
  /** Dónde está el píxel que cae `i` pasos a la izquierda y `j` hacia atrás, o -1 si está fuera. */
  indice(i: number, j: number): number;
}

function rejillaDe(v: DescriptorVolumen, centro: Vec3): Rejilla {
  const [fila, columna] = v.orientation as [number[], number[]];
  // Hacia dónde crecen las columnas y las filas: un eje del paciente, o la serie no es axial.
  if ([fila, columna].some((d) => Math.max(Math.abs(d[0]!), Math.abs(d[1]!)) < 0.9999)) {
    throw new Error('la serie no está cortada en axial, y este visor sólo lee las que lo están');
  }
  const [ux, uy, vx, vy] = [fila[0]!, fila[1]!, columna[0]!, columna[1]!].map(Math.round) as Cuatro;
  const [columnas, filas] = v.dimensions as [number, number];
  const [entreColumnas, entreFilas] = v.spacing_mm as [number, number];
  const [dx, dy] = [centro[0] - v.origin_mm![0]!, centro[1] - v.origin_mm![1]!];
  const c0 = Math.round((dx * ux + dy * uy) / entreColumnas);
  const f0 = Math.round((dx * vx + dy * vy) / entreFilas);
  return {
    paso: ux ? [entreColumnas, entreFilas] : [entreFilas, entreColumnas],
    indice(i, j) {
      const c = c0 + i * ux + j * uy, f = f0 + i * vx + j * vy;
      return c >= 0 && c < columnas && f >= 0 && f < filas ? f * columnas + c : -1;
    },
  };
}
type Cuatro = [number, number, number, number];

/** El salto que más se repite entre cortes vecinos, o `null` si sólo hay uno. */
function saltoHabitual(alturas: readonly number[]): number | null {
  const z = [...alturas].sort((a, b) => a - b);
  const veces = new Map<number, number>();
  for (let i = 1; i < z.length; i++) {
    const salto = Math.round((z[i]! - z[i - 1]!) / TOLERANCIA) * TOLERANCIA;
    if (salto > 0) veces.set(salto, (veces.get(salto) ?? 0) + 1);
  }
  return [...veces].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
}

function imagen(
  ancho: number, alto: number, paso: readonly [number, number], valor: (i: number, j: number) => number,
): Imagen {
  const gris = new Float32Array(ancho * alto);
  for (let j = 0; j < alto; j++) for (let i = 0; i < ancho; i++) gris[j * ancho + i] = valor(i, j);
  return { ancho, alto, paso, gris };
}

const mensajeDe = (e: unknown): string => e instanceof Error ? e.message : String(e);

function suma(cuentas: Map<string, number>, motivo: string): void {
  cuentas.set(motivo, (cuentas.get(motivo) ?? 0) + 1);
}

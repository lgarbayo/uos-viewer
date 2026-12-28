/**
 * Una serie DICOM INVENTADA: la que exportaría un CBCT de la arcada sintética.
 *
 * ⚠️ Lleva un nombre de paciente y una fecha de nacimiento, inventados también: los tests los
 * buscan en todo lo que sale del lector, para comprobar que no aparecen en ningún sitio.
 */

import { leeCorteDicom } from '../../src/uos/Dicom';
import type { DescriptorVolumen } from '../../src/uos/Serie';
import { Arcada, type Vec3 } from './arcada';
import { sha256, type ParteSintetica } from './contenedor';

export const PACIENTE = 'PACIENTE^INVENTADO';
export const NACIMIENTO = '19010101';

export const EXPLICITO = '1.2.840.10008.1.2.1';
export const IMPLICITO = '1.2.840.10008.1.2';
export const JPEG_SIN_PERDIDA = '1.2.840.10008.1.2.4.70';

/** Etiqueta, tipo y valor. Un `Uint8Array` va tal cual. */
export type Elemento = readonly [etiqueta: number, vr: string, valor: string | number | Uint8Array];

const u16 = (...v: number[]): Uint8Array => new Uint8Array(new Uint16Array(v).buffer);
const u32 = (v: number): Uint8Array => new Uint8Array(new Uint32Array([v]).buffer);
const ascii = (s: string): Uint8Array => new TextEncoder().encode(s);

export function pega(...trozos: readonly Uint8Array[]): Uint8Array {
  const todo = new Uint8Array(trozos.reduce((s, t) => s + t.length, 0));
  let o = 0;
  for (const t of trozos) { todo.set(t, o); o += t.length; }
  return todo;
}

function elemento([etiqueta, vr, valor]: Elemento, implicito: boolean): Uint8Array {
  const crudo = typeof valor === 'number' ? u16(valor) : typeof valor === 'string' ? ascii(valor) : valor;
  // Todo valor ocupa un número par de bytes: los identificadores se rellenan con 0; el resto, con espacio.
  const v = crudo.length % 2 ? pega(crudo, Uint8Array.of(vr === 'UI' ? 0 : 32)) : crudo;
  const tag = u16(etiqueta >>> 16, etiqueta & 0xffff);
  if (implicito) return pega(tag, u32(v.length), v);
  return ['OB', 'OW', 'SQ', 'UN'].includes(vr) ? pega(tag, ascii(vr), u16(0), u32(v.length), v)
    : pega(tag, ascii(vr), u16(v.length), v);
}

const ITEM = (v: Uint8Array): Uint8Array => pega(u16(0xfffe, 0xe000), u32(v.length), v);
const FIN = pega(u16(0xfffe, 0xe0dd), u32(0));

/** El valor de PixelData de una imagen comprimida: una tabla de posiciones vacía y la imagen. */
export const encapsula = (imagen: Uint8Array): Uint8Array =>
  pega(ITEM(new Uint8Array(0)), ITEM(imagen.length % 2 ? pega(imagen, Uint8Array.of(0)) : imagen));

/** Un fichero DICOM con esos elementos. `pixeles` es el valor de PixelData, ya encapsulado o no. */
export function escribeDicom(
  elementos: readonly Elemento[], pixeles: Uint8Array | null, sintaxis = EXPLICITO,
): Uint8Array {
  const implicito = sintaxis === IMPLICITO;
  const meta = pega(elemento([0x00020001, 'OB', Uint8Array.of(0, 1)], false),
    elemento([0x00020010, 'UI', sintaxis], false));
  const comprimida = !implicito && sintaxis !== EXPLICITO;
  return pega(new Uint8Array(128), ascii('DICM'),
    u16(0x0002, 0), ascii('UL'), u16(4), u32(meta.length), meta,
    ...elementos.map((e) => elemento(e, implicito)),
    ...(pixeles === null ? [] : comprimida
      ? [u16(0x7fe0, 0x0010), ascii('OB'), u16(0), u32(0xffffffff), pixeles, FIN]
      : [elemento([0x7fe00010, 'OW', pixeles], implicito)]));
}

export interface OpcionesSerie {
  readonly arcada?: Arcada;
  /** Milímetros por píxel. */
  readonly paso?: number;
  /** Dónde está cada corte, en mm. */
  readonly alturas?: readonly number[];
  readonly grosor?: number;
  /** Distingue los identificadores de una serie de los de otra. */
  readonly serie?: number;
  readonly sintaxis?: string;
}

/** La esquina de los cortes, y hasta dónde llegan: la arcada entera con algo de aire. */
const DESDE: Vec3 = [-45, -40, -8], HASTA: Vec3 = [45, 40, 34];
/** Lo que se guarda es `gris + 1000`: así el aire es 0 y cabe sin signo, como en los de verdad. */
const ORDENADA = -1000;

/** De abajo arriba, una altura cada `paso` mm. */
export const alturasSeguidas = (paso: number): number[] => Array.from(
  { length: Math.floor((HASTA[2] - DESDE[2]) / paso) + 1 }, (_, i) => +(DESDE[2] + i * paso).toFixed(3));

export function serieSintetica(o: OpcionesSerie = {}): ParteSintetica[] {
  const { arcada = new Arcada(), paso = 1, serie = 1, sintaxis = EXPLICITO } = o;
  const alturas = o.alturas ?? alturasSeguidas(paso);
  const [columnas, filas] = medidas(paso);
  // Por columnas de aire a hueso: buscar los dientes de cada vertical es lo caro.
  const cortes = alturas.map(() => new Uint16Array(columnas * filas));
  for (let f = 0; f < filas; f++) {
    for (let c = 0; c < columnas; c++) {
      arcada.grisesDeColumna(DESDE[0] + c * paso, DESDE[1] + f * paso, alturas)
        .forEach((g, k) => { cortes[k]![f * columnas + c] = Math.round(g) - ORDENADA; });
    }
  }
  return cortes.map((px, k) => {
    const pixeles = new Uint8Array(px.buffer);
    const uid = `2.25.${serie}000${k + 1}`;
    return {
      nombre: `corte_${String(k).padStart(4, '0')}.dcm`,
      datos: escribeDicom(cabecera({ uid, serie, numero: k + 1, paso, filas, columnas,
        z: alturas[k]!, grosor: o.grosor ?? paso }), pixeles, sintaxis),
      sop_instance_uid: uid,
      pixel_data_sha256: sha256(pixeles),
    };
  });
}

const medidas = (paso: number): [number, number] =>
  [Math.round((HASTA[0] - DESDE[0]) / paso) + 1, Math.round((HASTA[1] - DESDE[1]) / paso) + 1];

export interface DatosCorte {
  readonly uid: string;
  readonly serie: number;
  readonly numero: number;
  readonly paso: number;
  readonly filas: number;
  readonly columnas: number;
  readonly z: number;
  readonly grosor: number;
}

export function cabecera(d: DatosCorte): Elemento[] {
  return [
    [0x00080016, 'UI', '1.2.840.10008.5.1.4.1.1.2'],
    [0x00080018, 'UI', d.uid],
    [0x00080060, 'CS', 'CT'],
    [0x00100010, 'PN', PACIENTE],
    [0x00100030, 'DA', NACIMIENTO],
    [0x00180050, 'DS', String(d.grosor)],
    [0x0020000d, 'UI', `2.25.${d.serie}1`],
    [0x0020000e, 'UI', `2.25.${d.serie}2`],
    [0x00200013, 'IS', String(d.numero)],
    [0x00200032, 'DS', `${DESDE[0]}\\${DESDE[1]}\\${d.z}`],
    [0x00200037, 'DS', '1\\0\\0\\0\\1\\0'],
    [0x00200052, 'UI', `2.25.${d.serie}3`],
    [0x00280002, 'US', 1],
    [0x00280004, 'CS', 'MONOCHROME2'],
    [0x00280010, 'US', d.filas],
    [0x00280011, 'US', d.columnas],
    [0x00280030, 'DS', `${d.paso}\\${d.paso}`],
    [0x00280100, 'US', 16],
    [0x00280101, 'US', 16],
    [0x00280102, 'US', 15],
    [0x00280103, 'US', 0],
    [0x00281050, 'DS', '1000'],
    [0x00281051, 'DS', '4000'],
    [0x00281052, 'DS', String(ORDENADA)],
    [0x00281053, 'DS', '1'],
  ];
}

/** El sidecar que escribiría el emisor para esa serie. */
export function descriptorDe(o: OpcionesSerie, marco: string): DescriptorVolumen {
  const paso = o.paso ?? 1, alturas = o.alturas ?? alturasSeguidas(paso);
  const saltos = alturas.slice(1).map((z, i) => z - alturas[i]!).sort((a, b) => a - b);
  return {
    frame: marco,
    dimensions: [...medidas(paso), alturas.length],
    spacing_mm: [paso, paso, saltos[saltos.length >> 1] ?? paso],
    orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    origin_mm: [DESDE[0], DESDE[1], alturas[0]!],
    rescale: { slope: 1, intercept: ORDENADA },
    value_range: [-1000, 2600],
    slice_positions_mm: alturas,
  };
}

/** El mismo corte con otros elementos en la cabecera, u otros píxeles. */
export function reescribe(
  p: ParteSintetica, cambios: readonly Elemento[], pixeles?: Uint8Array,
): ParteSintetica {
  const c = leeCorteDicom(p.datos);
  const nuevos = new Map(cambios.map((e) => [e[0], e]));
  const elementos = cabecera({ uid: c.sopInstanceUid, serie: 1, numero: 1, paso: c.espaciado![0],
    filas: c.filas, columnas: c.columnas, z: c.posicion![2], grosor: c.grosor! });
  const px = pixeles ?? c.pixelData;
  return { nombre: p.nombre, pixel_data_sha256: sha256(px),
    sop_instance_uid: String(nuevos.get(0x00080018)?.[2] ?? c.sopInstanceUid),
    datos: escribeDicom(elementos.map((e) => nuevos.get(e[0]) ?? e), px, c.sintaxis) };
}

/**
 * Lo justo de DICOM para enseñar un corte de CBCT: dónde está, su escala de grises y sus píxeles.
 *
 * ⚠️ **Sólo mira las etiquetas técnicas de `TECNICAS`.** La cabecera de un corte lleva el nombre
 * del paciente, su fecha de nacimiento y la clínica. Este lector las SALTA por su longitud, sin
 * convertirlas en texto: lo que no se lee no puede acabar en la pantalla ni en la consola por
 * descuido. Por eso no devuelve «la cabecera», sino sólo los campos de `CabeceraCorte`.
 *
 * No es un lector DICOM general: lee cortes sueltos, en gris y de 16 bits. Lo que no sea eso se
 * dice con su nombre (`motivoIlegible`) y no se enseña.
 */

import { descomprimeJpegSinPerdida } from './JpegSinPerdida';

export type Vec3 = readonly [number, number, number];

export interface CabeceraCorte {
  readonly sopInstanceUid: string;
  /** `TransferSyntaxUID`: cómo están guardados los píxeles. */
  readonly sintaxis: string;
  readonly filas: number;
  readonly columnas: number;
  readonly componentes: number;
  readonly cuadros: number;
  readonly fotometrica: string;
  readonly bitsAsignados: number;
  readonly bitsGuardados: number;
  readonly bitAlto: number;
  readonly conSigno: boolean;
  /** Milímetros entre filas y entre columnas, en ese orden, como en DICOM. */
  readonly espaciado: readonly [number, number] | null;
  /** El centro del primer píxel, en mm y en LPS. */
  readonly posicion: Vec3 | null;
  /** Hacia dónde crecen las columnas (`fila`) y las filas (`columna`), como en DICOM. */
  readonly orientacion: { readonly fila: Vec3; readonly columna: Vec3 } | null;
  readonly grosor: number | null;
  readonly pendiente: number;
  readonly ordenada: number;
  /** La ventana que propone el equipo, en grises ya reescalados. */
  readonly ventana: Ventana | null;
}

export interface Ventana {
  readonly nivel: number;
  readonly ancho: number;
}

export interface CorteDicom extends CabeceraCorte {
  /** El valor de PixelData TAL COMO ESTÁ GUARDADO: es lo que resume `pixel_data_sha256`. */
  readonly pixelData: Uint8Array;
}

const PIXEL_DATA = 0x7fe00010;
const ITEM = 0xfffee000, FIN_ITEM = 0xfffee00d, FIN_SECUENCIA = 0xfffee0dd;
const SIN_LONGITUD = 0xffffffff;

/** Las que son un entero de 16 bits. */
const ENTERAS = new Set([
  0x00280002, 0x00280010, 0x00280011, // SamplesPerPixel, Rows, Columns
  0x00280100, 0x00280101, 0x00280102, 0x00280103, // BitsAllocated/Stored, HighBit, PixelRepr.
]);

/** Las únicas etiquetas que se convierten en un valor. Ninguna habla del paciente. */
const TECNICAS = new Set([
  ...ENTERAS,
  0x00020010, // TransferSyntaxUID
  0x00080018, // SOPInstanceUID
  0x00180050, // SliceThickness
  0x00200032, 0x00200037, // ImagePositionPatient, ImageOrientationPatient
  0x00280004, 0x00280008, 0x00280030, // PhotometricInterpretation, NumberOfFrames, PixelSpacing
  0x00281050, 0x00281051, 0x00281052, 0x00281053, // WindowCenter/Width, RescaleIntercept/Slope
]);

/** Las que en «explicit VR» llevan la longitud en 32 bits, tras dos bytes reservados. */
const VR_LARGAS = new Set(['OB', 'OD', 'OF', 'OL', 'OV', 'OW', 'SQ', 'SV', 'UC', 'UN', 'UR', 'UT', 'UV']);

const IMPLICITO = '1.2.840.10008.1.2';
const EXPLICITO = '1.2.840.10008.1.2.1';
const JPEG_SIN_PERDIDA = ['1.2.840.10008.1.2.4.57', '1.2.840.10008.1.2.4.70'];
/** Las dos en las que ni siquiera la cabecera se puede leer como las demás. */
const DEFLATE = '1.2.840.10008.1.2.1.99', BIG_ENDIAN = '1.2.840.10008.1.2.2';

/** Las que no se leen, para poder decir cuál es y no sólo su número. */
const OTRAS_SINTAXIS: ReadonlyMap<string, string> = new Map([
  [DEFLATE, 'Deflate'], [BIG_ENDIAN, 'big endian'],
  ['1.2.840.10008.1.2.4.50', 'JPEG con pérdida'], ['1.2.840.10008.1.2.4.51', 'JPEG con pérdida'],
  ['1.2.840.10008.1.2.4.80', 'JPEG-LS sin pérdida'], ['1.2.840.10008.1.2.4.81', 'JPEG-LS'],
  ['1.2.840.10008.1.2.4.90', 'JPEG 2000 sin pérdida'], ['1.2.840.10008.1.2.4.91', 'JPEG 2000'],
  ['1.2.840.10008.1.2.4.201', 'HTJ2K sin pérdida'], ['1.2.840.10008.1.2.4.202', 'HTJ2K sin pérdida'],
  ['1.2.840.10008.1.2.4.203', 'HTJ2K'], ['1.2.840.10008.1.2.5', 'RLE'],
]);

function motivoDeSintaxis(uid: string): string | null {
  if (uid === IMPLICITO || uid === EXPLICITO || JPEG_SIN_PERDIDA.includes(uid)) return null;
  return `la imagen viene en ${OTRAS_SINTAXIS.get(uid) ?? 'una sintaxis desconocida'} (${uid}), ` +
    'que este visor no lee';
}

/** Por qué no se pueden enseñar los píxeles de un corte, o `null` si se puede. */
export function motivoIlegible(c: CabeceraCorte): string | null {
  return motivoDeSintaxis(c.sintaxis)
    ?? (c.cuadros !== 1 ? `el fichero lleva ${c.cuadros} cortes juntos, y este visor los lee sueltos` : null)
    ?? (c.componentes !== 1 || c.fotometrica !== 'MONOCHROME2'
      ? `la imagen no es un gris de los que este visor lee (${c.fotometrica || 'sin declarar'})` : null)
    ?? (c.bitsAsignados !== 16 || c.bitAlto !== c.bitsGuardados - 1
      ? `la imagen guarda ${c.bitsAsignados} bits por píxel de una forma que este visor no lee` : null);
}

/** El trozo que se ha leído se acaba antes que la cabecera: hay que leer más. */
export class CabeceraCortada extends Error {}

/** ¿Empieza como un fichero DICOM? */
export function esDicom(b: Uint8Array): boolean {
  return b.length > 132 && b[128] === 0x44 && b[129] === 0x49 && b[130] === 0x43 && b[131] === 0x4d;
}

/** Lee la cabecera. `bytes` puede ser sólo el principio del fichero. */
export function leeCabeceraDicom(bytes: Uint8Array): CabeceraCorte {
  return lee(bytes).cabecera;
}

/** Lee el fichero entero, con sus píxeles tal como están guardados. */
export function leeCorteDicom(bytes: Uint8Array): CorteDicom {
  const { cabecera, desde, largo } = lee(bytes);
  // Comprimida, la imagen es una lista de trozos sin longitud total: acaba en su delimitador, que
  // no es parte del valor.
  const hasta = largo === SIN_LONGITUD ? finDeSecuencia(new Lector(bytes, desde, false)) - 8
    : desde + largo;
  if (hasta > bytes.length) throw new Error('el fichero se acaba antes que su imagen');
  return { ...cabecera, pixelData: bytes.subarray(desde, hasta) };
}

function lee(bytes: Uint8Array): { cabecera: CabeceraCorte; desde: number; largo: number } {
  if (!esDicom(bytes)) throw new Error('no es un fichero DICOM');
  const valores = new Map<number, string | number>();
  // El grupo 0002 va siempre en «explicit little-endian», y dice cómo va el resto.
  let l = new Lector(bytes, 132, false);
  while (l.grupo() === 0x0002) l.salta(l.cabecera(), valores);
  const sintaxis = String(valores.get(0x00020010) ?? IMPLICITO);
  if (sintaxis === DEFLATE || sintaxis === BIG_ENDIAN) throw new Error(motivoDeSintaxis(sintaxis)!);
  l = new Lector(bytes, l.p, sintaxis === IMPLICITO);
  for (;;) {
    const e = l.cabecera();
    if (e.etiqueta === PIXEL_DATA) {
      return { cabecera: interpreta(valores, sintaxis), desde: l.p, largo: e.largo };
    }
    l.salta(e, valores);
  }
}

interface Elemento {
  readonly etiqueta: number;
  readonly vr: string;
  readonly largo: number;
}

/** Recorre los elementos de un dataset little-endian y se queda sólo con los de `TECNICAS`. */
class Lector {
  private readonly vista: DataView;

  constructor(private readonly b: Uint8Array, public p: number, private readonly implicito: boolean) {
    this.vista = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }

  grupo(): number {
    this.exige(8);
    return this.vista.getUint16(this.p, true);
  }

  /** La cabecera del elemento en el que está. Deja el cursor en su valor. */
  cabecera(): Elemento {
    const etiqueta = this.grupo() * 0x10000 + this.vista.getUint16(this.p + 2, true);
    const vr = String.fromCharCode(this.b[this.p + 4]!, this.b[this.p + 5]!);
    // Los delimitadores de una secuencia no llevan VR en ninguna sintaxis.
    if (this.implicito || etiqueta >= ITEM) {
      this.p += 8;
      return { etiqueta, vr: '', largo: this.vista.getUint32(this.p - 4, true) };
    }
    if (!VR_LARGAS.has(vr)) {
      this.p += 8;
      return { etiqueta, vr, largo: this.vista.getUint16(this.p - 2, true) };
    }
    this.exige(12);
    this.p += 12;
    return { etiqueta, vr, largo: this.vista.getUint32(this.p - 4, true) };
  }

  /** Pasa al elemento siguiente, apuntando el valor de éste si es de los técnicos. */
  salta({ etiqueta, vr, largo }: Elemento, valores?: Map<number, string | number>): void {
    if (largo === SIN_LONGITUD) {
      // Una secuencia guardada como UN va por dentro en «implicit», vaya como vaya el resto.
      this.p = finDeSecuencia(vr === 'UN' ? new Lector(this.b, this.p, true) : this);
      return;
    }
    this.exige(largo);
    if (valores && TECNICAS.has(etiqueta)) {
      valores.set(etiqueta, ENTERAS.has(etiqueta) ? this.vista.getUint16(this.p, true)
        : String.fromCharCode(...this.b.subarray(this.p, this.p + largo)).replace(/\0+$/, '').trim());
    }
    this.p += largo;
  }

  private exige(n: number): void {
    if (this.p + n > this.b.length) throw new CabeceraCortada('la cabecera DICOM está a medias');
  }
}

/** Salta los ítems de una secuencia sin longitud. Devuelve dónde acaba, delimitador incluido. */
function finDeSecuencia(l: Lector): number {
  for (;;) {
    const { etiqueta, largo } = l.cabecera();
    if (etiqueta === FIN_SECUENCIA) return l.p;
    if (etiqueta !== ITEM) throw new Error('una secuencia DICOM está mal cerrada');
    if (largo !== SIN_LONGITUD) { l.salta({ etiqueta, vr: '', largo }); continue; }
    for (let e = l.cabecera(); e.etiqueta !== FIN_ITEM; e = l.cabecera()) l.salta(e);
  }
}

function interpreta(v: ReadonlyMap<number, string | number>, sintaxis: string): CabeceraCorte {
  const numeros = (e: number): number[] | null => {
    const n = String(v.get(e) ?? '').split('\\').map(Number.parseFloat);
    return n.every(Number.isFinite) ? n : null;
  };
  const uno = (e: number, siNo: number): number => numeros(e)?.[0] ?? siNo;
  const posicion = numeros(0x00200032), giro = numeros(0x00200037), espaciado = numeros(0x00280030);
  const nivel = uno(0x00281050, NaN), ancho = uno(0x00281051, NaN);
  const bitsAsignados = uno(0x00280100, 0), bitsGuardados = uno(0x00280101, bitsAsignados);
  return {
    sopInstanceUid: String(v.get(0x00080018) ?? ''),
    sintaxis,
    filas: uno(0x00280010, 0),
    columnas: uno(0x00280011, 0),
    componentes: uno(0x00280002, 1),
    cuadros: uno(0x00280008, 1),
    fotometrica: String(v.get(0x00280004) ?? ''),
    bitsAsignados,
    bitsGuardados,
    bitAlto: uno(0x00280102, bitsGuardados - 1),
    conSigno: uno(0x00280103, 0) === 1,
    espaciado: espaciado?.length === 2 ? [espaciado[0]!, espaciado[1]!] : null,
    posicion: posicion?.length === 3 ? terna(posicion, 0) : null,
    orientacion: giro?.length === 6 ? { fila: terna(giro, 0), columna: terna(giro, 3) } : null,
    grosor: numeros(0x00180050)?.[0] ?? null,
    pendiente: uno(0x00281053, 1),
    ordenada: uno(0x00281052, 0),
    ventana: nivel + ancho > nivel ? { nivel, ancho } : null,
  };
}

const terna = (n: readonly number[], i: number): Vec3 => [n[i]!, n[i + 1]!, n[i + 2]!];

/** Los píxeles descomprimidos, por filas y sin reescalar. */
export function pixelesDe(c: CorteDicom): Uint16Array | Int16Array {
  const motivo = motivoIlegible(c);
  if (motivo) throw new Error(motivo);
  const n = c.filas * c.columnas;
  let px: Uint16Array;
  if (JPEG_SIN_PERDIDA.includes(c.sintaxis)) {
    const jpeg = descomprimeJpegSinPerdida(uneTrozos(c.pixelData));
    if (jpeg.ancho !== c.columnas || jpeg.alto !== c.filas) {
      throw new Error('el JPEG no mide lo que dice la cabecera DICOM');
    }
    px = jpeg.pixeles;
  } else {
    if (c.pixelData.length < n * 2) throw new Error('a la imagen le faltan píxeles');
    // Copia y no una vista: dentro del fichero los píxeles pueden empezar en un byte impar.
    px = new Uint16Array(c.pixelData.slice(0, n * 2).buffer);
  }
  // Los bits por encima de los guardados no son imagen. Con signo, además, hay que extenderlo.
  const sobran = 16 - c.bitsGuardados;
  const salida = c.conSigno ? new Int16Array(px.buffer) : px;
  if (sobran > 0) {
    for (let i = 0; i < n; i++) {
      salida[i] = c.conSigno ? (px[i]! << (16 + sobran)) >> (16 + sobran) : px[i]! & (0xffff >> sobran);
    }
  }
  return salida;
}

/** Une los trozos de una imagen comprimida. El primero es la tabla de posiciones: se salta. */
function uneTrozos(valor: Uint8Array): Uint8Array {
  const vista = new DataView(valor.buffer, valor.byteOffset, valor.byteLength);
  const trozos: Uint8Array[] = [];
  for (let p = 0; p + 8 <= valor.length;) {
    const largo = vista.getUint32(p + 4, true);
    trozos.push(valor.subarray(p + 8, p + 8 + largo));
    p += 8 + largo;
  }
  const imagen = trozos.slice(1);
  if (imagen.length === 1) return imagen[0]!;
  const junta = new Uint8Array(imagen.reduce((s, t) => s + t.length, 0));
  let o = 0;
  for (const t of imagen) { junta.set(t, o); o += t.length; }
  return junta;
}

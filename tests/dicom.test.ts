/**
 * El lector de DICOM: qué lee, qué se salta y qué se niega a enseñar.
 *
 * Los ficheros son inventados (`sintetico/dicom.ts`), y las imágenes comprimidas las hizo otro
 * programa. Los cortes de los casos de verdad se comparan en local con `pydicom`, no aquí.
 */

import { describe, expect, it } from 'vitest';

import {
  CabeceraCortada, leeCabeceraDicom, leeCorteDicom, motivoIlegible, pixelesDe,
} from '../src/uos/Dicom';
import { descomprimeJpegSinPerdida } from '../src/uos/JpegSinPerdida';
import {
  cabecera, encapsula, escribeDicom, EXPLICITO, IMPLICITO, JPEG_SIN_PERDIDA, NACIMIENTO, PACIENTE,
  pega, serieSintetica, type DatosCorte, type Elemento,
} from './sintetico/dicom';
import { CORTE_JPEG, valorDePrueba, VARIANTES } from './sintetico/jpeg';

const DATOS: DatosCorte = { uid: '2.25.7', serie: 1, numero: 1, paso: 0.5, filas: 2, columnas: 3,
  z: -4.25, grosor: 0.6 };
const PIXELES = new Uint8Array(new Uint16Array([0, 1000, 65535, 7, 2600, 40]).buffer);

const con = (...cambios: Elemento[]): Elemento[] => {
  const nuevos = new Map(cambios.map((e) => [e[0], e]));
  return cabecera(DATOS).map((e) => nuevos.get(e[0]) ?? e);
};

describe('la cabecera de un corte', () => {
  it.each([['explícita', EXPLICITO], ['implícita', IMPLICITO]])(
    'se lee en sintaxis %s: dónde está, cuánto mide y su escala de grises', (_que, sintaxis) => {
      const c = leeCorteDicom(escribeDicom(cabecera(DATOS), PIXELES, sintaxis));
      expect(c).toMatchObject({ sopInstanceUid: '2.25.7', sintaxis, filas: 2, columnas: 3,
        espaciado: [0.5, 0.5], posicion: [-45, -40, -4.25], grosor: 0.6, pendiente: 1,
        ordenada: -1000, ventana: { nivel: 1000, ancho: 4000 },
        orientacion: { fila: [1, 0, 0], columna: [0, 1, 0] } });
      expect(motivoIlegible(c)).toBeNull();
      expect([...pixelesDe(c)]).toEqual([0, 1000, 65535, 7, 2600, 40]);
    });

  it('NO saca nada del paciente: ni su nombre ni su fecha de nacimiento', () => {
    const fichero = escribeDicom(cabecera(DATOS), PIXELES);
    // La premisa: en el fichero sí están.
    const crudo = Buffer.from(fichero).toString('latin1');
    expect(crudo).toContain(PACIENTE);
    expect(crudo).toContain(NACIMIENTO);
    const leido = JSON.stringify(leeCorteDicom(fichero));
    expect(leido).not.toContain('INVENTADO');
    expect(leido).not.toContain(NACIMIENTO);
  });

  it('se salta las secuencias sin longitud, con una miniatura dentro', () => {
    // Una secuencia con un ítem, los dos sin longitud, y dentro OTRA imagen: confundirla con la
    // del corte enseñaría la miniatura.
    const miniatura = pega(Uint8Array.of(0xfe, 0xff, 0x00, 0xe0, 255, 255, 255, 255),
      Uint8Array.of(0xe0, 0x7f, 0x10, 0x00, 0x4f, 0x57, 0, 0, 2, 0, 0, 0, 9, 9),
      Uint8Array.of(0xfe, 0xff, 0x0d, 0xe0, 0, 0, 0, 0), Uint8Array.of(0xfe, 0xff, 0xdd, 0xe0, 0, 0, 0, 0));
    const secuencia = pega(Uint8Array.of(0x08, 0x00, 0x00, 0x02, 0x53, 0x51, 0, 0, 255, 255, 255, 255), miniatura);
    const normal = escribeDicom(cabecera(DATOS), PIXELES);
    // Donde empieza el dataset: su primer elemento es (0008,0016).
    const corte = Buffer.from(normal).indexOf(Buffer.from([0x08, 0x00, 0x16, 0x00]));
    const c = leeCorteDicom(pega(normal.subarray(0, corte), secuencia, normal.subarray(corte)));
    expect(c.sopInstanceUid).toBe('2.25.7');
    expect([...pixelesDe(c)]).toEqual([0, 1000, 65535, 7, 2600, 40]);
  });

  it('con sólo el principio del fichero, dice que está a medias en vez de inventar', () => {
    const fichero = escribeDicom(cabecera(DATOS), PIXELES);
    expect(() => leeCabeceraDicom(fichero.subarray(0, 400))).toThrow(CabeceraCortada);
    expect(leeCabeceraDicom(fichero.subarray(0, fichero.length - PIXELES.length)).filas).toBe(2);
    expect(() => leeCorteDicom(fichero.subarray(0, fichero.length - 2))).toThrow(/se acaba/);
  });

  it('extiende el signo de los píxeles que guardan menos de 16 bits', () => {
    const doce = con([0x00280101, 'US', 12], [0x00280102, 'US', 11], [0x00280103, 'US', 1]);
    const px = new Uint8Array(new Uint16Array([0x0fff, 0x0800, 0x07ff, 0xf001, 0, 1]).buffer);
    expect([...pixelesDe(leeCorteDicom(escribeDicom(doce, px)))]).toEqual([-1, -2048, 2047, 1, 0, 1]);
  });
});

describe('lo que no se sabe leer se dice por su nombre, y no se enseña', () => {
  it.each([
    ['1.2.840.10008.1.2.4.90', /JPEG 2000 sin pérdida \(1\.2\.840\.10008\.1\.2\.4\.90\)/],
    ['1.2.840.10008.1.2.4.80', /JPEG-LS/],
    ['1.2.840.10008.1.2.5', /RLE/],
    ['1.2.3.4', /desconocida \(1\.2\.3\.4\)/],
  ])('una imagen en %s', (sintaxis, motivo) => {
    const c = leeCorteDicom(escribeDicom(cabecera(DATOS), encapsula(PIXELES), sintaxis));
    // La cabecera sí se lee: hace falta para saber si el corte es del caso.
    expect(c.sopInstanceUid).toBe('2.25.7');
    expect(motivoIlegible(c)).toMatch(motivo);
    expect(() => pixelesDe(c)).toThrow(motivo);
  });

  it.each([
    ['varios cortes en un fichero', [0x00280008, 'IS', '40'] as Elemento, /40 cortes juntos/],
    ['color', [0x00280004, 'CS', 'RGB'] as Elemento, /RGB/],
    ['ocho bits', [0x00280100, 'US', 8] as Elemento, /8 bits/],
  ])('%s', (_que, cambio, motivo) => {
    const elementos = [...con(cambio).filter((e) => e[0] !== cambio[0]), cambio].sort((a, b) => a[0] - b[0]);
    expect(motivoIlegible(leeCorteDicom(escribeDicom(elementos, PIXELES)))).toMatch(motivo);
  });
});

describe('JPEG sin pérdida', () => {
  it('un corte comprimido da los mismos píxeles que sin comprimir', () => {
    const [crudo] = serieSintetica({ paso: 2, alturas: [4] });
    const c = leeCorteDicom(crudo!.datos);
    const comprimido = leeCorteDicom(escribeDicom(cabecera({ ...DATOS, filas: c.filas,
      columnas: c.columnas }), encapsula(CORTE_JPEG), JPEG_SIN_PERDIDA));
    expect(pixelesDe(comprimido)).toEqual(pixelesDe(c));
  });

  it.each(VARIANTES)('descomprime bien %s', (_que, jpeg) => {
    const { ancho, alto, pixeles } = descomprimeJpegSinPerdida(jpeg);
    expect([ancho, alto]).toEqual([16, 12]);
    expect([...pixeles]).toEqual(Array.from({ length: 192 },
      (_, i) => valorDePrueba(i % 16, Math.floor(i / 16))));
  });

  it('una imagen a medias falla, en vez de salir con el final inventado', () => {
    for (const cuanto of [0.5, 0.8, 0.95]) {
      expect(() => descomprimeJpegSinPerdida(CORTE_JPEG.subarray(0, CORTE_JPEG.length * cuanto)))
        .toThrow(/se corta en la fila/);
    }
  });

  it('un JPEG de otro tipo se rechaza', () => {
    const sof = CORTE_JPEG.findIndex((x, i) => x === 0xff && CORTE_JPEG[i + 1] === 0xc3);
    const conPerdida = CORTE_JPEG.slice();
    conPerdida[sof + 1] = 0xc0;
    expect(() => descomprimeJpegSinPerdida(conPerdida)).toThrow(/no es un JPEG sin pérdida/);
    const enColor = CORTE_JPEG.slice();
    enColor[sof + 9] = 3;
    expect(() => descomprimeJpegSinPerdida(enColor)).toThrow(/3 componentes/);
  });
});

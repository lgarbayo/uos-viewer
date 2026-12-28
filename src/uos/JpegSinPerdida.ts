/**
 * JPEG sin pérdida (ITU-T T.81, proceso 14): la compresión con la que llegan muchos CBCT.
 *
 * Es la de las sintaxis DICOM `1.2.840.10008.1.2.4.70` y `.57`. Cada píxel se predice con sus
 * vecinos ya leídos y el fichero sólo guarda la diferencia, en Huffman: no hay bloques, ni
 * cosenos, ni nada que se pierda. Un navegador no la sabe abrir.
 *
 * ⚠️ **Por qué no es una biblioteca.** Se probó `jpeg-lossless-decoder-js` 2.1.2 antes de
 * escribir esto. Da los mismos píxeles que `pydicom` en series reales, pero en imágenes de otro
 * codificador (libjpeg-turbo) falla **sin avisar**: pierde el último píxel cuando los datos
 * acaban justo en un byte, y se equivoca con el predictor 7, con los reinicios y con la
 * transformada de punto. En una imagen clínica, un error callado es peor que no enseñarla.
 *
 * Lo que no se cubre se rechaza con su nombre: más de un componente (color), codificación
 * aritmética, los JPEG con pérdida y una imagen a medias.
 */

export interface ImagenJpeg {
  readonly ancho: number;
  readonly alto: number;
  /** Bits por muestra que declara el JPEG. */
  readonly precision: number;
  /** Por filas. Sin signo: el signo lo dice la cabecera DICOM. */
  readonly pixeles: Uint16Array;
}

const SOI = 0xd8, SOF3 = 0xc3, DHT = 0xc4, DAC = 0xcc, SOS = 0xda, DRI = 0xdd, EOI = 0xd9;

export function descomprimeJpegSinPerdida(b: Uint8Array): ImagenJpeg {
  if (b[0] !== 0xff || b[1] !== SOI) throw new Error('los datos no empiezan como un JPEG');
  const tablas: (Uint16Array | undefined)[] = [];
  let marco: { precision: number; alto: number; ancho: number } | null = null;
  let reinicio = 0;
  let p = 2;
  for (;;) {
    while (b[p] === 0xff && b[p + 1] === 0xff) p++; // relleno permitido delante de un marcador
    const marcador = b[p] === 0xff ? b[p + 1]! : -1;
    if (marcador < 0 || marcador === EOI || p + 4 > b.length) {
      throw new Error('el JPEG se acaba o se rompe antes de la imagen');
    }
    const largo = (b[p + 2]! << 8) | b[p + 3]!;
    const s = b.subarray(p + 4, p + 2 + largo);
    p += 2 + largo;
    if (marcador === DHT) leeTablas(s, tablas);
    else if (marcador === DRI) reinicio = (s[0]! << 8) | s[1]!;
    else if (marcador === SOF3) {
      marco = { precision: s[0]!, alto: (s[1]! << 8) | s[2]!, ancho: (s[3]! << 8) | s[4]! };
      if (s[5] !== 1) throw new Error(`el JPEG trae ${s[5]} componentes y sólo se lee uno (gris)`);
      if (!marco.alto || !marco.ancho || marco.precision < 2 || marco.precision > 16) {
        throw new Error('el JPEG declara un tamaño o una precisión que no se pueden leer');
      }
    } else if (marcador === DAC || (marcador >= 0xc0 && marcador <= 0xcf)) {
      throw new Error(`no es un JPEG sin pérdida con Huffman (marcador SOF${marcador - 0xc0})`);
    } else if (marcador === SOS) {
      if (!marco) throw new Error('el JPEG empieza la imagen sin haber dicho su tamaño');
      const tabla = tablas[s[2]! >> 4];
      const predictor = s[3]!, punto = s[5]! & 15;
      if (!tabla) throw new Error('al JPEG le falta su tabla de Huffman');
      if (predictor < 1 || predictor > 7) throw new Error(`el JPEG usa el predictor ${predictor}, que no existe`);
      if (reinicio % marco.ancho !== 0) throw new Error('el JPEG reinicia a mitad de una fila');
      return { ...marco, pixeles: descomprime(b, p, tabla, marco, predictor, punto,
        reinicio ? reinicio / marco.ancho : marco.alto) };
    }
  }
}

/**
 * Las tablas de un segmento DHT, desplegadas a 16 bits: con los 16 bits siguientes del flujo
 * se sabe de una vez qué código es y cuánto mide. 0 = no es ningún código.
 */
function leeTablas(s: Uint8Array, tablas: (Uint16Array | undefined)[]): void {
  for (let q = 0; q + 17 <= s.length;) {
    const destino = s[q]!;
    const tabla = new Uint16Array(65536);
    let hueco = 0;
    let v = q + 17;
    for (let largo = 1; largo <= 16; largo++) {
      for (let n = s[q + largo]!; n > 0; n--) {
        const cuantos = 1 << (16 - largo);
        const categoria = s[v++];
        if (categoria === undefined || categoria > 16 || hueco + cuantos > 65536) {
          throw new Error('la tabla de Huffman del JPEG no es válida');
        }
        tabla.fill((largo << 8) | categoria, hueco, hueco + cuantos);
        hueco += cuantos;
      }
    }
    q = v;
    if (destino < 4) tablas[destino] = tabla; // clase 0: las únicas que usa este proceso
  }
}

function descomprime(
  b: Uint8Array, inicio: number, tabla: Uint16Array,
  { precision, alto, ancho }: { precision: number; alto: number; ancho: number },
  predictor: number, punto: number, filasPorTramo: number,
): Uint16Array {
  const px = new Uint16Array(alto * ancho);
  const primero = 1 << (precision - punto - 1);
  let p = inicio;
  let acumulado = 0; // los bits leídos, pegados a la derecha
  let bits = 0;
  let inventados = 0; // ceros añadidos tras el final de los datos

  for (let fila = 0; fila < alto; fila++) {
    // Cada tramo entre reinicios empieza de cero: sin bits sueltos y sin fila de encima.
    const alEmpezar = fila % filasPorTramo === 0;
    if (alEmpezar && fila > 0) {
      while (p < b.length && !(b[p] === 0xff && b[p + 1]! >= 0xd0 && b[p + 1]! <= 0xd7)) p++;
      p += 2;
      acumulado = bits = inventados = 0;
    }
    const base = fila * ancho;
    for (let col = 0; col < ancho; col++) {
      while (bits <= 24) {
        let x = b[p];
        if (x === 0xff && b[p + 1] === 0) p += 2; // un 0xFF del flujo va seguido de un 0
        else if (x === undefined || x === 0xff) { x = 0; inventados += 8; } else p++;
        acumulado = (acumulado << 8) | x!;
        bits += 8;
      }
      const codigo = tabla[(acumulado >>> (bits - 16)) & 0xffff]!;
      bits -= codigo >> 8;
      const categoria = codigo & 0xff;
      let d = 0;
      if (categoria === 16) d = 32768;
      else if (categoria > 0) {
        while (bits < categoria) {
          let x = b[p];
          if (x === 0xff && b[p + 1] === 0) p += 2;
          else if (x === undefined || x === 0xff) { x = 0; inventados += 8; } else p++;
          acumulado = (acumulado << 8) | x!;
          bits += 8;
        }
        bits -= categoria;
        d = (acumulado >>> bits) & ((1 << categoria) - 1);
        if (d < 1 << (categoria - 1)) d += 1 - (1 << categoria);
      }
      // Se han gastado bits que no estaban en el fichero, o el código no existe: la imagen no
      // está entera, y lo que saliera a partir de aquí sería inventado.
      if (inventados > bits || codigo === 0) {
        throw new Error(`el JPEG se corta en la fila ${fila + 1} de ${alto}`);
      }
      const i = base + col;
      let previsto: number;
      if (col === 0) previsto = alEmpezar ? primero : px[i - ancho]!;
      else if (alEmpezar || predictor === 1) previsto = px[i - 1]!;
      else {
        const a = px[i - 1]!, arriba = px[i - ancho]!, c = px[i - ancho - 1]!;
        switch (predictor) {
          case 2: previsto = arriba; break;
          case 3: previsto = c; break;
          case 4: previsto = a + arriba - c; break;
          case 5: previsto = a + ((arriba - c) >> 1); break;
          case 6: previsto = arriba + ((a - c) >> 1); break;
          default: previsto = (a + arriba) >> 1;
        }
      }
      px[i] = previsto + d; // la aritmética es módulo 2¹⁶, que es lo que hace el array
    }
  }
  if (punto) for (let i = 0; i < px.length; i++) px[i] = px[i]! << punto;
  return px;
}

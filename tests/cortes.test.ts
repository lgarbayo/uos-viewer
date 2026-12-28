/**
 * Los cortes del CBCT de una pieza: que sean de la serie del caso, que estén en su sitio y que
 * donde no hay corte no haya imagen.
 *
 * La serie es la de la arcada sintética, así que se sabe qué gris hay en cada milímetro: lo que
 * se enseña se compara con la fórmula, no con otra lectura del mismo fichero.
 */

import { Matrix4, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { colocaEnCanonico, desdeCanonico } from '../src/app/Marcos';
import { aPixeles } from '../src/app/PintaCorte';
import { Splats } from '../src/app/Splats';
import { leeCorteDicom, pixelesDe } from '../src/uos/Dicom';
import { leeEtiquetas } from '../src/uos/Etiquetas';
import type { ParteAsset } from '../src/uos/Manifest';
import { leePly } from '../src/uos/Ply';
import { BlobReader, type Reader } from '../src/uos/Reader';
import { MEDIO_LADO, SerieCbct, type DescriptorVolumen, type Imagen } from '../src/uos/Serie';
import { UosLoader } from '../src/uos/UosLoader';
import { Arcada, type Vec3 } from './sintetico/arcada';
import { casoSintetico, centroDe, MARCO_CBCT } from './sintetico/caso';
import { aBytes, sha256, type ParteSintetica } from './sintetico/contenedor';
import {
  alturasSeguidas, descriptorDe, encapsula, escribeDicom, reescribe, serieSintetica, type OpcionesSerie,
} from './sintetico/dicom';

const arcada = new Arcada();
const PASO = 1;
const SERIE = serieSintetica({ paso: PASO });
const VOLUMEN = descriptorDe({ paso: PASO }, MARCO_CBCT);
const PIEZA: Vec3 = centroDe(16).cbct;

const lector = (b: Uint8Array | string): Reader => new BlobReader(new Blob([aBytes(b) as BlobPart]));
const lectores = (partes: readonly ParteSintetica[]): Reader[] => partes.map((p) => lector(p.datos));
/** Lo que declararía el manifiesto de esos cortes. */
const declara = (partes: readonly ParteSintetica[]): ParteAsset[] => partes.map(({ nombre, datos, ...ids }) =>
  ({ name: nombre, sha256: sha256(datos), bytes: datos.length, ...ids }));
const abre = (ficheros: readonly ParteSintetica[], partes = SERIE, volumen = VOLUMEN) =>
  SerieCbct.abre(declara(partes), volumen, lectores(ficheros));

/** El valor de una imagen a esos milímetros del centro, a lo ancho y a lo alto. */
function en({ gris, ancho, alto, paso }: Imagen, a: number, b: number): number {
  const i = (ancho >> 1) + Math.round(a / paso[0]), j = (alto >> 1) + Math.round(b / paso[1]);
  return gris[j * ancho + i]!;
}
const alPaso = (v: number): number => Math.round(v / PASO) * PASO;

describe('reconocer la serie del caso', () => {
  it('se queda con sus cortes y se deja todo lo demás que haya en la carpeta', async () => {
    const avance: number[] = [];
    const serie = await SerieCbct.abre(declara(SERIE), VOLUMEN, [
      lector('un léeme que venía con la serie'),
      lector(escribeDicom([[0x00080018, 'UI', '2.25.99']], null)), // DICOM, pero sin imagen
      ...lectores(serieSintetica({ paso: 2, serie: 9 })),
      ...lectores(SERIE),
      ...lectores(SERIE.slice(0, 5)), // repetidos
    ], (hechos) => avance.push(hechos));
    expect(serie.resumen).toMatchObject({ declarados: SERIE.length, encontrados: SERIE.length,
      ventana: { nivel: 1000, ancho: 4000 } });
    expect(serie.resumen.omitidos.size).toBe(0);
    expect(avance.at(-1)).toBe(avance.length);
  });

  it('una carpeta que no es la del caso se rechaza, y no se enseña nada', async () => {
    // La confusión de verdad: otro paciente en el mismo aparato. Misma rejilla, mismas alturas y
    // los mismos cortes de aire, que son iguales en las dos series.
    const otra = SERIE.map((p, i) => reescribe(p, [[0x00080018, 'UI', `2.25.6000${i}`]], new Uint8Array(
      pixelesDe(leeCorteDicom(p.datos)).map((v) => v && v + 3).buffer as ArrayBuffer)));
    expect(otra.filter((p, i) => p.pixel_data_sha256 === SERIE[i]!.pixel_data_sha256).length).toBeGreaterThan(5);
    await expect(abre(otra)).rejects.toThrow(/no es la serie de este caso.*43 cortes.*43 que declara/);
    await expect(SerieCbct.abre(declara(SERIE), VOLUMEN, [lector('nada')])).rejects.toThrow(/ningún corte DICOM/);
  });

  it('una copia anonimizada se enseña, y se dice que los ficheros cambiaron', async () => {
    const anonima = SERIE.map((p, i) => reescribe(p,
      [[0x00080018, 'UI', `2.25.5000${i}`], [0x00100010, 'PN', ''], [0x00100030, 'DA', '']]));
    const serie = await abre(anonima);
    expect(serie.resumen.encontrados).toBe(SERIE.length);
    const cortes = await serie.enTorno(PIEZA);
    expect(cortes!.leidos).toBeGreaterThan(20);
    expect(cortes!.reescritos).toBe(cortes!.leidos);
    expect((await (await abre(SERIE)).enTorno(PIEZA))!.reescritos).toBe(0);
  });

  it('un corte con otros píxeles no se enseña, aunque diga ser el del caso', async () => {
    const k = SERIE.findIndex((p) => leeCorteDicom(p.datos).posicion![2] === 6);
    const px = leeCorteDicom(SERIE[k]!.datos).pixelData.slice();
    px[0]! ^= 1; // un solo bit
    const tocada = SERIE.map((p, i) => i === k ? reescribe(p, [], px) : p);
    const cortes = (await (await abre(tocada)).enTorno(PIEZA))!;
    expect([...cortes.omitidos]).toEqual([['sus píxeles no son los que declara el contenedor', 1]]);
    // Y su sitio queda vacío: no lo ocupa el de al lado.
    expect(en(cortes.coronal, 0, PIEZA[2] - 6)).toBeNaN();
    expect(en(cortes.coronal, 0, PIEZA[2] - 7)).not.toBeNaN();
  });

  it.each([
    ['otra posición', [0x00200032, 'DS', '-45\\-40\\6.4'], /una posición/],
    ['otra orientación', [0x00200037, 'DS', '-1\\0\\0\\0\\1\\0'], /una posición/],
    ['otro tamaño de píxel', [0x00280030, 'DS', '0.9\\0.9'], /una medida/],
    ['otra escala de grises', [0x00281052, 'DS', '-900'], /una escala de grises/],
  ] as const)('los mismos píxeles con %s no se enseñan', async (_que, cambio, motivo) => {
    await expect(abre(SERIE.map((p) => reescribe(p, [cambio])))).rejects.toThrow(motivo);
    const serie = await abre(SERIE.map((p, i) => i === 3 ? reescribe(p, [cambio]) : p));
    expect(serie.resumen.encontrados).toBe(SERIE.length - 1);
    expect([...serie.resumen.omitidos.keys()][0]).toMatch(motivo);
  });

  it('si viene comprimida en algo que no se lee, dice en qué', async () => {
    const jp2 = SERIE.map((p) => ({ ...p, datos: escribeDicom(
      [[0x00080018, 'UI', p.sop_instance_uid!]], encapsula(Uint8Array.of(1, 2)), '1.2.840.10008.1.2.4.90') }));
    await expect(abre(jp2)).rejects.toThrow(/JPEG 2000 sin pérdida/);
  });
});

describe('los tres cortes', () => {
  it('pasan por el centro de la pieza y enseñan el gris que hay en cada sitio', async () => {
    const { axial, coronal, sagital, desvio } = (await (await abre(SERIE)).enTorno(PIEZA))!;
    const [x, y] = [alPaso(PIEZA[0]), alPaso(PIEZA[1])];
    const z = alPaso(PIEZA[2]);
    expect(desvio).toBeCloseTo(z - PIEZA[2], 9);
    for (let a = -20; a <= 20; a += 1) {
      for (const b of [-12, -5, 0, 3, 11]) {
        // Axial: a la derecha de la imagen, la izquierda del paciente; abajo, lo de atrás.
        expect(en(axial, a, b)).toBe(Math.round(arcada.gris(x + a, y + b, z)));
        // Coronal y sagital: arriba, lo de arriba.
        expect(en(coronal, a, b)).toBe(Math.round(arcada.gris(x + a, y, z - b)));
        expect(en(sagital, a, b)).toBe(Math.round(arcada.gris(x, y + a, z - b)));
      }
    }
    expect(axial.ancho * axial.paso[0]).toBe(2 * MEDIO_LADO + PASO);
  });

  it.each([
    ['de izquierda a derecha', [-1, 0, 0], [0, 1, 0]],
    ['de atrás hacia delante', [1, 0, 0], [0, -1, 0]],
    ['con filas y columnas cambiadas', [0, 1, 0], [1, 0, 0]],
  ])('salen igual si la serie está guardada %s', async (_que, fila, columna) => {
    const { serie, volumen } = girada(fila as Vec3, columna as Vec3);
    const [uno, otro] = await Promise.all([(await abre(SERIE)).enTorno(PIEZA),
      (await abre(serie, serie, volumen)).enTorno(PIEZA)]);
    for (const q of ['axial', 'coronal', 'sagital'] as const) expect(otro![q]).toEqual(uno![q]);
  });

  it('con cortes sueltos, los huecos quedan vacíos y nunca se interpola', async () => {
    const alturas = alturasSeguidas(PASO).filter((z) => ![1, 2, 3, 4, 5, 9, 10, 14].includes(z));
    const o: OpcionesSerie = { paso: PASO, alturas };
    const serie = serieSintetica(o);
    const { axial, coronal, sagital, desvio } =
      (await (await abre(serie, serie, descriptorDe(o, MARCO_CBCT))).enTorno(PIEZA))!;
    const [x, y] = [alPaso(PIEZA[0]), alPaso(PIEZA[1])];
    // El axial es un corte de verdad, y dice a cuánto está: el centro (z = 4) no tiene ninguno.
    expect(desvio).toBe(2);
    expect(en(axial, 0, 0)).toBe(Math.round(arcada.gris(x, y, 6)));
    for (let z = -8; z <= 25; z++) {
      for (let a = -20; a <= 20; a += 4) {
        const c = en(coronal, a, PIEZA[2] - z), s = en(sagital, a, PIEZA[2] - z);
        if (alturas.includes(z)) {
          expect(c).toBe(Math.round(arcada.gris(x + a, y, z)));
          expect(s).toBe(Math.round(arcada.gris(x, y + a, z)));
        } else {
          expect(c).toBeNaN();
          expect(s).toBeNaN();
        }
      }
    }
  });

  it('un corte más fino que el salto entre cortes ocupa su grosor, y no el del hueco', async () => {
    const o: OpcionesSerie = { paso: PASO, alturas: [0, 3, 6, 9], grosor: 1 };
    const serie = serieSintetica(o);
    const { coronal } = (await (await abre(serie, serie, descriptorDe(o, MARCO_CBCT))).enTorno(PIEZA))!;
    expect([0, 1, 2, 3, 4, 5, 6].map((z) => Number.isNaN(en(coronal, 0, PIEZA[2] - z))))
      .toEqual([false, true, true, false, true, true, false]);
  });

  it('fuera del CBCT no hay imagen, y si la pieza cae fuera se dice', async () => {
    const serie = await abre(SERIE);
    const { axial } = (await serie.enTorno([-40, 0, 4]))!;
    expect(en(axial, -6, 0)).toBeNaN();
    expect(en(axial, -5, 0)).toBe(-1000);
    await expect(serie.enTorno([-60, 0, 4])).rejects.toThrow(/no llega hasta esta pieza/);
    await expect(serie.enTorno([0, 0, 90])).rejects.toThrow(/no llega hasta esta pieza/);
  });

  it('pedir otra pieza deja a medias la anterior', async () => {
    let veces = 0;
    expect(await (await abre(SERIE)).enTorno(PIEZA, () => { veces++; }, () => veces < 3)).toBeNull();
    expect(veces).toBe(3);
  });

  it('sin saber dónde va cada corte no se abre: ni sin origen, ni si no está cortada en axial', async () => {
    await expect(abre(SERIE, SERIE, { ...VOLUMEN, origin_mm: null })).rejects.toThrow(/no trae `origin_mm`/);
    await expect(abre(SERIE, SERIE, { ...VOLUMEN, orientation: [[1, 0, 0], [0, 0, 1], [0, -1, 0]] }))
      .rejects.toThrow(/no está cortada en axial/);
  });
});

describe('de la pieza de la escena al CBCT', () => {
  it('el centro sale de sus gaussianas y va por la inversa de lo que declara el manifiesto', async () => {
    const uos = await UosLoader.abrir(lector(await casoSintetico({ cbct: 'dentro', serie: { paso: PASO } })));
    const piel = uos.porPrioridad.find((a) => a.id === 'asset.appearance')!;
    const campo = leePly(await uos.bytes(piel));
    const { labels } = (await leeEtiquetas(uos, piel, campo.n))!;
    // Una mota del 16 al otro lado de la arcada: la mediana no se mueve; la media, sí.
    const lejos = labels.findIndex((l) => l === 26);
    labels[lejos] = 16;
    const splats = new Splats(new Scene());
    splats.añadeApariencia('piel', 'piel', { ...campo,
      columnas: { ...campo.columnas, region_id: Float32Array.from(labels) } });
    const centro = splats.centroDe(16)!;
    expect(centro.distanceTo(new Vector3(...centroDe(16).canonico))).toBeLessThan(0.6);
    expect(splats.centroDe(38)).toBeNull();

    const volumen = uos.de('volume')[0]!;
    const enCbct = desdeCanonico(colocaEnCanonico(uos.manifiesto, volumen.frame)!, centro);
    expect(enCbct.distanceTo(new Vector3(...centroDe(16).cbct))).toBeLessThan(0.6);

    // Y de ahí a los píxeles que viajan en el propio contenedor: en el centro está la dentina.
    const serie = await SerieCbct.abre(volumen.parts!, (await uos.sidecar<DescriptorVolumen>(volumen))!,
      uos.lectoresDe(volumen));
    const cortes = (await serie.enTorno(enCbct.toArray()))!;
    expect(en(cortes.axial, 0, 0)).toBe(1600);
    expect(cortes.omitidos.size).toBe(0);
  });

  it('un punto va y vuelve por la misma cadena de registraciones', () => {
    const giro = new Matrix4().makeRotationZ(Math.PI / 2).setPosition(10, 0, -5);
    const m = { canonical_frame: { id: 'ios' }, registrations: [{ id: 'r', source_frame: 'ct',
      target_frame: 'ios', transform_4x4_row_major: giro.clone().transpose().toArray() }] };
    const c = colocaEnCanonico(m as never, 'ct')!;
    // El giro lleva +x a +y: el (10, 7, −5) del canónico es el (7, 0, 0) del CBCT.
    desdeCanonico(c, new Vector3(10, 7, -5)).toArray()
      .forEach((v, i) => expect(v).toBeCloseTo([7, 0, 0][i]!, 9));
  });
});

describe('de grises a pantalla', () => {
  it('la ventana va de negro a blanco, y donde no hay imagen no pinta nada', () => {
    const imagen: Imagen = { ancho: 5, alto: 1, paso: [1, 1],
      gris: Float32Array.of(-1000, 0, 500, 2000, NaN) };
    const px = aPixeles(imagen, { nivel: 500, ancho: 1000 });
    expect([0, 1, 2, 3, 4].map((i) => [px[i * 4], px[i * 4 + 3]]))
      .toEqual([[0, 255], [0, 255], [128, 255], [255, 255], [0, 0]]);
  });
});

/** La misma serie guardada en otro orden de filas y columnas, con la cabecera que le toca. */
function girada(fila: Vec3, columna: Vec3): { serie: ParteSintetica[]; volumen: DescriptorVolumen } {
  const [ancho, alto] = VOLUMEN.dimensions as [number, number], o = VOLUMEN.origin_mm!;
  const [w, h] = fila[0] ? [ancho, alto] : [alto, ancho];
  // La esquina de la que salen las dos direcciones nuevas.
  const origen = [0, 1].map((e) => o[e]! + (fila[e]! + columna[e]! < 0 ? ([ancho, alto][e]! - 1) * PASO : 0));
  const serie = SERIE.map((p) => {
    const c = leeCorteDicom(p.datos), px = pixelesDe(c);
    const nueva = Uint16Array.from({ length: w * h }, (_, k) => {
      const [i, j] = [k % w, Math.floor(k / w)];
      const [x, y] = [0, 1].map((e) => origen[e]! + (i * fila[e]! + j * columna[e]!) * PASO) as [number, number];
      return px[Math.round((y - o[1]!) / PASO) * ancho + Math.round((x - o[0]!) / PASO)]!;
    });
    return reescribe(p, [[0x00200032, 'DS', [...origen, c.posicion![2]].join('\\')],
      [0x00200037, 'DS', [...fila, ...columna].join('\\')], [0x00280010, 'US', h], [0x00280011, 'US', w],
    ], new Uint8Array(nueva.buffer));
  });
  return { serie, volumen: { ...VOLUMEN, dimensions: [w, h, SERIE.length],
    orientation: [fila, columna, [0, 0, 1]], origin_mm: [...origen, VOLUMEN.origin_mm![2]!] } };
}

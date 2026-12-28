/**
 * Una arcada superior INVENTADA: catorce dientes hechos con fórmulas.
 *
 * ⚠️ **No sale de nadie.** Ni la forma ni las medidas vienen de un escaneo: los anchos son
 * números redondos y las coronas son cajas de esquinas redondeadas. Existe para que los tests
 * y las capturas de este repositorio público no necesiten un caso clínico.
 *
 * Todo se define en el marco del CBCT, que es LPS como en DICOM: `x` crece hacia la izquierda
 * del paciente, `y` hacia atrás y `z` hacia arriba. Las coronas miran hacia abajo (`z` de 0 a
 * 8 mm) y las raíces hacia arriba.
 */

export type Vec3 = [number, number, number];

export interface Diente {
  readonly fdi: number;
  /** El centro de la corona, en mm. */
  readonly centro: Vec3;
  /** Dirección mesiodistal, horizontal y unitaria. */
  readonly tangente: [number, number];
  /** Hacia el labio o la mejilla, horizontal y unitaria. */
  readonly fuera: [number, number];
  readonly ancho: number;
  readonly fondo: number;
  readonly alto: number;
  readonly raiz: number;
  readonly raices: 1 | 2;
}

/** `[ancho mesiodistal, fondo vestibulolingual, largo de raíz, raíces]`, del 1 al 7. */
const MEDIDAS: readonly (readonly [number, number, number, 1 | 2])[] = [
  [8.5, 7, 13, 1], [6.5, 6, 13, 1], [7.5, 8, 17, 1], [7, 9, 14, 1],
  [7, 9, 14, 1], [10, 11, 12, 2], [9.5, 11, 11, 2],
];

const ALTO_CORONA = 8;
/** La arcada sigue `y = Y0 + CURVA · x²`: los incisivos delante y los molares detrás. */
const Y0 = -25;
const CURVA = 0.0666;
/** Los grises de cada material, en la escala reescalada del CBCT sintético. No son HU. */
export const GRIS = {
  aire: -1000, blando: 40, esponjoso: 500, cortical: 1100, dentina: 1600, esmalte: 2600,
  pulpa: 100,
} as const;

const sobreLaCurva = (x: number): [number, number] => [x, Y0 + CURVA * x * x];

/** Los puntos de la línea de la arcada, cada medio milímetro de `x`. */
const LINEA: readonly (readonly [number, number])[] =
  Array.from({ length: 141 }, (_, i) => sobreLaCurva(-35 + i * 0.5));

export interface OpcionesArcada {
  /** Piezas que faltan. En su sitio queda hueso sin raíz. */
  readonly sin?: readonly number[];
  /** Milímetros que ha perdido una corona por el borde. */
  readonly desgaste?: Readonly<Record<number, number>>;
}

export class Arcada {
  readonly dientes: readonly Diente[];

  constructor(opciones: OpcionesArcada = {}) {
    const dientes: Diente[] = [];
    for (const lado of [-1, 1] as const) {
      let recorrido = 0;
      let x = 0;
      MEDIDAS.forEach(([ancho, fondo, raiz, raices], i) => {
        const objetivo = recorrido + ancho / 2;
        // Se camina sobre la curva a pasos cortos: la integral de su longitud no hace falta.
        let s = recorrido;
        let u = x;
        while (s < objetivo) {
          u += 0.01;
          s += 0.01 * Math.hypot(1, 2 * CURVA * u);
        }
        const largo = Math.hypot(1, 2 * CURVA * u);
        const [cx, cy] = sobreLaCurva(lado * u);
        const fdi = (lado < 0 ? 10 : 20) + i + 1;
        const perdido = opciones.desgaste?.[fdi] ?? 0;
        const alto = ALTO_CORONA - perdido;
        const tangente: [number, number] = [1 / largo, (lado * 2 * CURVA * u) / largo];
        dientes.push({
          fdi, ancho, fondo, raiz, raices, alto,
          centro: [cx, cy, perdido + alto / 2],
          tangente,
          // La normal de la parábola que mira hacia fuera de la arcada: hacia `-y`.
          fuera: [tangente[1], -tangente[0]],
        });
        while (s < recorrido + ancho) {
          u += 0.01;
          s += 0.01 * Math.hypot(1, 2 * CURVA * u);
        }
        recorrido += ancho;
        x = u;
      });
    }
    this.dientes = dientes.filter((d) => !opciones.sin?.includes(d.fdi))
      .sort((a, b) => a.fdi - b.fdi);
  }

  diente(fdi: number): Diente {
    const d = this.dientes.find((x) => x.fdi === fdi);
    if (!d) throw new Error(`la arcada sintética no tiene ${fdi}`);
    return d;
  }

  /** Lo que hay sobre un punto del plano horizontal: distancia a la línea y dientes cerca. */
  private columna(x: number, y: number): { distancia: number; cerca: Diente[] } {
    let d2 = Infinity;
    for (const [lx, ly] of LINEA) d2 = Math.min(d2, (x - lx) ** 2 + (y - ly) ** 2);
    return {
      distancia: Math.sqrt(d2),
      cerca: this.dientes.filter((d) => Math.hypot(x - d.centro[0], y - d.centro[1]) < 9),
    };
  }

  /** El gris del CBCT sintético en un punto, en la escala de `GRIS`. */
  gris(x: number, y: number, z: number): number {
    return this.grisesDeColumna(x, y, [z])[0]!;
  }

  /** El gris a lo largo de una vertical. Lo caro es buscar los dientes: se hace una vez. */
  grisesDeColumna(x: number, y: number, alturas: ArrayLike<number>): Float32Array {
    const { distancia, cerca } = this.columna(x, y);
    const salida = new Float32Array(alturas.length);
    for (let k = 0; k < alturas.length; k++) {
      const z = alturas[k]!;
      let g: number = GRIS.aire;
      if (distancia < 9 && z > 6.5 && z < 28) g = GRIS.blando;
      if (distancia < 7 && z > 10 && z < 26) g = distancia > 6 ? GRIS.cortical : GRIS.esponjoso;
      for (const d of cerca) {
        const m = materialDe(d, x, y, z);
        if (m !== null) { g = m; break; }
      }
      salida[k] = g;
    }
    return salida;
  }

  /** La pieza cuya corona o raíz contiene el punto, o 0. */
  piezaEn(x: number, y: number, z: number): number {
    return this.columna(x, y).cerca.find((d) => materialDe(d, x, y, z) !== null)?.fdi ?? 0;
  }
}

/** El punto en los ejes del diente: a lo largo de la arcada, hacia fuera y en altura. */
function enElDiente(d: Diente, x: number, y: number, z: number): Vec3 {
  const dx = x - d.centro[0], dy = y - d.centro[1];
  return [dx * d.tangente[0] + dy * d.tangente[1], dx * d.fuera[0] + dy * d.fuera[1],
    z - d.centro[2]];
}

function materialDe(d: Diente, x: number, y: number, z: number): number | null {
  const [t, n, h] = enElDiente(d, x, y, z);
  // La corona: `|t|⁴ + |n|⁴ + |h|⁴ ≤ 1` en medidas de la pieza, una caja de esquinas redondas.
  const c = (t / (d.ancho / 2)) ** 4 + (n / (d.fondo / 2)) ** 4 + (h / (d.alto / 2)) ** 4;
  const cuello = d.centro[2] + d.alto / 2;
  const subida = (z - cuello) / d.raiz;
  // La raíz arranca dentro de la corona para que no quede un escalón de aire en el cuello.
  const enRaiz = subida >= -0.12 && subida <= 1;
  const grosor = 1 - 0.8 * Math.max(subida, 0);
  let raiz = Infinity;
  if (enRaiz) {
    for (const lado of d.raices === 2 ? [-1, 1] : [0]) {
      const eje = lado * d.ancho * 0.22 * Math.min(1, Math.max(subida, 0) * 3);
      const ra = (d.raices === 2 ? 0.24 : 0.36) * d.ancho * grosor;
      const rn = 0.36 * d.fondo * grosor;
      raiz = Math.min(raiz, Math.hypot((t - eje) / ra, n / rn));
      const pulpa = Math.hypot(t - eje, n) < 0.7;
      if (pulpa && subida < 0.9 && (c <= 1 ? h > -d.alto / 8 : raiz <= 1)) return GRIS.pulpa;
    }
  }
  if (c <= 1) return c > 0.45 && h < d.alto * 0.4 ? GRIS.esmalte : GRIS.dentina;
  return raiz <= 1 ? GRIS.dentina : null;
}

/** Un punto de una superficie, con su normal hacia fuera. */
export interface PuntoSuperficie {
  readonly p: Vec3;
  readonly n: Vec3;
  readonly fdi: number;
}

/** La superficie de las coronas: lo que vería un escáner intraoral. */
export function superficieCoronas(a: Arcada, porCorona: number): PuntoSuperficie[] {
  const aureo = Math.PI * (3 - Math.sqrt(5));
  return a.dientes.flatMap((d) => Array.from({ length: porCorona }, (_, i) => {
    // Direcciones repartidas por igual (espiral de Fibonacci), llevadas a la superficie.
    const h = 1 - (2 * (i + 0.5)) / porCorona;
    const r = Math.sqrt(1 - h * h);
    const [t, n] = [r * Math.cos(i * aureo), r * Math.sin(i * aureo)];
    const k = (t ** 4 + n ** 4 + h ** 4) ** -0.25;
    const local: Vec3 = [t * k * d.ancho / 2, n * k * d.fondo / 2, h * k * d.alto / 2];
    const g: Vec3 = [(t * k) ** 3 / (d.ancho / 2), (n * k) ** 3 / (d.fondo / 2),
      (h * k) ** 3 / (d.alto / 2)];
    return { p: aMundo(d, local, d.centro), n: unitario(aMundo(d, g, [0, 0, 0])), fdi: d.fdi };
  }));
}

/** La encía: una banda a cada lado de la arcada, desde el cuello de los dientes. */
export function superficieEncia(a: Arcada, paso: number): PuntoSuperficie[] {
  const puntos: PuntoSuperficie[] = [];
  const primero = LINEA.findIndex(([x]) => x >= -27), ultimo = LINEA.findIndex(([x]) => x >= 27);
  for (let i = primero; i < ultimo; i++) {
    const [ax, ay] = LINEA[i]!, [bx, by] = LINEA[i + 1]!;
    const largo = Math.hypot(bx - ax, by - ay);
    const [tx, ty] = [(bx - ax) / largo, (by - ay) / largo];
    for (let s = 0; s < largo; s += paso) {
      const x = ax + tx * s, y = ay + ty * s;
      const cerca = [...a.dientes].sort((p, q) =>
        Math.hypot(p.centro[0] - x, p.centro[1] - y) - Math.hypot(q.centro[0] - x, q.centro[1] - y))[0]!;
      const medio = cerca.fondo / 2 + 0.8;
      for (const lado of [-1, 1]) {
        for (let z = 6.8; z < 14; z += paso) {
          // Se abomba hacia el fondo del vestíbulo, como hace de verdad.
          const d = lado * (medio + 0.18 * (z - 6.8));
          puntos.push({ p: [x + ty * d, y - tx * d, z],
            n: unitario([ty * lado, -tx * lado, -0.18]), fdi: 0 });
        }
      }
    }
  }
  return puntos;
}

function aMundo(d: Diente, [t, n, h]: Vec3, origen: Vec3): Vec3 {
  return [origen[0] + t * d.tangente[0] + n * d.fuera[0],
    origen[1] + t * d.tangente[1] + n * d.fuera[1], origen[2] + h];
}

function unitario([x, y, z]: Vec3): Vec3 {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

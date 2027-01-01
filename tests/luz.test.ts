import { describe, expect, it } from 'vitest';

import { LADO_TABLA, luzDe, tablaDeLuz } from '../src/app/Luz';

/**
 * La luz la pone el visor y el color lo pone el caso. Lo que guardan estos tests es que lo primero no
 * se cuele en lo segundo: de frente se ve el tono medido, y en ningún sitio uno más claro.
 */

const RAD = Math.PI / 180;
/** Una cara apartada `grados` de quien mira, hacia `rumbo`: 0 a la derecha, 90 arriba. */
const cara = (grados: number, rumbo = 0): ReturnType<typeof luzDe> => luzDe(
  Math.sin(grados * RAD) * Math.cos(rumbo * RAD), Math.sin(grados * RAD) * Math.sin(rumbo * RAD),
  Math.cos(grados * RAD));
const TODAS = Array.from({ length: 19 }, (_, i) => i * 10)
  .flatMap((g) => Array.from({ length: 24 }, (_, r) => cara(g, r * 15)));

describe('la luz que pone el visor', () => {
  it('una cara de frente se ve con su color, sin un brillo encima', () => {
    expect(luzDe(0, 0, 1)).toEqual({ difusa: 1, esmalte: 0, encia: 0 });
  });

  it('y no sólo en un punto: hasta 8 grados apenas cambia y el esmalte no brilla', () => {
    for (let rumbo = 0; rumbo < 360; rumbo += 15) {
      const { difusa, esmalte } = cara(8, rumbo);
      expect(difusa).toBeGreaterThan(0.97);
      expect(esmalte).toBeLessThan(1e-6);
    }
  });

  it('ninguna cara sale más clara que su color, y ninguna se queda a oscuras', () => {
    for (const { difusa } of TODAS) {
      expect(difusa).toBeLessThanOrEqual(1);
      expect(difusa).toBeGreaterThan(0.25);
    }
  });

  it('el esmalte brilla, y la encía es más mate: menos y más repartido', () => {
    const maximo = (k: 'esmalte' | 'encia'): number => Math.max(...TODAS.map((l) => l[k]));
    expect(maximo('encia')).toBeGreaterThan(0);
    expect(maximo('encia')).toBeLessThan(maximo('esmalte') / 3);
    // Cuántas caras pasan de la mitad de su brillo máximo.
    const ancho = (k: 'esmalte' | 'encia'): number => TODAS.filter((l) => l[k] > maximo(k) / 2).length;
    expect(ancho('encia')).toBeGreaterThan(ancho('esmalte'));
  });

  it('viene de los dos lados por igual, y algo de arriba', () => {
    expect(cara(25, 0).esmalte).toBeCloseTo(cara(25, 180).esmalte, 12);
    expect(cara(60, 90).difusa).toBeGreaterThan(cara(60, -90).difusa);
  });

  it('lo que mira hacia atrás no refleja nada', () => {
    for (let rumbo = 0; rumbo < 360; rumbo += 15) expect(cara(155, rumbo)).toMatchObject({ esmalte: 0, encia: 0 });
  });
});

describe('la tabla que lee el shader', () => {
  const tabla = tablaDeLuz();
  /** Lo que hace `texture2D` con las coordenadas que calcula el shader de `Superficie`. */
  const lee = (x: number, y: number, z: number): number[] => {
    const k = 1 / Math.sqrt(2 * (1 + z)), medio = (LADO_TABLA - 1) / 2;
    const u = medio + x * k * medio, v = medio + y * k * medio;
    const [i, j] = [Math.floor(u), Math.floor(v)], [s, t] = [u - i, v - j];
    const texel = (a: number, b: number, c: number): number =>
      tabla[(Math.min(b, LADO_TABLA - 1) * LADO_TABLA + Math.min(a, LADO_TABLA - 1)) * 4 + c]!;
    return [0, 1, 2].map((c) => (texel(i, j, c) * (1 - s) + texel(i + 1, j, c) * s) * (1 - t)
      + (texel(i, j + 1, c) * (1 - s) + texel(i + 1, j + 1, c) * s) * t);
  };

  it('de frente da exactamente 1 y nada de brillo', () => {
    expect(lee(0, 0, 1)).toEqual([1, 0, 0]);
  });

  it('en cualquier otra dirección da lo mismo que la fórmula', () => {
    for (let grados = 3; grados < 120; grados += 7) {
      for (let rumbo = 0; rumbo < 360; rumbo += 23) {
        const n = [Math.sin(grados * RAD) * Math.cos(rumbo * RAD), Math.sin(grados * RAD) * Math.sin(rumbo * RAD),
          Math.cos(grados * RAD)] as const;
        const { difusa, esmalte, encia } = luzDe(...n);
        [difusa, esmalte, encia].forEach((v, c) => expect(lee(...n)[c]).toBeCloseTo(v, 1.7));
      }
    }
  });
});

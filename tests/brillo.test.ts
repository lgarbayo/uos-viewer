import { Scene, type Points, type ShaderMaterial } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';

import { Splats } from '../src/app/Splats';

/**
 * Cuánto se ve el hueso no puede depender de cuántas gaussianas traiga el campo ni de cuántas se queden
 * sin dibujar. Lo rompía el redondeo: el lienzo es de 8 bits, y lo que pone cada una se redondea a un
 * escalón entero. Aquí se hace esa suma a mano, con lo que lleva el material de la capa: no hay WebGL.
 */

const TONO = 0.66, GANANCIA = 0.05, GRUESO = 9;
const HUESO = 0.35, DIENTE = 0.8;

/** Una losa de `GRUESO` mm con `n` gaussianas en rejilla de paso `[dx, dy, dz]`, o movidas de ella. */
function losa(n: number, [dx, dy, dz]: readonly number[], mueve: number) {
  const nz = Math.round(GRUESO / dz!), nx = Math.ceil(Math.sqrt(n / nz * dy! / dx!)), ny = Math.ceil(n / nz / nx);
  const N = nx * ny * nz;
  const [x, y, z, density] = [0, 1, 2, 3].map(() => new Float32Array(N));
  for (let k = 0, i = 0; k < nz; k++) for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++, i++) {
    // Lo que se mueve cada una, sin azar: la parte decimal de los múltiplos de tres irracionales.
    const [p, q, r] = [i * Math.SQRT2 % 1, i * Math.E % 1, i * Math.PI % 1].map((v) => mueve * (v - 0.5));
    x![i] = a * dx! + p!; y![i] = b * dy! + q!; z![i] = k * dz! + r!;
    // La mitad izquierda, hueso; la derecha, diente.
    density![i] = a < nx / 2 ? HUESO : DIENTE;
  }
  return { ancho: nx * dx!, alto: ny * dy!, campo: { n: N, columnas: { x, y, z, density }, comentarios: {} } };
}

/** Los escalones de 0 a 255 que la capa suma al lienzo, de media, sobre el hueso y sobre el diente. */
function escalones(n: number, paso: readonly number[], mueve: number): { hueso: number; diente: number } {
  const { ancho, alto, campo } = losa(n, paso, mueve);
  const splats = new Splats(new Scene());
  splats.añade('hueso', 'hueso', campo as never, [TONO, TONO, TONO], { ganancia: GANANCIA });
  // @ts-expect-error acceso al estado privado: es lo que hay que inspeccionar.
  const { geometry: g, material } = splats.nubes.get('hueso')! as Points;
  const u = (material as ShaderMaterial).uniforms;
  const alfa = u['ganancia']!.value * u['grosor']!.value;
  const pos = g.getAttribute('position').array, sigma = g.getAttribute('sigma').array;
  const lado = g.getAttribute('radio').array[0]!;
  // Quince por quince píxeles en 6 × 6 mm, en el centro de cada mitad.
  const media = (cx: number): number => {
    const suma = new Float64Array(225);
    for (let i = 0; i < sigma.length; i++) {
      const x = pos[i * 3]! - cx + 3, y = pos[i * 3 + 1]! - alto / 2 + 3;
      if (x < -lado || y < -lado || x > 6 + lado || y > 6 + lado) continue;
      for (let p = 0; p < 225; p++) {
        const r2 = 4 * ((x - (p % 15) * 0.4) ** 2 + (y - Math.floor(p / 15) * 0.4) ** 2) / lado ** 2;
        if (r2 <= 1) suma[p]! += Math.round(255 * TONO * Math.min(1, alfa * sigma[i]!) * Math.exp(-2.5 * r2));
      }
    }
    return suma.reduce((a, b) => a + b) / 225;
  };
  return { hueso: media(ancho / 4), diente: media(ancho * 3 / 4) };
}

describe.each([
  ['de vóxel cúbico', [0.3, 0.3, 0.3], 0],
  ['de cortes gruesos', [0.3, 0.3, 0.6], 0],
  ['de vóxel fino', [0.15, 0.15, 0.15], 0],
  ['con los puntos fuera de rejilla', [0.3, 0.3, 0.3], 0.3],
])('el hueso de un CBCT %s', (_, paso, mueve) => {
  const MILLONES = [0.6, 1.45, 1.66, 3];
  let luz: { hueso: number; diente: number }[];
  beforeAll(() => { luz = MILLONES.map((m) => escalones(m * 1e6, paso, mueve)); }, 60_000);

  it('se ve, traiga los puntos que traiga', () => {
    for (const l of luz) expect(l.hueso).toBeGreaterThan(15);
  });

  it('y se ve igual, se queden los que se queden sin dibujar', () => {
    for (const t of ['hueso', 'diente'] as const) {
      const v = luz.map((l) => l[t]);
      expect(Math.max(...v) / Math.min(...v)).toBeLessThan(1.25);
    }
  });
});

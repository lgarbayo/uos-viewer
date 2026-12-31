import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { entreVecinas } from '../src/app/Caso';
import type { Camara } from '../src/app/Escena';

/** El emisor encuadra cada pieza al ras, y tan cerca las gaussianas son manchas. */
describe('la vista guardada de una pieza', () => {
  const deCerca: Camara = { position: [3, -24, 9], target: [1, 2, 3], up: [0, 0, 1], fov: 35 };
  const hacia = (c: Camara): Vector3 => new Vector3(...c.position).sub(new Vector3(...c.target));
  /** Los milímetros que caben en la pantalla, de arriba abajo, a la altura de lo que se mira. */
  const alto = (c: Camara): number => 2 * hacia(c).length() * Math.tan((c.fov ?? 35) * Math.PI / 360);

  it('se aleja hasta que caben sus vecinas, sin dejar de mirarla desde el mismo lado', () => {
    expect(alto(deCerca)).toBeLessThan(20);
    for (const v of [deCerca, { ...deCerca, fov: 20 }, { ...deCerca, fov: undefined }]) {
      const c = entreVecinas(v);
      expect(alto(c)).toBeCloseTo(40, 6);
      expect(hacia(c).angleTo(hacia(v))).toBeLessThan(1e-6);
      expect({ ...c, position: null }).toEqual({ ...v, position: null });
    }
  });

  it('si el emisor ya la guardó más lejos, se queda donde está', () => {
    const lejos: Camara = { ...deCerca, position: [10, -90, 40] };
    expect(hacia(entreVecinas(lejos)).distanceTo(hacia(lejos))).toBeLessThan(1e-9);
  });
});

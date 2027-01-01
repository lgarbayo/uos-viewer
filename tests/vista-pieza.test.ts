import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { entreVecinas, type VistaJSON } from '../src/app/Caso';
import type { Camara } from '../src/app/Escena';
import { nombreDeVista } from '../src/app/ui/vistas';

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

  it('si también se ve la raíz, sube o baja hasta el centro del diente entero, sin irse a un lado', () => {
    for (const [alto, torcida] of [[12, 1], [-9, 2]] as const) {
      const c = entreVecinas({ ...deCerca, up: [0, 0, torcida] }, new Vector3(4, 7, alto));
      expect(c.target).toEqual([1, 2, alto]);
      expect(hacia(c).distanceTo(hacia(entreVecinas(deCerca)))).toBeLessThan(1e-9);
    }
  });

  it('si el emisor ya la guardó más lejos, se queda donde está', () => {
    const lejos: Camara = { ...deCerca, position: [10, -90, 40] };
    expect(hacia(entreVecinas(lejos)).distanceTo(hacia(lejos))).toBeLessThan(1e-9);
  });
});

describe('cómo se llama una vista guardada', () => {
  const nombres = (id: string, label: string, visit = 'v1') =>
    (['es', 'en'] as const).map((i) => nombreDeVista({ id, label, visit } as VistaJSON, i));

  it('las que escribe el exportador, en el idioma de la interfaz. En español, como las escribe él', () => {
    expect(nombres('view.oclusal', 'Oclusal')).toEqual(['Oclusal', 'Occlusal']);
    expect(nombres('view.frontal', 'Frontal')).toEqual(['Frontal', 'Frontal']);
    expect(nombres('view.vestibular_derecha', 'Vestibular derecha')).toEqual(['Vestibular derecha', 'Right buccal']);
    expect(nombres('view.vestibular_izquierda', 'Vestibular izquierda')).toEqual(['Vestibular izquierda', 'Left buccal']);
    expect(nombres('view.pieza_24', 'Pieza 24')).toEqual(['Pieza 24', 'Tooth 24']);
  });

  it('las de la segunda visita también: su id lleva detrás el de ella', () => {
    expect(nombres('view.vestibular_derecha_v2', 'Vestibular derecha', 'v2')).toEqual(['Vestibular derecha', 'Right buccal']);
    expect(nombres('view.pieza_24_v2', 'Pieza 24', 'v2')).toEqual(['Pieza 24', 'Tooth 24']);
  });

  it.each(['view.frontal_cerca', 'view.oclusal_v2', 'view.pieza_2', 'view.pieza_240', 'view.constructor', 'view.pieza',
    'view.implante', 'oclusal', undefined])('cualquier otra, con su etiqueta: %s', (id) => {
    expect(nombres(id as string, 'Lo que puso quien la guardó')).toEqual(Array(2).fill('Lo que puso quien la guardó'));
  });
});

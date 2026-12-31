import {
  OneFactor, OneMinusSrcAlphaFactor, OneMinusSrcColorFactor, Scene, ZeroFactor, type ShaderMaterial,
} from 'three';
import { describe, expect, it } from 'vitest';

import { Splats, type Composicion } from '../src/app/Splats';

/**
 * Las capas del CBCT se dibujan sin ordenar sus gaussianas, así que la mezcla tiene que dar lo mismo en
 * cualquier orden. Aquí se hace a mano con los factores que lleva el material de la capa: no hay WebGL.
 */

const MARFIL: [number, number, number] = [0.95, 0.88, 0.72];
type Rgb = readonly number[];

/** Lo que queda en el lienzo al echar encima de `fondo` una gaussiana de cada una de esas alfas. */
function mezcla(modo: Composicion, alfas: readonly number[], fondo: Rgb): Rgb {
  const splats = new Splats(new Scene());
  const una = Float32Array.of(0, 1);
  splats.añade('raices', 'raíces', { n: 2, comentarios: {},
    columnas: { x: una, y: una, z: una, density: una } }, MARFIL, { composicion: modo });
  // @ts-expect-error acceso al estado privado: es lo que hay que inspeccionar.
  const m = splats.nubes.get('raices')!.material as ShaderMaterial;
  const factor = (f: number, src: number, alfa: number): number => ({ [ZeroFactor]: 0, [OneFactor]: 1,
    [OneMinusSrcAlphaFactor]: 1 - alfa, [OneMinusSrcColorFactor]: 1 - src })[f]!;
  // El alfa del lienzo no se toca: si bajara, se vería la página a través.
  expect([m.blendSrcAlpha, m.blendDstAlpha]).toEqual([ZeroFactor, OneFactor]);
  return alfas.reduce<Rgb>((dst, alfa) => dst.map((d, k) => {
    const src = MARFIL[k]! * alfa;
    return Math.min(1, src * factor(m.blendSrc, src, alfa) + d * factor(m.blendDst!, src, alfa));
  }), fondo);
}

const cerca = (a: Rgb, b: Rgb): void => a.forEach((v, k) => expect(v).toBeCloseTo(b[k]!, 6));

describe('cómo se mezcla una capa del CBCT', () => {
  const NEGRO: Rgb = [0.05, 0.05, 0.05], BEIGE: Rgb = [0.96, 0.94, 0.9];
  const alfas = [0.02, 0.3, 0.11, 0.07, 0.24];

  it.each([['emision', NEGRO], ['velo', NEGRO], ['absorcion', BEIGE]] as const)(
    '%s: da igual el orden de las gaussianas', (modo, fondo) => {
      cerca(mezcla(modo, alfas, fondo), mezcla(modo, [...alfas].reverse(), fondo));
    });

  it('donde se cruzan muchas raíces, el velo se queda en su marfil; sumando salía blanco', () => {
    const muchas = Array<number>(300).fill(0.1);
    cerca(mezcla('velo', muchas, NEGRO), MARFIL);
    cerca(mezcla('emision', muchas, NEGRO), [1, 1, 1]);
  });
});

import { Box3, Euler, Matrix4, Vector3 } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Camara, Escena as TipoEscena } from '../src/app/Escena';
import { lienzoFalso, ponVentanaFalsa } from './lienzo-falso';

/**
 * Dos lienzos, dos cámaras y UNA transformación entre ellas. Lo que guardan estos tests: que se
 * muevan a la vez se toque la que se toque, que con una registración miren al mismo punto de la
 * boca, y que sin ella cada una parta de su propia vista guardada y nadie las dé por alineadas.
 */

vi.mock('three', async (original) => ({ ...await original<typeof import('three')>(),
  WebGLRenderer: (await import('./lienzo-falso')).RendererFalso }));

const { Escena } = await import('../src/app/Escena');
const { Pareja } = await import('../src/app/Pareja');

/** Del escaneo de una visita al de la otra: un giro grande y un desplazamiento cualquiera. */
const DE_A_A_B = new Matrix4().makeRotationFromEuler(new Euler(0.7, -0.4, 1.9)).setPosition(30, -12, 55);

const frontal: Camara = { position: [10, -90, 20], target: [2, 5, 8], up: [0, 0.1, 1], fov: 28 };
/** «La misma» vista guardada en la otra visita, que nadie ha registrado: más lejos y en otros ejes. */
const frontalDeB: Camara = { position: [-140, 30, 10], target: [-5, 25, 12], up: [0.05, 0, 1], fov: 50 };

const controlesDe = (e: TipoEscena): OrbitControls =>
  (e as unknown as { controles: OrbitControls }).controles;
const distancia = ({ pose: { ojo, mira } }: TipoEscena): number => ojo.distanceTo(mira);

/** Lo más que se separa la cámara de `b` de la de `a` llevada con `m`, en mm. */
function separacion(a: TipoEscena, b: TipoEscena, m: Matrix4): number {
  const p = a.pose, q = b.pose;
  return Math.max(p.ojo.applyMatrix4(m).distanceTo(q.ojo), p.mira.applyMatrix4(m).distanceTo(q.mira),
    p.arriba.normalize().transformDirection(m).distanceTo(q.arriba.normalize()));
}

/** Los ejes de lo que se ve: derecha, arriba y hacia quien mira, con origen en lo que se mira. */
const ejes = ({ pose: { ojo, mira, arriba } }: TipoEscena): Matrix4 =>
  new Matrix4().lookAt(ojo, mira, arriba).setPosition(mira);

describe('dos visitas con la cámara sincronizada', () => {
  let a: TipoEscena, b: TipoEscena;
  beforeAll(ponVentanaFalsa);
  afterAll(() => vi.unstubAllGlobals());
  beforeEach(() => { a = new Escena(lienzoFalso()); b = new Escena(lienzoFalso()); });

  it('con una registración miran al mismo punto de la boca, se mueva la que se mueva', () => {
    const pareja = new Pareja(a, b, DE_A_A_B);
    pareja.aplica(frontal, null);
    expect(a.pose.mira.toArray()).toEqual(frontal.target);
    expect(separacion(a, b, DE_A_A_B)).toBeLessThan(1e-9);

    controlesDe(a).rotateLeft(0.6);
    controlesDe(a).dollyIn(1.4);
    controlesDe(a).pan(40, -15);
    expect(separacion(a, b, DE_A_A_B)).toBeLessThan(1e-9);

    const antes = a.pose.ojo;
    controlesDe(b).rotateUp(0.3);
    controlesDe(b).dollyOut(1.7);
    expect(a.pose.ojo.distanceTo(antes)).toBeGreaterThan(5);
    expect(separacion(a, b, DE_A_A_B)).toBeLessThan(1e-9);
  });

  it('con una registración vale una vista que sólo guarde la segunda', () => {
    const pareja = new Pareja(a, b, DE_A_A_B);
    pareja.aplica(null, frontalDeB);
    expect(b.pose.mira.distanceTo(new Vector3(...frontalDeB.target))).toBeLessThan(1e-9);
    expect(separacion(a, b, DE_A_A_B)).toBeLessThan(1e-9);
  });

  it('una vista que mira justo al origen también llega al otro lado', () => {
    // Un escaneo centrado la trae así, y a los controles recién hechos no les parece un cambio.
    const pareja = new Pareja(a, b, DE_A_A_B);
    pareja.aplica(frontal, null);
    pareja.aplica({ ...frontal, target: [0, 0, 0] }, null);
    expect(separacion(a, b, DE_A_A_B)).toBeLessThan(1e-9);
  });

  it('sin registrar, cada lado mira donde dice SU vista guardada', () => {
    const pareja = new Pareja(a, b, null);
    pareja.aplica(frontal, frontalDeB);
    expect(a.pose.mira.toArray()).toEqual(frontal.target);
    expect(b.pose.mira.distanceTo(new Vector3(...frontalDeB.target))).toBeLessThan(1e-9);
    // Y desde donde dice: la dirección es la de su vista.
    const suya = new Vector3(...frontalDeB.target).sub(new Vector3(...frontalDeB.position)).normalize();
    const { ojo, mira } = b.pose;
    expect(mira.sub(ojo).normalize().distanceTo(suya)).toBeLessThan(1e-9);
  });

  it('sin registrar, a la misma distancia y con el mismo ángulo: un diente no sale mayor en una', () => {
    const pareja = new Pareja(a, b, null);
    pareja.aplica(frontal, frontalDeB);
    // La de B estaba guardada a 137 mm y la de A a 96: comparadas así, todo saldría más pequeño en B.
    expect(distancia(b)).toBeCloseTo(distancia(a), 9);
    expect([a.pose.fov, b.pose.fov]).toEqual([28, 28]);
  });

  it('sin registrar, giran a la vez desde ahí, y cambiar de vista las vuelve a anclar', () => {
    const pareja = new Pareja(a, b, null);
    pareja.aplica(frontal, frontalDeB);
    const ancla = ejes(b).multiply(ejes(a).invert());
    controlesDe(b).rotateLeft(1.1);
    controlesDe(a).dollyIn(1.3);
    expect(separacion(a, b, ancla)).toBeLessThan(1e-9);

    pareja.aplica({ ...frontal, target: [20, 5, 8] }, frontalDeB);
    expect(b.pose.mira.distanceTo(new Vector3(...frontalDeB.target))).toBeLessThan(1e-9);
  });

  it('la inercia que le quedara a la que sigue no la separa', () => {
    const pareja = new Pareja(a, b, DE_A_A_B);
    pareja.aplica(frontal, null);
    // Se suelta B girando y se coge A: cada fotograma dibuja las dos.
    controlesDe(b).rotateLeft(0.8);
    controlesDe(a).rotateLeft(-0.5);
    for (let i = 0; i < 10; i++) { a.dibuja(); b.dibuja(); }
    expect(separacion(a, b, DE_A_A_B)).toBeLessThan(1e-9);
  });

  it('la proyección ortográfica y su zoom cambian en las dos', () => {
    const pareja = new Pareja(a, b, DE_A_A_B);
    pareja.aplica(frontal, null);
    b.ponOrtografica(true);
    expect(a.esOrtografica).toBe(true);
    controlesDe(a).dollyIn(2);
    expect(a.pose.zoom).not.toBe(1);
    expect(b.pose).toMatchObject({ zoom: a.pose.zoom, medioAlto: a.pose.medioAlto, ortografica: true });
    expect(separacion(a, b, DE_A_A_B)).toBeLessThan(1e-9);
    a.ponOrtografica(false);
    expect(b.esOrtografica).toBe(false);
  });

  it('la que se une después coge el encuadre de la que ya se veía, también en ortográfica', () => {
    const caja = new Box3(new Vector3(-30, -10, -30), new Vector3(30, 10, 30));
    a.ponOrtografica(true);
    a.encuadraCaja(caja);
    b.encuadraCaja(caja.clone().expandByScalar(20));
    new Pareja(a, b, null);
    const alto = (e: TipoEscena): number => (e.camera as unknown as { top: number }).top;
    expect(b.esOrtografica).toBe(true);
    expect(alto(b)).toBe(alto(a));
    expect(distancia(b)).toBeCloseTo(distancia(a), 9);
  });

  it('al separarlas, cada una vuelve a ir por su cuenta', () => {
    const pareja = new Pareja(a, b, DE_A_A_B);
    pareja.aplica(frontal, null);
    pareja.dispose();
    const quieta = b.pose.ojo;
    controlesDe(a).rotateLeft(1);
    expect(b.pose.ojo.distanceTo(quieta)).toBe(0);
  });
});

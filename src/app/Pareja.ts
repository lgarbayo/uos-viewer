/**
 * Dos cámaras que se mueven a la vez, una por visita.
 *
 * Entre las dos hay una transformación rígida FIJA, y de dónde sale es toda la diferencia:
 *
 * - **Si una registración declarada une los dos marcos, es ésa.** Las dos cámaras miran entonces al
 *   mismo sitio de la boca.
 * - **Si no, es la que lleva una vista guardada de un lado a la misma vista del otro.** Sirve para
 *   girar y acercarse a la vez, y nada más: el mismo punto de la pantalla NO es el mismo punto de
 *   la boca, y la interfaz lo dice.
 *
 * ⚠️ Ni aquí ni en ningún otro sitio se alinea una visita con otra, y nunca se dibujan juntas: cada
 * una está en su lienzo y en su marco. Lo único que cruza de un lado a otro es la cámara.
 */

import { Matrix4, Vector3 } from 'three';

import type { Camara, Escena, Pose } from './Escena';

type Mirada = Pick<Pose, 'ojo' | 'mira' | 'arriba'>;

const miradaDe = (c: Camara): Mirada => ({ ojo: new Vector3().fromArray(c.position),
  mira: new Vector3().fromArray(c.target), arriba: new Vector3().fromArray(c.up) });

/**
 * Lleva lo que se ve desde `a` a lo que se ve desde `b`.
 *
 * ⚠️ El origen es lo que se MIRA, no la cámara: así las dos quedan a la misma distancia. Con la de
 * cada vista, que el emisor calcula con el tamaño de su arcada, un diente saldría mayor en una
 * visita que en otra sólo por el encuadre.
 */
function entre(a: Mirada, b: Mirada): Matrix4 {
  const ejes = ({ ojo, mira, arriba }: Mirada): Matrix4 =>
    new Matrix4().lookAt(ojo, mira, arriba).setPosition(mira);
  return ejes(b).multiply(ejes(a).invert());
}

export class Pareja {
  /** Lleva puntos de la escena de `a` a la de `b`. */
  private deAaB: Matrix4;
  private copiando = false;

  /** `union`: del marco de `a` al de `b`, si alguna registración declarada los une. */
  constructor(
    private readonly a: Escena, private readonly b: Escena, private readonly union: Matrix4 | null,
  ) {
    this.deAaB = union ?? entre(a.pose, b.pose);
    a.alMover = () => this.copia(a, b, this.deAaB);
    b.alMover = () => this.copia(b, a, this.deAaB.clone().invert());
    a.alMover();
  }

  /**
   * La misma vista en los dos lados. Con los marcos unidos basta la de uno; sin unir hacen falta
   * las dos, y cada lado usa la suya.
   */
  aplica(a: Camara | null, b: Camara | null): void {
    if (!this.union && a && b) this.deAaB = entre(miradaDe(a), miradaDe(b));
    if (a) this.a.aplicaVista(a);
    else if (b) this.b.aplicaVista(b);
  }

  dispose(): void {
    this.a.alMover = null;
    this.b.alMover = null;
  }

  private copia(de: Escena, a: Escena, m: Matrix4): void {
    // Poner la otra cámara también la mueve, y volvería aquí.
    if (this.copiando) return;
    this.copiando = true;
    const p = de.pose;
    a.ponPose({ ...p, ojo: p.ojo.applyMatrix4(m), mira: p.mira.applyMatrix4(m),
      arriba: p.arriba.transformDirection(m) });
    this.copiando = false;
  }
}

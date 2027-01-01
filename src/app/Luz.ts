/**
 * La luz con la que se enseña la superficie del escaneo. **La pone el visor: no es del caso.**
 *
 * Es la de una foto de clínica: dos difusores altos, uno a cada lado de la cámara, que se mueven con
 * ella. Cuánta luz recibe una cara y cuánto brillo devuelve dependen sólo de hacia dónde mira, vista
 * desde el ojo, así que se calculan aquí una vez, en una tabla, y el shader la consulta.
 *
 * ⚠️ **Dos cosas no son a gusto: de ellas depende que el color siga siendo el medido.**
 * - Una cara que mira de frente recibe exactamente 1 y no refleja nada: se ve con su color.
 * - Ninguna recibe más de 1. La luz oscurece lo que se aparta y nunca aclara. Lo único que se suma al
 *   color es el brillo, que es blanco y va aparte.
 */

const RAD = Math.PI / 180;

/** Un difusor: a cuántos grados de la cámara está, a qué altura y cuánto mide, de medio lado. */
const DIFUSOR = { lado: 50, altura: 10, ancho: 4, alto: 14 };
/** Desde dónde llega la luz que reparten los dos, en grados a cada lado. */
const LATERAL = 45;
/** Lo que se ilumina aunque no lo mire ningún difusor: la luz que rebota en todo lo demás. */
const REBOTE = 0.45;
/** Cuánto menos recibe lo que mira hacia abajo. Sin esto, arriba y abajo se ven igual. */
const SOMBRA_DE_ABAJO = 0.3;

/**
 * El brillo de cada material: su fuerza donde se ve el difusor entero y cómo de borroso lo refleja, en
 * grados. El esmalte mojado es casi un espejo. La encía es más mate: refleja menos y más borroso.
 */
const ESMALTE = { fuerza: 0.4, borde: 16 };
const ENCIA = { fuerza: 0.12, borde: 38 };

export interface Luz {
  /** Por cuánto se multiplica el color medido. De 0 a 1. */
  readonly difusa: number;
  /** El blanco que se le suma: el reflejo en el esmalte y en la encía. */
  readonly esmalte: number;
  readonly encia: number;
}

/** 1 dentro de `medio`, 0 a partir de `medio + borde`, y una caída suave entre los dos. */
function ventana(distancia: number, medio: number, borde: number): number {
  const t = Math.min(1, Math.max(0, (medio + borde - distancia) / borde));
  return t * t * (3 - 2 * t);
}

/** La luz de una cara cuya normal es `(x, y, z)`: `x` a la derecha, `y` arriba, `z` hacia el ojo. */
export function luzDe(x: number, y: number, z: number): Luz {
  const seno = Math.sin(LATERAL * RAD), coseno = Math.cos(LATERAL * RAD);
  const directa = (Math.max(0, x * seno + z * coseno) + Math.max(0, -x * seno + z * coseno)) / (2 * coseno);
  const difusa = (REBOTE + (1 - REBOTE) * directa) * (1 - SOMBRA_DE_ABAJO * Math.max(0, -y) ** 2);

  // Hacia dónde refleja: el rayo que sale del ojo, rebotado en la cara.
  const rumbo = Math.abs(Math.atan2(2 * z * x, 2 * z * z - 1)) / RAD;
  const altura = Math.asin(Math.min(1, Math.max(-1, 2 * z * y))) / RAD;
  const brillo = ({ fuerza, borde }: typeof ESMALTE): number => z <= 0 ? 0 : fuerza *
    ventana(Math.abs(rumbo - DIFUSOR.lado), DIFUSOR.ancho, borde) *
    ventana(Math.abs(altura - DIFUSOR.altura), DIFUSOR.alto, borde);
  return { difusa, esmalte: brillo(ESMALTE), encia: brillo(ENCIA) };
}

/** Lado de la tabla. Impar, para que la cara de frente caiga en el centro de un texel y salga exacta. */
export const LADO_TABLA = 257;

/**
 * La tabla que lee el shader: difusa, esmalte y encía de cada dirección, en RGBA.
 *
 * La normal a un ángulo `a` del ojo cae a `sen(a/2)` del centro: así caben también las que miran hacia
 * atrás, que al interpolar normales salen en las siluetas, y nada se estira en el borde.
 */
export function tablaDeLuz(): Float32Array {
  const tabla = new Float32Array(LADO_TABLA * LADO_TABLA * 4);
  const medio = (LADO_TABLA - 1) / 2;
  for (let j = 0, o = 0; j < LADO_TABLA; j++) {
    for (let i = 0; i < LADO_TABLA; i++, o += 4) {
      const u = (i - medio) / medio, v = (j - medio) / medio;
      const r = Math.hypot(u, v), angulo = 2 * Math.asin(Math.min(1, r));
      const k = r > 0 ? Math.sin(angulo) / r : 0;
      const { difusa, esmalte, encia } = luzDe(u * k, v * k, Math.cos(angulo));
      tabla.set([difusa, esmalte, encia, 1], o);
    }
  }
  return tabla;
}

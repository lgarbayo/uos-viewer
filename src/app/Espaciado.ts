/**
 * Cuánto separa una nube sus gaussianas: lo que decide de qué tamaño se dibujan.
 *
 * Va en un módulo aparte, sin `three`, para poder probarlo sin rasterizador.
 */

/** Cuántos puntos se muestrean para medir el espaciado. Bastan pocos: es una mediana. */
const MUESTRA_ESPACIADO = 1500;

/**
 * Cuánto tiene que apuntar un vecino a lo largo de un eje para contar como «vecino en ese
 * eje»: el coseno del ángulo entre el desplazamiento y el eje. 0,9 son unos 25°.
 */
const COSENO_EJE = 0.9;

/**
 * Qué fracción de las muestras tiene que encontrar vecino en un eje para que ese eje
 * cuente. En una cáscara fina (una corona) casi nadie tiene vecino a través de ella, y esas
 * pocas distancias no dicen nada de la rejilla.
 */
const FRACCION_EJE = 0.25;

export interface Espaciado {
  /**
   * Distancia mediana al vecino más próximo, en cualquier dirección. El sigma natural de
   * la nube.
   */
  readonly vecino: number;
  /**
   * La mediana, eje a eje (x, y, z del marco del campo), de la distancia al vecino más
   * próximo que cae en ese eje. `null` si en ese eje no hay vecinos bastantes.
   */
  readonly porEje: readonly [number | null, number | null, number | null];
  /**
   * El espaciado que hay que cubrir para que no queden huecos: el mayor de los anteriores.
   *
   * ⚠️ **Existe porque un CBCT no es isótropo.** En los dos casos de prueba la rejilla es
   * 0,3 × 0,3 mm en el corte y 0,45 o 0,6 mm entre cortes. El vecino más próximo cae
   * siempre en el corte —0,3 mm— y unos splats de ese tamaño dejan entre corte y corte una
   * franja vacía: el hueso salía rayado en horizontal, como una persiana.
   */
  readonly cobertura: number;
  /** Cuánto sitio le toca a cada gaussiana, en mm³. Sale de contar cuántas hay cerca de otra. */
  readonly celda: number;
}

/**
 * Mide el espaciado de una nube. Ver `Espaciado`.
 *
 * ⚠️ **Se consulta contra TODOS los puntos, no contra una muestra**, y la diferencia no es
 * un matiz: la primera versión medía 1.500 puntos repartidos por toda la mandíbula y
 * calculaba la distancia **entre ellos**, o sea el espaciado de la muestra. Daba 2,22 mm
 * donde el real es 0,47 —casi cinco veces— y con eso los splats salían del tamaño de un
 * diente.
 *
 * Se indexan los puntos en una rejilla uniforme y cada consulta mira su celda y las 26 de
 * alrededor. Construirla es lineal y las consultas son constantes; un KD-tree daría lo
 * mismo con más código que mantener.
 */
export function mideEspaciado(pos: Float32Array, n: number): Espaciado {
  const nada: Espaciado = { vecino: 0, porEje: [null, null, null], cobertura: 0, celda: 0 };
  if (n < 2) return nada;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const diagonal = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ);
  if (!(diagonal > 0)) return nada;
  // El lado de las celdas y el radio de la bola en la que se cuentan vecinas. Del orden del
  // espaciado esperado para una nube volumétrica: sólo hace falta que caigan unos pocos puntos.
  const radio = Math.max(diagonal / Math.cbrt(n), 1e-6) * 2;
  const clave = (x: number, y: number, z: number): number =>
    (Math.floor((x - minX) / radio) * 73856093) ^
    (Math.floor((y - minY) / radio) * 19349663) ^
    (Math.floor((z - minZ) / radio) * 83492791);

  const rejilla = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const k = clave(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
    const c = rejilla.get(k);
    if (c) c.push(i);
    else rejilla.set(k, [i]);
  }

  const m = Math.min(MUESTRA_ESPACIADO, n);
  const paso = n / m;
  const d: number[] = [];
  const dentro: number[] = [];
  const ejes: [number[], number[], number[]] = [[], [], []];
  const c2 = COSENO_EJE * COSENO_EJE;
  for (let q = 0; q < m; q++) {
    const i = Math.floor(q * paso);
    const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!;
    let mejor = Infinity;
    let cuantas = 1;
    const mejorEje = [Infinity, Infinity, Infinity];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const c = rejilla.get(clave(x + dx * radio, y + dy * radio, z + dz * radio));
          if (!c) continue;
          for (const j of c) {
            if (j === i) continue;
            const a = pos[j * 3]! - x;
            const b = pos[j * 3 + 1]! - y;
            const e = pos[j * 3 + 2]! - z;
            const r = a * a + b * b + e * e;
            if (r === 0) continue;
            if (r < mejor) mejor = r;
            if (r <= radio * radio) cuantas++;
            // Vecino «en el eje k» si el desplazamiento apunta casi entero a lo largo de k.
            if (a * a >= c2 * r && r < mejorEje[0]!) mejorEje[0] = r;
            if (b * b >= c2 * r && r < mejorEje[1]!) mejorEje[1] = r;
            if (e * e >= c2 * r && r < mejorEje[2]!) mejorEje[2] = r;
          }
        }
      }
    }
    if (Number.isFinite(mejor)) d.push(Math.sqrt(mejor));
    dentro.push(cuantas);
    for (let k = 0; k < 3; k++) {
      if (Number.isFinite(mejorEje[k]!)) ejes[k]!.push(Math.sqrt(mejorEje[k]!));
    }
  }
  if (!d.length) return nada;
  const vecino = mediana(d);
  const porEje = ejes.map((e) => (e.length >= FRACCION_EJE * m ? mediana(e) : null)) as
    unknown as [number | null, number | null, number | null];
  const cobertura = Math.max(vecino, ...porEje.map((e) => e ?? 0));
  return { vecino, porEje, cobertura, celda: 4 / 3 * Math.PI * radio ** 3 / mediana(dentro) };
}

/**
 * El paso de la rejilla de un CBCT en cada eje, en mm. `null` si la nube no está en rejilla: un campo
 * ajustado, por ejemplo. Vale con una muestra de la nube.
 */
export function mideRejilla(ejes: readonly ArrayLike<number>[]): number[] | null {
  const pasos = ejes.map((c) => mideCortes(c)?.paso ?? 0);
  return pasos.every((p) => p > 0) ? pasos : null;
}

/** Con cuántas gaussianas se dibuja un campo de densidad y qué le toca a cada una. */
export interface Reparto {
  readonly cuantas: number;
  /** A qué distancia quedan unas de otras, en mm. */
  readonly separacion: number;
  /** El grueso de tejido que pone cada una, en mm: el de su trozo, repartido en `separacion`². */
  readonly grosor: number;
}

/**
 * Reparte `n` gaussianas entre las que se van a dibujar. A cada una le tocan `celda` mm³, y `separadas` es
 * lo que hay de una a otra en el eje en que más distan.
 *
 * ⚠️ **Lo que se ve no puede depender de cuántas se queden fuera.** Si se dibuja una de cada tres, cada
 * una lleva el tejido de tres. Antes no: al separarse se dibujaban más grandes y más tenues, y lo que
 * faltaba no lo devolvía nadie. De 1,45 a 1,66 millones de puntos el hueso desaparecía.
 *
 * ⚠️ **Y ninguna puede ser tan tenue que no cuente.** El lienzo es de 8 bits: lo que pone cada gaussiana
 * se redondea, y por debajo de medio escalón es cero aunque haya cien delante. Si no llegan a
 * `grosorMinimo` se dibujan menos, y cada una lleva más.
 */
export function reparte(
  n: number, celda: number, separadas: number, tope: number, grosorMinimo: number,
): Reparto {
  let volumen = celda * Math.max(1, n / tope);
  let separacion = Math.max(separadas, Math.cbrt(volumen));
  if (volumen / separacion ** 2 < grosorMinimo) {
    separacion = Math.max(separacion, grosorMinimo);
    volumen = grosorMinimo * separacion ** 2;
  }
  return { cuantas: Math.max(1, Math.min(n, tope, Math.round(celda * n / volumen))), separacion,
    grosor: volumen / separacion ** 2 };
}

function mediana(v: number[]): number {
  v.sort((x, y) => x - y);
  return v[Math.floor(v.length / 2)]!;
}

/**
 * Cómo están repartidos los cortes de un volumen a lo largo de su eje de corte.
 *
 * ⚠️ **Existe por el CBCT del caso A de noviembre, que llega en cortes sueltos.** Son 65
 * cortes repartidos por 46,5 mm con huecos de 0,3 a 6,75 mm entre uno y otro, donde una
 * serie completa a 0,3 mm tendría 156. Cada corte se dibuja bien, pero entre ellos no hay
 * nada que dibujar: la capa sale como una persiana de láminas grises con los bordes rectos
 * de la caja, que no se parece a un maxilar. Ensanchar los splats hasta tapar los huecos
 * sería inventar hueso donde el contenedor no trae medida, así que el visor no lo hace:
 * lo mide, lo dice, y no enciende la capa de salida.
 */
export interface Cortes {
  /** Cuántos cortes distintos trae. */
  readonly n: number;
  /** El paso regular de la serie: la separación más frecuente entre cortes vecinos. */
  readonly paso: number;
  /** El mayor hueco entre dos cortes vecinos. */
  readonly hueco: number;
  /** De punta a punta, a lo largo del eje. */
  readonly extension: number;
  /** Los cortes que tendría la serie a su paso regular, sin huecos. */
  readonly esperados: number;
  /**
   * Si faltan cortes: algún hueco de al menos el doble del paso. Un CBCT completo es
   * regular, con el mismo paso de punta a punta.
   */
  readonly incompleto: boolean;
}

/** A qué precisión se comparan dos coordenadas para decir que son el mismo corte, en mm. */
const PRECISION_CORTE = 1e-3;

/**
 * Los cortes que hay en `c`: las coordenadas, a lo largo del eje de corte, de las gaussianas de un
 * campo o de los cortes de la serie. `null` si no caen en una rejilla o si sólo hay uno. Ver `Cortes`.
 */
export function mideCortes(c: ArrayLike<number>): Cortes | null {
  const valores = new Set<number>();
  for (let i = 0; i < c.length; i++) {
    valores.add(Math.round(c[i]! / PRECISION_CORTE));
    // Una nube que no está en rejilla tiene casi tantos valores como puntos: no hay
    // cortes que contar, y seguir sólo gastaría memoria.
    if (valores.size > 4096) return null;
  }
  if (valores.size < 2) return null;
  const v = [...valores].sort((a, b) => a - b).map((k) => k * PRECISION_CORTE);
  const huecos = v.slice(1).map((w, i) => w - v[i]!);
  const paso = moda(huecos);
  const hueco = Math.max(...huecos);
  const extension = v[v.length - 1]! - v[0]!;
  return {
    n: v.length, paso, hueco, extension,
    esperados: Math.round(extension / paso) + 1,
    incompleto: hueco >= 2 * paso - PRECISION_CORTE,
  };
}

/** El valor más frecuente, redondeado a la precisión de corte. */
function moda(v: readonly number[]): number {
  const cuenta = new Map<number, number>();
  for (const d of v) {
    const k = Math.round(d / PRECISION_CORTE);
    cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
  }
  let k = 0, max = -1;
  for (const [clave, c] of cuenta) if (c > max || (c === max && clave < k)) { k = clave; max = c; }
  return k * PRECISION_CORTE;
}

/**
 * El botón que enseña la superficie del escaneo con luz, y la línea que dice qué pone el visor.
 *
 * ⚠️ **Mientras está puesta, la línea no se puede quitar.** Con brillo, el modelo se parece a una foto, y
 * no lo es: la luz no estaba allí. Tiene que decirlo la misma pantalla, no un panel que haya que abrir.
 */

import type { Caso } from '../Caso';
import type { InfoSuperficie } from '../Superficie';
import { useTextos, type Idioma } from './idioma';

/** La luz que se ha pedido. Sin `superficies` ni `fallo` todavía se está preparando. */
export interface LuzPedida {
  /** Lo que había puesto al pedirla. */
  readonly de: readonly object[];
  readonly superficies?: ReadonlyMap<number, InfoSuperficie>;
  readonly fallo?: string;
}

export type EstadoLuz =
  | { readonly fase: 'quitada' | 'preparando' }
  /** De dónde sale lo que se ve, por la clave de cada lado. */
  | { readonly fase: 'puesta'; readonly superficies: ReadonlyMap<number, InfoSuperficie> }
  | { readonly fase: 'error'; readonly mensaje: string };

/**
 * Cómo está la luz con lo que hay puesto ahora.
 *
 * ⚠️ **Vale sólo para lo que había al pedirla.** Abrir un caso, cambiar de visita o poner otra al lado la
 * quita sin que nadie tenga que acordarse: un caso se abre siempre con sus gaussianas.
 */
export function estadoDe(luz: LuzPedida | null, puestos: readonly object[]): EstadoLuz {
  if (luz?.de !== puestos) return { fase: 'quitada' };
  if (luz.superficies) return { fase: 'puesta', superficies: luz.superficies };
  return luz.fallo === undefined ? { fase: 'preparando' } : { fase: 'error', mensaje: luz.fallo };
}

const es = {
  boton: 'Con luz y brillo',
  preparando: 'Preparando…',
  deColor: 'La forma y el color son los del caso.',
  deMarfil: 'La forma es la del caso. El color no: sin apariencia que lo dé, va en un marfil neutro.',
  deUna: 'La forma es la de cada visita. El color, sólo en la que trae apariencia: la otra va en un marfil neutro.',
  noEsFoto: 'La luz y el brillo los pone el visor: no es una foto.',
  error: 'No se puede enseñar con luz:',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    boton: 'With light and gloss',
    preparando: 'Preparing…',
    deColor: 'The shape and color are the case’s own.',
    deMarfil: 'The shape is the case’s own. The color is not: with no appearance to give it, it is a neutral ivory.',
    deUna: 'The shape is each visit’s own. So is the color where there is an appearance: the other one is a neutral ivory.',
    noEsFoto: 'The light and gloss are added by the viewer: this is not a photograph.',
    error: 'It cannot be shown with light:',
  },
};

interface Props {
  /** Lo que se ve, uno por lado. Si alguno no trae la malla de su escaneo, no hay botón. */
  readonly casos: readonly (Caso | null)[];
  readonly estado: EstadoLuz;
  readonly alPulsar: () => void;
}

export function ConLuz({ casos, estado, alPulsar }: Props) {
  const t = useTextos(TEXTOS);
  if (!casos.every((c) => c?.malla)) return null;
  const { fase } = estado;
  const conColor = fase === 'puesta' ? [...estado.superficies.values()].filter((s) => s.color !== null).length : 0;
  return (
    <div className="luz">
      <button type="button" aria-pressed={fase === 'puesta'} aria-busy={fase === 'preparando'} onClick={alPulsar}>
        {fase === 'preparando' ? t.preparando : t.boton}
      </button>
      {/* Está siempre, aunque vacía: un lector de pantalla sólo anuncia lo que cambia dentro. */}
      <p role="status">
        {fase === 'puesta' && <>
          {conColor === estado.superficies.size ? t.deColor : conColor ? t.deUna : t.deMarfil} {t.noEsFoto}
        </>}
        {fase === 'error' && <span className="error">{t.error} <span lang="es">{estado.mensaje}</span></span>}
      </p>
    </div>
  );
}

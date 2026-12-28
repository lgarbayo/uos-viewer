import { useLayoutEffect, type RefObject } from 'react';

/**
 * Publica en una variable CSS el alto REAL de un elemento, para que los de al lado sepan dónde
 * acaba. Se mide y se vuelve a medir: depende del texto, de la fuente y del ancho de la ventana.
 */
export function useAltoPublicado(elemento: RefObject<HTMLElement | null>, variable: string): void {
  useLayoutEffect(() => {
    const el = elemento.current;
    if (!el) return;
    const raiz = document.documentElement;
    const mide = (): void => raiz.style.setProperty(variable, `${el.offsetHeight}px`);
    mide();
    const ro = new ResizeObserver(mide);
    ro.observe(el);
    return () => {
      ro.disconnect();
      raiz.style.setProperty(variable, '0px');
    };
  }, [elemento, variable]);
}

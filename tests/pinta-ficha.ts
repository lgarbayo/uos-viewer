/** La ficha clínica de una pieza tal como se lee, para los tests. */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { FichaClinica } from '../src/app/ui/FichaClinica';
import { ProveedorIdioma, type Idioma } from '../src/app/ui/idioma';
import type { Pieza } from '../src/uos/Clinico';
import type { Asset } from '../src/uos/Manifest';

export const pintaFicha = (fdi: number, pieza: Pieza | undefined,
  { segmentada = true, idioma = 'es', assets = [] }: { segmentada?: boolean; idioma?: Idioma; assets?: Asset[] } = {},
): string => renderToStaticMarkup(createElement(ProveedorIdioma, { value: idioma },
  createElement(FichaClinica, { fdi, pieza, segmentada, assets })));

/** El texto que se lee, sin etiquetas y con los espacios juntados. */
export const texto = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** Lo que la página pida a otro sitio al abrirse le dice quién la abre y desde dónde. */
it.each(['index.html', 'src/app/style.css'])('%s no carga nada de fuera', (f) => {
  const pide = /(?:src|href|url|@import)[\s=("']+(?:https?:)?\/\/[^\s"')]+/g;
  expect('<link href="https://un.sitio/letra.css">').toMatch(pide);
  expect(readFileSync(f, 'utf8').match(pide)).toBeNull();
});

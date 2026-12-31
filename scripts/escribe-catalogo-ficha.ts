/** `npm run catalogo -- /ruta/al/repositorio/del/formato`: vuelve a escribir `catalogo-ficha.json`. */

import { writeFileSync } from 'node:fs';

import { CATALOGO, catalogo } from './catalogo-ficha';

const repo = process.argv[2];
if (!repo) throw new Error('falta la ruta del repositorio del formato (agentic-smart-health)');
writeFileSync(CATALOGO, catalogo(repo));
console.log(CATALOGO);

/**
 * Los nombres de la ficha del caso, sacados de las tablas del formato.
 *
 * Las tablas son la norma y viven en el repositorio del formato, en `packages/uos/src/uos/ficha/`.
 * `npm run catalogo` las lee y escribe `src/uos/catalogo-ficha.json`. ⚠️ **Ese JSON no se edita a
 * mano**: un nombre que esté mal se arregla en su tabla y se vuelve a generar.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Fila = Readonly<Record<string, string>>;

export const TABLAS = 'packages/uos/src/uos/ficha';
export const CATALOGO = 'src/uos/catalogo-ficha.json';

/** Una línea de CSV como la escribe Python: comas, y comillas dobles donde hacen falta. */
const celdas = (linea: string): string[] =>
  [...`,${linea}`.matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g)]
    .map(([, conComillas, sin]) => conComillas?.replaceAll('""', '"') ?? sin!);

function filas(csv: string): Fila[] {
  const [cabecera, ...resto] = csv.trimEnd().split(/\r?\n/).map(celdas);
  return resto.map((f) => Object.fromEntries(cabecera!.map((c, i) => [c, f[i] ?? ''])));
}

const trozos = (celda: string, sep: string | RegExp): string[] =>
  celda.split(sep).map((t) => t.trim()).filter(Boolean);

/** `a: uno | b: dos` → `{a: 'uno', b: 'dos'}`. El `*` de las escalas no es ninguna: es que vale otra. */
const pares = (celda: string): [string, string][] => trozos(celda, '|').filter((t) => t !== '*')
  .map((t) => [t.slice(0, t.indexOf(':')).trim(), t.slice(t.indexOf(':') + 1).trim()]);

const conMayuscula = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1);

/**
 * El inglés de la tabla es la frase que imprime el spec, y habla también a quien rellena la ficha. Para quien
 * la lee, detrás del nombre sólo queda qué quiere decir el signo de un número. Lo que quiere decir `absent` va
 * aparte, como en español. Los campos que guarda el manifiesto traen ahí su ruta, y su nombre es el del campo.
 */
function enIngles(f: Fila): { en: string; nadaEn?: string } {
  if (f['type'] === 'manifest') return { en: conMayuscula(f['name']!.replaceAll('_', ' ').replace('cbct', 'CBCT')) };
  const [nombre, ...aclara] = f['en']!.replaceAll('`', '')
    .replace(/, one entry each|, never the full date|, the number only|: the tab is the value.*/, '').split('; ');
  const ausente = aclara.find((x) => x.startsWith('absent is '));
  return { en: [nombre, ...aclara.filter((x) => /^(positive|negative) /.test(x))].join('; '),
    ...(ausente ? { nadaEn: conMayuscula(ausente.slice('absent is '.length)) } : {}) };
}

function campo(f: Fila): object {
  const opciones = pares(f['options']!);
  const escalas = pares(f['scales']!).map(([e, valores]) => [e, trozos(valores, ' ')]);
  return {
    grupo: f['group'], tipo: f['type'], niveles: trozos(f['levels']!, ' '),
    es: f['es']!.replace(/, solo el número$|: la muestra y su guía$/, ''), ...enIngles(f),
    ...(f['unit'] ? { unidad: f['unit'] } : {}),
    ...(f['min'] ? { min: Number(f['min']), max: Number(f['max']) } : {}),
    ...(f['repeat'] ? { repite: true } : {}),
    ...(f['identifies'] ? { identifica: true } : {}),
    ...(f['none'] ? { nada: f['none'] } : {}),
    ...(opciones.length ? { opciones: Object.fromEntries(opciones) } : {}),
    ...(escalas.length ? { escalas: Object.fromEntries(escalas) } : {}),
    ...(trozos(f['scales']!, '|').includes('*') ? { otraEscala: true } : {}),
  };
}

/** El catálogo entero, tal como se guarda. `repo` es la raíz del repositorio del formato. */
export function catalogo(repo: string): string {
  const lee = (tabla: string): string => readFileSync(join(repo, TABLAS, tabla), 'utf8');
  const [campos, reglas, fuentes] = [lee('campos.csv'), lee('reglas.csv'), lee('fuentes.csv')];
  const partes: Record<string, [string, unknown][]> = {
    // De qué tablas salió: con su huella se sabe si están al día sin tener que generarlo.
    tablas: Object.entries({ 'campos.csv': campos, 'reglas.csv': reglas, 'fuentes.csv': fuentes })
      .map(([n, t]) => [n, createHash('sha256').update(t).digest('hex')]),
    campos: filas(campos).map((f) => [f['name']!, campo(f)]),
    // Las reglas que no son de un campo viajan con su frase en inglés. Aquí, cómo se dice en español. También
    // la de un recordatorio: no viaja solo, pero sí en el aviso de que no se pudo saber si tocaba.
    notas: filas(reglas).filter((r) => r['en']).map((r) => [r['en']!, r['es']]),
    fuentes: filas(fuentes).map((f) => [f['url']!, f['name'] + (f['law'] ? ` (${f['law']})` : '')]),
  };
  // Una línea por campo: así se ve en un diff qué ha cambiado.
  return `{\n${Object.entries(partes).map(([parte, xs]) => ` ${JSON.stringify(parte)}: {\n${
    xs.map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n }`).join(',\n')}\n}\n`;
}

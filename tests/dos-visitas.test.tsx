import { Matrix4 } from 'three';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { Caso } from '../src/app/Caso';
import type { Colocacion } from '../src/app/Marcos';
import { CabeceraVisita } from '../src/app/ui/CabeceraVisita';
import { Ficha } from '../src/app/ui/Ficha';
import { ProveedorIdioma, type Idioma } from '../src/app/ui/idioma';
import { Odontograma } from '../src/app/ui/Odontograma';
import { Relacion } from '../src/app/ui/Relacion';

/**
 * Lo que se LEE con dos visitas en pantalla. Dos arcadas parecidas que giran a la vez se dan por
 * alineadas y del mismo paciente: estos tests guardan que la interfaz diga cuándo no consta.
 */

function pinta<P extends object>(que: ComponentType<P>, props: P, idioma: Idioma = 'es'): string {
  return renderToStaticMarkup(createElement(ProveedorIdioma, { value: idioma },
    createElement(que, props)));
}
const texto = (html: string): string => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

const contenedor = (pseudonym: string): Caso => ({ uos: {}, manifiesto: { subject: { pseudonym } },
  marcos: { escena: 'frame.a', origen: 'frame.a' } } as unknown as Caso);
const uno = contenedor('paciente-1');
/** Otra visita del mismo contenedor. */
const otra: Caso = { ...uno, marcos: { escena: 'frame.b', origen: 'frame.b' } };

const unidas: Colocacion = { matriz: new Matrix4(), provisional: false, sinVerificar: true,
  pasos: [{ invertido: false, registro: { id: 'reg.ios_v2_to_ios', source_frame: 'b', target_frame: 'a',
    method: 'icp_surface', rms_error_mm: 0.4, transform_4x4_row_major: [] } }] };

describe('la relación entre las dos visitas', () => {
  const relacion = (b: Caso, union: Colocacion | null, conVista = true, idioma: Idioma = 'es') =>
    pinta(Relacion, { a: uno, b, union, conVista }, idioma);

  it('sin registración, avisa de que NO están alineadas y de qué no se puede concluir', () => {
    const t = texto(relacion(otra, null));
    expect(t).toContain('Las visitas no están alineadas: ninguna registración declarada une sus marcos');
    expect(t).toContain('el mismo punto de la pantalla no es el mismo punto de la boca');
    expect(texto(relacion(otra, null, true, 'en'))).toContain('The visits are not aligned');
    expect(texto(relacion(otra, null, false))).toContain('No guardan ninguna vista en común');
    expect(texto(relacion(uno, null))).toContain('no están alineadas: declaran el mismo marco');
  });

  it('con ella, dice cuál, su residuo y que nadie la ha verificado', () => {
    const html = relacion(otra, unidas);
    expect(texto(html)).toContain('Alineadas con reg.ios_v2_to_ios · rms 0,40 mm · sin verificar por una persona');
    expect(html).not.toContain('no están alineadas');
    expect(texto(relacion(otra, { ...unidas, provisional: true }))).toContain('· provisional.');
    expect(texto(relacion(otra, { ...unidas, sinVerificar: false }))).toContain('· verificada.');
  });

  it('dos contenedores con distinto seudónimo no se dan por el mismo paciente', () => {
    const html = relacion(contenedor('paciente-2'), null);
    expect(html).toMatch(/class="error">\s*<b>No consta que sean del mismo paciente/);
    expect(texto(html)).toContain('paciente-1');
    expect(texto(html)).toContain('paciente-2');
    expect(texto(html)).toContain('son dos contenedores');
  });

  it('y con el mismo tampoco se asegura: es lo que declaran', () => {
    const t = texto(relacion(contenedor('paciente-1'), null));
    expect(t).toContain('declaran el mismo seudónimo');
    expect(t).toContain('asegúrate de que son del mismo paciente');
    // Dentro de un solo contenedor no hay nada que comparar.
    expect(texto(relacion(otra, null))).not.toContain('seudónimo');
  });

  it('nunca ofrece qué ha cambiado', () => {
    for (const union of [null, unidas]) {
      expect(texto(relacion(otra, union))).toContain('El visor no calcula qué ha cambiado entre ellas');
    }
  });
});

const caso = (segmentadas: number[], extra: Partial<Caso> = {}): Caso => ({ hayEtiquetas: true,
  piezas: new Map(), inferencias: [], segmentadas, segmentador: 'x', etiquetas: null, segmentaciones: [],
  frontera: null, margen: null, ...extra } as unknown as Caso);

describe('la misma pieza en las dos visitas', () => {
  it('la visita que no la trae lo dice, y no se atribuye la segmentación', () => {
    const ficha = (c: Caso) => texto(pinta(Ficha, { caso: c, alCerrar: () => {},
      seleccion: { tipo: 'pieza', fdi: 26 } }));
    expect(ficha(caso([16, 26]))).toContain('segmentada por x');
    expect(ficha(caso([16]))).toContain('la segmentación no trae esta pieza');
    expect(ficha(caso([16]))).not.toContain('segmentada por');
  });

  it('la carta es una, con cada casilla partida en el orden de los lienzos', () => {
    const carta = (casos: (Caso | null)[]) => pinta(Odontograma,
      { casos, seleccionada: null, alPulsar: () => {} });
    const casilla = (html: string, fdi: number): string =>
      new RegExp(`<button[^>]*data-fdi="${fdi}".*?</button>`, 's').exec(html)![0];
    const mitades = (html: string) => [...html.matchAll(/class="mitad"( data-hay="(\w+)")?/g)].map((m) => m[2]);

    const html = carta([caso([16, 26]), caso([16])]);
    expect(html.match(/data-fdi=/g)).toHaveLength(32);
    expect(mitades(casilla(html, 26))).toEqual(['si', 'no']);
    expect(mitades(casilla(html, 16))).toEqual(['si', 'si']);
    // Basta con que la traiga una para poder elegirla; si no la trae ninguna, no.
    expect(casilla(html, 26)).not.toContain('disabled');
    expect(casilla(html, 11)).toContain('disabled');
    expect(texto(html)).toContain('2 y 1 pieza(s) segmentada(s)');
    // De la que aún no ha cargado no se dice que le falte nada.
    expect(mitades(casilla(carta([caso([16]), null]), 16))).toEqual(['si', undefined]);
  });
});

describe('la cabecera de cada visita', () => {
  const visita = { id: 'v2', date: '2026-12-10', label: 'revisión' };
  const cabecera = (manifiesto: object, idioma: Idioma = 'es', conCaso = false) => texto(pinta(
    CabeceraVisita, { abierto: { fichero: new File([], 'apellido-del-paciente.uos'), visita,
      uos: { manifiesto: { case_id: 'caso-1', phi_state: 'pseudonymized', ...manifiesto } } } as never,
    elegibles: [visita], conCaso, alCambiar: () => {} }, idioma));

  it('lleva la fecha, y avisa si el emisor la desplazó', () => {
    expect(cabecera({})).toBe('10 dic 2026 · revisión');
    expect(cabecera({}, 'en')).toContain('2026');
    expect(cabecera({ deidentification: { date_shift_days: 12 } })).toContain('fecha desplazada');
  });

  it('con dos ficheros dice de qué caso es cada uno, y nunca cómo se llama el fichero', () => {
    expect(cabecera({}, 'es', true)).toContain('caso-1');
    expect(cabecera({}, 'es', true)).not.toContain('apellido');
  });
});

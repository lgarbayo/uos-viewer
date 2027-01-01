import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { Caso } from '../src/app/Caso';
import type { InfoSuperficie } from '../src/app/Superficie';
import { ConLuz, estadoDe, type EstadoLuz } from '../src/app/ui/ConLuz';
import { ProveedorIdioma, type Idioma } from '../src/app/ui/idioma';
import { Procedencia } from '../src/app/ui/Procedencia';

/**
 * Lo que se LEE con la luz puesta. Con brillo, el modelo se parece a una foto: estos tests guardan que
 * la pantalla diga siempre que no lo es, y qué parte es del caso.
 */

function pinta<P extends object>(que: ComponentType<P>, props: P, idioma: Idioma = 'es'): string {
  return renderToStaticMarkup(createElement(ProveedorIdioma, { value: idioma }, createElement(que, props)));
}
const texto = (html: string): string => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

const info = (extra: Partial<InfoSuperficie> = {}): InfoSuperficie => ({ id: 'asset.scene', vertices: 1000,
  color: 'asset.appearance', heredados: 0, sinColor: 0, numerada: true, etiquetas: 'asset.seg_scene', motivo: null,
  ...extra });
const caso = (extra: Partial<Caso> = {}): Caso => ({ malla: 'asset.scene', segmentaciones: [], sinAislar: [],
  escaner: null, escanerFallido: null, hueso: null, raices: null, encia: true, hayEtiquetas: true,
  segmentador: 'un-modelo', etiquetas: 'asset.seg_appearance',
  apariencia: { id: 'asset.appearance', rol: '', medida: false, nota: 'nota del emisor' }, ...extra } as Caso);

describe('la luz que se ha pedido', () => {
  const puestos = [{ clave: 0 }], superficies = new Map([[0, info()]]);

  it('se prepara, y luego se ve o dice por qué no', () => {
    expect(estadoDe(null, puestos)).toEqual({ fase: 'quitada' });
    expect(estadoDe({ de: puestos }, puestos)).toEqual({ fase: 'preparando' });
    expect(estadoDe({ de: puestos, superficies }, puestos)).toEqual({ fase: 'puesta', superficies });
    expect(estadoDe({ de: puestos, fallo: 'el motivo' }, puestos)).toEqual({ fase: 'error', mensaje: 'el motivo' });
  });

  it('no vale para lo que se abra después, aunque sea el mismo caso: se ve con gaussianas', () => {
    expect(estadoDe({ de: puestos, superficies }, [...puestos])).toEqual({ fase: 'quitada' });
  });
});

describe('el botón y su línea', () => {
  const boton = (estado: EstadoLuz, idioma: Idioma = 'es', casos: (Caso | null)[] = [caso()]) =>
    pinta(ConLuz, { casos, estado, alPulsar: () => {} }, idioma);
  const puesta = (...infos: InfoSuperficie[]): EstadoLuz => ({ fase: 'puesta', superficies: new Map(infos.entries()) });

  it('sólo sale si todo lo que se ve trae la malla de su escaneo', () => {
    expect(boton({ fase: 'quitada' })).toContain('<button');
    const sin = caso({ malla: null });
    // Sin nada abierto, con un caso que no la trae, con uno de los dos, y con el segundo aún cargando.
    for (const casos of [[null], [sin], [caso(), sin], [caso(), null]]) {
      expect(boton({ fase: 'quitada' }, 'es', casos)).toBe('');
    }
  });

  it('quitada no dice nada, y el botón sale sin pulsar', () => {
    const html = boton({ fase: 'quitada' });
    expect(html).toContain('aria-pressed="false"');
    expect(texto(html)).toBe('Con luz y brillo');
    expect(texto(boton({ fase: 'quitada' }, 'en'))).toBe('With light and gloss');
  });

  it('puesta, dice qué es del caso, qué pone el visor y que no es una foto', () => {
    const html = boton(puesta(info()));
    expect(html).toContain('aria-pressed="true"');
    expect(texto(html)).toContain('La forma y el color son los del caso. '
      + 'La luz y el brillo los pone el visor: no es una foto.');
    expect(texto(boton(puesta(info()), 'en'))).toContain('The shape and color are the case’s own. '
      + 'The light and gloss are added by the viewer: this is not a photograph.');
  });

  it('sin apariencia no dice que el color sea el del caso', () => {
    const marfil = info({ color: null });
    expect(texto(boton(puesta(marfil)))).toContain('La forma es la del caso. El color no: sin apariencia que lo dé, '
      + 'va en un marfil neutro. La luz y el brillo los pone el visor: no es una foto.');
    expect(texto(boton(puesta(marfil), 'en'))).toContain('The color is not: with no appearance to give it');
    // Con dos visitas, tampoco lo dice de las dos si sólo lo trae una.
    const una = texto(boton(puesta(info(), marfil), 'es', [caso(), caso()]));
    expect(una).toContain('El color, sólo en la que trae apariencia');
    expect(una).toContain('no es una foto');
  });

  it('mientras se prepara y si falla, lo dice', () => {
    expect(boton({ fase: 'preparando' })).toContain('aria-busy="true"');
    expect(texto(boton({ fase: 'preparando' }))).toBe('Preparando…');
    expect(texto(boton({ fase: 'error', mensaje: 'el motivo' }, 'en'))).toContain('It cannot be shown with light: el motivo');
  });
});

describe('«Qué se ve» con la luz puesta', () => {
  const nada = (): void => {};
  const panel = (superficie: InfoSuperficie | null, c = caso(), idioma: Idioma = 'es') => texto(pinta(Procedencia,
    { caso: c, superficie, huesoVisible: true, alCambiarHueso: nada, enciaVisible: false, alCambiarEncia: nada,
      raicesVisibles: true, alCambiarRaices: nada }, idioma));
  const raices = { id: 'asset.field', de: 'asset.seg_field', modelo: null, n: 10, piezas: [11] };

  it('dice de qué malla es la superficie, y del color lo mismo que con las gaussianas', () => {
    const con = panel(info()), sin = panel(null);
    expect(con).toContain('superficie de asset.scene. La luz y el brillo los pone el visor');
    expect(sin).not.toContain('La luz y el brillo');
    for (const t of [con, sin]) {
      expect(t).toContain('asset.appearance');
      expect(t).toContain('nota del emisor');
    }
    expect(panel(info(), caso(), 'en')).toContain('surface from asset.scene. The viewer adds the light and gloss');
  });

  it('cuenta los vértices cuyo color no es suyo', () => {
    expect(panel(info())).not.toContain('vértices');
    expect(panel(info({ heredados: 514 }))).toContain('514 de 1000 vértices no tienen encima ninguna gaussiana de su pieza');
    expect(panel(info({ sinColor: 30 }))).toContain('30 de 1000 vértices no tienen de quién tomar el color: '
      + 'van en un marfil neutro');
  });

  it('sin gaussianas de las coronas, ofrece el botón; y puesta, el color es de visualización', () => {
    const c = caso({ apariencia: null, hueso: { id: 'asset.field', medida: true, dibujadas: 1, total: 1,
      cortes: null, colocacion: { pasos: [] } } as unknown as Caso['hueso'] });
    expect(panel(null, c)).toContain('Sólo se ve el CBCT');
    expect(panel(null, c)).toContain('se ve con el botón «Con luz y brillo»');
    expect(panel(null, { ...c, malla: null })).not.toContain('«Con luz y brillo»');
    expect(panel(info({ color: null }), c)).toContain('color de visualización, marfil neutro');
    expect(panel(info({ color: null }), c)).not.toContain('Sólo se ve el CBCT');
    // Y si no trae nada más que la malla, tampoco se queda la pantalla vacía sin decir por qué.
    expect(panel(null, { ...c, hueso: null })).toContain('se ve con el botón «Con luz y brillo»');
    expect(panel(null, { ...c, hueso: null, malla: null })).toBe('');
  });

  it('sin apariencia ni compuesto, dice que las coronas salen de los vértices de la malla', () => {
    const escaner = { id: 'asset.scene', n: 900, infladas: 0, relieve: { de: 'asset.scene' }, numeracion: {
      delCompuesto: null, motivo: null, usada: { via: 'malla', malla: 'asset.scene' } } } as unknown as Caso['escaner'];
    const c = caso({ apariencia: null, escaner });
    expect(panel(null, c)).toContain('900 gaussianas, una en cada vértice de asset.scene');
    expect(panel(null, c, 'en')).toContain('900 Gaussians, one at each vertex of asset.scene');
    expect(panel(null, c)).not.toContain('unida por los vértices');
    // Las del compuesto las numera otra cosa, y hay que decir cómo se unen.
    const compuesto = panel(null, { ...c, escaner: { ...escaner!, id: 'asset.composite' } });
    expect(compuesto).toContain('900 gaussianas de asset.composite');
    expect(compuesto).toContain('unida por los vértices de asset.scene');
  });

  it('si la apariencia no le da color a la superficie, no dice que salga de ella', () => {
    const t = panel(info({ color: null }));
    expect(t).toContain('color de visualización, marfil neutro');
    expect(t).not.toContain('color de la apariencia 3DGS');
  });

  it('dice que al elegir un diente se ve su raíz, y que su número lo puso un modelo, que puede fallar', () => {
    const c = caso({ raices: { ...raices, modelo: 'otro-modelo' } });
    expect(panel(null, c)).toMatch(/Las numera otro-modelo \( ?asset\.seg_field ·.*\), que a veces se equivoca de diente/);
    expect(panel(null, c)).toContain('Al elegir un diente se ve su raíz, aunque esta casilla esté quitada');
    expect(panel(null, c, 'en')).toMatch(/otro-modelo \( ?asset\.seg_field ·.*\) numbers them, and sometimes gets the tooth wrong/);
    expect(panel(null, c, 'en')).toContain('Picking a tooth shows its root, even with this box off');
    expect(panel(null)).not.toContain('Al elegir un diente');
  });

  it('dice que las raíces siguen siendo gaussianas, sólo si las hay', () => {
    expect(panel(info(), caso({ raices }))).toContain('Las raíces y el hueso siguen siendo gaussianas del CBCT');
    expect(panel(info())).not.toContain('siguen siendo gaussianas');
    expect(panel(null, caso({ raices }))).not.toContain('siguen siendo gaussianas');
  });

  it('a la encía la separa quien numera lo que se ve', () => {
    expect(panel(null)).toContain('asset.seg_appearance');
    expect(panel(info())).toContain('asset.seg_scene');
    const sin = panel(info({ numerada: false, etiquetas: null, motivo: 'no casan' }));
    expect(sin).toContain('la superficie no trae numeración');
    expect(sin).toContain('no casan');
    expect(sin).not.toContain('asset.seg_scene');
  });
});

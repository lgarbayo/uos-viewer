import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { abreCaso, type Caso } from '../src/app/Caso';
import { calculaAqui, regenera } from '../src/app/Regenera';
import { Ficha } from '../src/app/ui/Ficha';
import { ProveedorIdioma, type Idioma } from '../src/app/ui/idioma';
import { Odontograma } from '../src/app/ui/Odontograma';
import type { Visor } from '../src/app/Visor';
import { aCss } from '../src/uos/Clinico';
import { BlobReader } from '../src/uos/Reader';
import { UosLoader } from '../src/uos/UosLoader';
import { casoSintetico, TONO_SINTETICO, type OpcionesCaso } from './sintetico/caso';

/**
 * El color de cada diente, desde el contenedor hasta lo que se lee. Antes viajaba con el informe y ahora en
 * `derived/`, porque qué píxeles son de qué diente lo dice un modelo. Tiene que verse igual y no mezclarse.
 */

/** Lo que `abreCaso` pide del visor, sin dibujar nada. */
const visor = { vacia: async () => 1, caja: null, encuadra() {}, escena: { aplicaVista() {} }, centroEntero: () => null,
  splats: { capas: [], hayFdi: true }, apariencia: { sinAislar: [] },
  carga: async () => ({ marcos: { escena: 'frame.ios_master' }, avisos: [] }) } as unknown as Visor;
const abre = async (o: OpcionesCaso): Promise<UosLoader> => UosLoader.abrir(new BlobReader(new Blob(
  [await casoSintetico({ porCorona: 8, paso: 6, ...o }) as BlobPart])));
const caso = async (o: OpcionesCaso, visita: object | null = null): Promise<Caso> =>
  abreCaso({ fichero: null, uos: await abre(o), visita } as never, visor);

const pinta = <P extends object>(que: ComponentType<P>, props: P, idioma: Idioma = 'es'): string =>
  renderToStaticMarkup(createElement(ProveedorIdioma, { value: idioma }, createElement(que, props)));
const texto = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
/** El color de la barra de cada diente de arriba en la carta. Sin él, `undefined`. */
const barras = (c: Caso) => new Map([...pinta(Odontograma, { casos: [c], seleccionada: null, alPulsar() {} })
  .matchAll(/data-fdi="([12]\d)".*?class="tono"(?: style="background:([^"]+)")?/gs)].map((m) => [Number(m[1]), m[2]]));
/** La tarjeta de un diente: lo que dice el informe, y cada cosa que sale de un modelo. */
const tarjeta = (c: Caso, fdi: number, idioma?: Idioma) =>
  pinta(Ficha, { caso: c, seleccion: { tipo: 'pieza', fdi }, alCerrar() {} }, idioma).split('<div class="inferida">');

describe('el color de cada diente', () => {
  it('sale en la carta, viaje en `derived/` o con el informe, como antes', async () => {
    const [ahora, antes] = [barras(await caso({ color: 'derived' })), barras(await caso({ color: 'clinical' }))];
    expect(ahora).toEqual(antes);
    expect([...ahora].filter(([, tono]) => tono).map(([fdi]) => fdi))
      .toEqual([16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26]);
    expect(ahora.get(11)).toBe(aCss(TONO_SINTETICO as [number, number, number]));
    expect([...barras(await caso({})).values()].filter(Boolean)).toEqual([]);
  });

  it('en la tarjeta va aparte del informe, y no dice que lo propusiera un modelo', async () => {
    const [informe, color, ...resto] = tarjeta(await caso({ color: 'derived' }), 11);
    expect(resto).toEqual([]);
    expect(informe).not.toContain('class="tonos"');
    expect(texto(color!)).toMatch(new RegExp('^Capa 3 lo midió un programa, con los números de diente que puso un modelo '
      + '.*cervical L\\* 86\\.0 .* medio L\\* 90\\.0 a\\* 0\\.5 b\\* 13\\.0 .*color inventado: no es el de nadie '
      + 'de dónde sale .* Qué es calculado por un programa con lo que dijo un modelo · Capa 3 .* '
      + 'modelo etiquetas-sinteticas · sale de asset\\.seg_scene'));
    expect(texto(tarjeta(await caso({ color: 'derived' }), 11, 'en')[1]!))
      .toMatch(/^Layer 3 measured by a program, using the tooth numbers a model gave/);
  });

  it('lo que sí propuso un modelo de ese mismo diente lo sigue diciendo', async () => {
    const [, conductos, color] = tarjeta(await caso({ color: 'derived' }), 16);
    expect(texto(conductos!)).toMatch(/^Capa 3 lo propuso un modelo: no está transcrito del informe conductos 4/);
    expect(conductos).not.toContain('class="tonos"');
    expect(texto(color!)).toMatch(/^Capa 3 lo midió un programa/);
    expect(color).toContain('class="tonos"');
  });

  it('el que venía con el informe se queda donde estaba', async () => {
    const [informe, ...resto] = tarjeta(await caso({ color: 'clinical' }), 11);
    expect(informe).toContain('class="tonos"');
    expect(resto).toEqual([]);
  });

  it('un diente sin color, y uno que no está medido, se quedan en gris', async () => {
    const c = await caso({ color: 'derived', cambia: (d) => ({ ...d, assets: d.assets.map((a) =>
      (a.id !== 'asset.clinical_inferred_020' ? a : { ...a, datos: String(a.datos).replace('"measured":true', '"measured":false') })) }) });
    const tonos = barras(c);
    expect([17, 16, 15].map((fdi) => tonos.get(fdi) !== undefined)).toEqual([false, true, true]);
    // El primero de la lista es el que se ha cambiado.
    expect([...tonos].filter(([, tono]) => tono)).toHaveLength(11);
  });

  it('con dos visitas, cada una da el suyo', async () => {
    const dos = await caso({ color: 'derived', segunda: { unida: true, arcada: { sin: [26] } } }, { id: 'v2' });
    expect(barras(dos).get(25)).toBeDefined();
    expect(barras(dos).get(26)).toBeUndefined();
    expect(tarjeta(dos, 25)[1]).toContain('asset.seg_scene_v2');
  });

  it('al exportar la arcada, los mismos vértices llevan color', async () => {
    const exporta = async (color?: 'derived' | 'clinical') => {
      const r = await regenera(await abre({ malla: 6, porCorona: 90, enGlb: true, ...(color && { color }) }), () => {}, calculaAqui);
      return { rgb: r.rgb, medidos: JSON.parse(r.meta).con_color_medido as number };
    };
    const [ahora, antes, sin] = [await exporta('derived'), await exporta('clinical'), await exporta()];
    expect(ahora).toEqual(antes);
    // Sin color declarado, sólo lo lleva la encía.
    expect(ahora.medidos).toBeGreaterThan(sin.medidos);
  });
});

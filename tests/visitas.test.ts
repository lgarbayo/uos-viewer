import { describe, expect, it } from 'vitest';

import type { Manifiesto } from '../src/uos/Manifest';
import { BlobReader } from '../src/uos/Reader';
import { UosLoader } from '../src/uos/UosLoader';
import {
  fechasDesplazadas, mismoSujeto, visitasConModelo, visitasDe,
} from '../src/uos/Visitas';
import { casoSintetico, type OpcionesCaso } from './sintetico/caso';

/**
 * Lo que un contenedor dice de sus visitas y de quién es. Lo que guardan estos tests: que lo de una
 * visita no se mezcle con lo de otra, y que nadie dé por el mismo paciente a dos que no lo declaran.
 */

const abre = async (o: OpcionesCaso = {}): Promise<UosLoader> => UosLoader.abrir(new BlobReader(
  new Blob([await casoSintetico({ porCorona: 8, paso: 4, ...o }) as BlobPart])));

describe('un contenedor con dos visitas', () => {
  it('da los assets de una sola, y el contenedor entero sigue dándolos todos', async () => {
    const uos = await abre({ segunda: { unida: true } });
    const v1 = uos.deVisita('v1'), v2 = uos.deVisita('v2');
    expect(v2.de('mesh_gs_scene').map((a) => a.id)).toEqual(['asset.appearance_v2']);
    expect(v1.de('mesh_gs_scene').map((a) => a.id)).not.toContain('asset.appearance_v2');
    expect(v1.porPrioridad.length + v2.porPrioridad.length).toBe(uos.porPrioridad.length);
    // Lo leído por una visita no se vuelve a leer desde otra.
    const piel = v2.de('mesh_gs_scene')[0]!;
    expect(await v2.bytes(piel)).toBe(await uos.bytes(piel));
  });

  it('avisa del asset cuya visita no está declarada: no saldría con ninguna', async () => {
    const pierde = (d: Parameters<NonNullable<OpcionesCaso['cambia']>>[0]) => ({ ...d,
      assets: d.assets.map((a) => (a.id === 'asset.clinical' ? { ...a, visit: 'v9' } : a)) });
    const uos = await abre({ segunda: { unida: true }, cambia: pierde });
    expect(uos.reparos).toEqual([{ grave: true, texto: expect.stringContaining('`asset.clinical`') }]);
    // Con una sola visita se sigue enseñando, como hasta ahora: ahí no hay con qué confundirlo.
    expect((await abre({ cambia: pierde })).reparos).toEqual([]);
  });

  it('las ordena por fecha, y ofrece las que traen algo que dibujar', async () => {
    const uos = await abre({ segunda: { unida: true }, cambia: (d) => ({ ...d,
      visitas: [...d.visitas].reverse().concat({ id: 'v0', date: '2025', label: 'sólo fotos' }) }) });
    expect(visitasDe(uos.manifiesto).map((v) => v.id)).toEqual(['v0', 'v1', 'v2']);
    expect(visitasConModelo(uos.manifiesto).map((v) => v.id)).toEqual(['v1', 'v2']);
  });
});

describe('si dos contenedores dicen ser del mismo paciente', () => {
  const de = (pseudonym?: string, fhir_patient?: string): Manifiesto =>
    ({ subject: { pseudonym, fhir_patient } }) as unknown as Manifiesto;

  it('hace falta el mismo seudónimo, y que ninguna otra cosa lo contradiga', () => {
    expect(mismoSujeto(de('a'), de('a'))).toBe(true);
    expect(mismoSujeto(de('a'), de('b'))).toBe(false);
    expect(mismoSujeto(de('a', 'Patient/1'), de('a', 'Patient/2'))).toBe(false);
    expect(mismoSujeto(de('a', 'Patient/1'), de('a'))).toBe(true);
  });

  it('dos que no lo declaran no coinciden en nada', () => {
    expect(mismoSujeto(de(), de())).toBe(false);
    expect(mismoSujeto(de(''), de(''))).toBe(false);
    expect(mismoSujeto({} as Manifiesto, {} as Manifiesto)).toBe(false);
  });

  it('reconoce unas fechas desplazadas al quitar la identidad', () => {
    const con = (deidentification: Manifiesto['deidentification']) =>
      fechasDesplazadas({ deidentification } as Manifiesto);
    expect(con({ date_shift_days: -40 })).toBe(true);
    expect(con({ options: ['RetainLongitudinalTemporalInformationModifiedDates'] })).toBe(true);
    expect(con({ options: ['BasicApplicationConfidentialityProfile'], date_shift_days: 0 })).toBe(false);
    expect(con(null)).toBe(false);
  });
});

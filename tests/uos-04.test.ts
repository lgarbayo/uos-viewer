/**
 * Un contenedor 0.4 se abre con sus capas y su ficha, y uno anterior se abre igual.
 *
 * El caso es sintético y se escribe cuatro veces cambiando SÓLO los nombres y la versión, que
 * es lo que cambió entre una generación y otra: lo que se lea de cada uno tiene que coincidir.
 */

import { describe, expect, it } from 'vitest';

import { clasificaCapa, type DescriptorGS } from '../src/app/Capas';
import { leeClinico } from '../src/uos/Clinico';
import { leeEtiquetas } from '../src/uos/Etiquetas';
import { leeInferencias } from '../src/uos/Inferencia';
import { leePly } from '../src/uos/Ply';
import { BlobReader } from '../src/uos/Reader';
import { UosLoader } from '../src/uos/UosLoader';
import { casoSintetico, type OpcionesCaso } from './sintetico/caso';

const abre = async (o: OpcionesCaso): Promise<UosLoader> =>
  UosLoader.abrir(new BlobReader(new Blob([await casoSintetico(o) as BlobPart])));

/** Lo que el visor haría con cada capa de gaussianas, sin WebGL. */
async function capasDe(uos: UosLoader) {
  const fuera: Record<string, unknown> = {};
  for (const a of uos.de('mesh_gs_scene')) {
    const d = (await uos.sidecar<DescriptorGS>(a))!;
    fuera[a.id] = clasificaCapa(d, uos.canonico);
  }
  return fuera;
}

async function clinicoDe(uos: UosLoader) {
  const doc = uos.porPrioridad.find((a) => a.id === 'asset.clinical')!;
  return leeClinico(JSON.parse(new TextDecoder().decode(await uos.bytes(doc))), uos.canonico);
}

const CAPAS = {
  'asset.field': { apariencia: false, hueso: true, compuesto: false, medida: true },
  'asset.field_fit': { apariencia: false, hueso: false, compuesto: false, medida: false },
  'asset.composite': { apariencia: false, hueso: false, compuesto: true, medida: true },
  'asset.appearance': { apariencia: true, hueso: false, compuesto: false, medida: false },
};

describe.each([
  ['0.4 con los nombres de la 0.4', { version: '0.4', nombres: 'uos' }, 0],
  ['0.3 con los nombres de la 0.3', { version: '0.3', nombres: 'histora' }, 8],
  ['0.2 con los de antes del formato', { version: '0.2', nombres: 'ash' }, 5],
] as const)('un contenedor %s', (_que, opciones, traducidos) => {
  it('se abre sin reparos, con sus cuatro capas y sus etiquetas', async () => {
    const uos = await abre(opciones);
    expect(uos.reparos).toEqual([]);
    expect(await capasDe(uos)).toEqual(CAPAS);
    const piel = uos.porPrioridad.find((a) => a.id === 'asset.appearance')!;
    const campo = leePly(await uos.bytes(piel));
    const etiquetas = await leeEtiquetas(uos, piel, campo.n);
    expect(new Set(etiquetas!.labels)).toContain(16);
  });

  it('trae la ficha clínica, y aparte lo que propuso un modelo', async () => {
    const uos = await abre(opciones);
    const clinico = await clinicoDe(uos);
    expect(clinico.teeth.map((t) => [t.fdi, t.n_roots])).toEqual([['11', 1], ['16', 2]]);
    // El 4 que propuso el modelo NO puede estar en la transcripción.
    expect(clinico.teeth.find((t) => t.fdi === '16')?.n_canals).toBeUndefined();

    const { inferencias, fallos } = await leeInferencias(uos);
    expect(fallos).toEqual([]);
    expect(inferencias.map((i) => [i.capa, i.modelo, i.fuentes, i.sinResolver])).toEqual([
      [3, 'lector-sintetico', ['asset.clinical'], false], [3, 'lector-sintetico', [], true]]);
    expect(inferencias[0]!.piezas.get('16')?.n_canals).toBe(4);
    expect(inferencias[1]!.medidas).toHaveLength(1);
  });

  it('dice qué nombres antiguos ha traducido', async () => {
    const uos = await abre(opciones);
    await capasDe(uos);
    await clinicoDe(uos);
    await leeInferencias(uos);
    expect(uos.traducciones).toHaveLength(traducidos);
    for (const [viejo, nuevo] of uos.traducciones) {
      expect(viejo).toMatch(/^(histora|ash)[-_]/);
      expect(nuevo).toMatch(/^uos[-_]/);
    }
  });
});

describe('un `histora-*` dentro de una 0.4 es de otro', () => {
  const abierto = () => abre({ version: '0.4', nombres: 'histora' });

  it('no se pinta ninguna capa suya ni se lee su ficha', async () => {
    const uos = await abierto();
    expect(Object.values(await capasDe(uos))).toEqual([null, null, null, null]);
    await expect(clinicoDe(uos)).rejects.toThrow('histora-clinical/2.0');
    expect((await leeInferencias(uos)).inferencias).toEqual([]);
    expect(uos.traducciones).toEqual([]);
  });

  it('y se avisa de cada extensión que se queda sin leer', async () => {
    const { reparos } = await abierto();
    expect(reparos.map((r) => [r.grave, /`([^`]+)`/.exec(r.texto)?.[1]])).toEqual([
      [false, 'histora_clinical'], [false, 'histora_clinical_inference'],
      [false, 'histora_gs_measured']]);
  });
});

describe('la versión y las extensiones, antes de interpretar nada', () => {
  it('una menor posterior se abre diciéndolo', async () => {
    const uos = await abre({ version: '0.7' });
    expect(uos.lectura).toBe('posterior');
    expect(uos.reparos).toEqual([{ grave: false, texto: expect.stringContaining('UOS 0.7') }]);
    expect(await capasDe(uos)).toEqual(CAPAS);
  });

  it('una mayor superior no se abre', async () => {
    await expect(abre({ version: '1.0' })).rejects.toThrow(/No se abre/);
  });

  it('una extensión que el contenedor EXIGE y no se conoce impide abrirlo', async () => {
    const ajena = { name: 'acme_otra', version: '1.0', description: 'otra cosa' };
    const con = (exigidas: string[]) => abre({ cambia: (d) => ({ ...d, exigidas,
      extensiones: [...d.extensiones!, ajena] }) });
    await expect(con(['acme_otra'])).rejects.toThrow('acme_otra');
    // Exigir una que sí se conoce no molesta, y sólo usarla se dice con lo que añade.
    const uos = await con(['uos_clinical']);
    expect(uos.reparos.map((r) => r.texto)).toEqual([expect.stringContaining('otra cosa')]);
  });
});

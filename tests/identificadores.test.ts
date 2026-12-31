/**
 * Los nombres del formato y las versiones, contra la regla del spec (§Reading a 0.3 container).
 *
 * ⚠️ La tabla se vuelve a escribir aquí a mano, copiada del spec y no importada: si alguien
 * cambia una fila en `Identificadores.ts`, este test tiene que enterarse.
 */

import { describe, expect, it } from 'vitest';

import { canonico, comoLeer, EXTENSIONES_CONOCIDAS } from '../src/uos/Identificadores';

const DE_LA_0_3 = [
  ['histora_clinical', 'uos_clinical'],
  ['histora_clinical_inference', 'uos_clinical_inference'],
  ['histora_gs_measured', 'uos_gs_measured'],
  ['histora_reversible', 'uos_reversible'],
  ['histora-clinical/2.0', 'uos-clinical/2.0'],
  ['histora-clinical-inference/1.0', 'uos-clinical-inference/1.0'],
  ['histora-reversible/1.0', 'uos-reversible/1.0'],
  ['histora-twin/1.0', 'uos-twin/1.0'],
  ['histora-twin-fitted/1.0', 'uos-twin-fitted/1.0'],
  ['histora-gs-appearance/1.0', 'uos-gs-appearance/1.0'],
] as const;

describe('los nombres de la 0.3', () => {
  it.each(DE_LA_0_3)('%s se lee como %s en un contenedor 0.3', (viejo, nuevo) => {
    expect(canonico(viejo, '0.3')).toBe(nuevo);
  });

  it.each(DE_LA_0_3)('%s NO es un alias si el contenedor declara otra versión', (viejo) => {
    // En una 0.4 ese nombre es el identificador de un tercero: leerlo como nuestro sería
    // pintar o interpretar algo que otro definió.
    for (const version of ['0.4', '0.2', '0.30', '1.0']) expect(canonico(viejo, version)).toBe(viejo);
  });

  it('el nombre del modelo no se traduce: es un dato del emisor', () => {
    expect(canonico('histora-seg-teeth', '0.3')).toBe('histora-seg-teeth');
  });
});

describe('los nombres de antes del formato', () => {
  it.each([
    ['ash-twin/1.0', 'uos-twin/1.0'],
    ['ash-gs-apariencia/1.0', 'uos-gs-appearance/1.0'],
    ['ash-clinical/2.0', 'uos-clinical/2.0'],
    ['ash_clinical', 'uos_clinical'],
    ['ash_gs_measured', 'uos_gs_measured'],
    ['ash_reversible', 'uos_reversible'],
  ])('%s se sigue leyendo como %s en cualquier versión', (viejo, nuevo) => {
    for (const version of ['0.2', '0.3', '0.4']) expect(canonico(viejo, version)).toBe(nuevo);
  });

  it('la capa clínica 1.0 no se hace pasar por la 2.0: tiene otra forma', () => {
    expect(canonico('ash-clinical/1.0', '0.2')).toBe('ash-clinical/1.0');
  });
});

it('un nombre que no conoce sale tal cual, también los de la propia lengua', () => {
  for (const x of ['uos-twin/1.0', 'acme-scan/3.1', 'constructor', '__proto__', '']) {
    expect(canonico(x, '0.3')).toBe(x);
  }
});

it('las seis extensiones registradas en la 0.4 son las que dice conocer', () => {
  expect([...EXTENSIONES_CONOCIDAS].sort()).toEqual(['uos_clinical', 'uos_clinical_inference',
    'uos_fidelity_provenance', 'uos_gs_measured', 'uos_record', 'uos_reversible']);
});

describe('la versión decide cómo se lee', () => {
  it.each([['0.4', 'propia'], ['0.3', 'anterior'], ['0.2', 'anterior'], ['0.4.1', 'propia'],
    ['0.5', 'posterior'], ['0.99', 'posterior']] as const)('%s → %s', (version, lectura) => {
    expect(comoLeer(version)).toBe(lectura);
  });

  it('una mayor superior no se abre, y una que no es una versión tampoco', () => {
    expect(() => comoLeer('1.0')).toThrow(/No se abre/);
    for (const x of ['', 'cero', '0.x', '-1.0']) expect(() => comoLeer(x)).toThrow(/uos_version/);
  });
});

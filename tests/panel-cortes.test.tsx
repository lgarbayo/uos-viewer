import { Matrix4 } from 'three';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { Caso, VolumenCaso } from '../src/app/Caso';
import { ProveedorIdioma, type Idioma } from '../src/app/ui/idioma';
import { PanelCortes } from '../src/app/ui/PanelCortes';

/** El panel antes de abrir ninguna serie: lo que ofrece y lo que se niega a ofrecer. */

const VOLUMEN: VolumenCaso = { id: 'asset.ct_001', marco: 'frame.ct_001', cortes: 301, externo: true,
  colocacion: { matriz: new Matrix4(), pasos: [], provisional: false, sinVerificar: false } };

function panel(volumen: VolumenCaso | null, fdi: number | null = 16, idioma: Idioma = 'es'): string {
  return renderToStaticMarkup(createElement(ProveedorIdioma, { value: idioma },
    createElement(PanelCortes, { caso: { volumen } as Caso, fdi, centroDe: () => null })))
    .replace(/\s+/g, ' ');
}

describe('el panel de cortes, antes de abrir la serie', () => {
  it('si el CBCT va fuera, pide su carpeta y dice que no sale del equipo', () => {
    const html = panel(VOLUMEN);
    expect(html).toContain('type="file"');
    expect(html).toContain('la huella de sus 301 cortes');
    expect(html).toContain('no sale de tu equipo');
    expect(html).toContain('para consultar, no para diagnosticar');
    expect(panel(VOLUMEN, 16, 'en')).toContain('for reference, not for diagnosis');
  });

  it('sin una registración que una los marcos no hay cortes, y no se ofrece abrir nada', () => {
    const html = panel({ ...VOLUMEN, colocacion: null });
    expect(html).toContain('ninguna registración declarada');
    expect(html).toContain('frame.ct_001');
    expect(html).not.toContain('type="file"');
  });

  it('si el contenedor no declara los cortes uno a uno, tampoco', () => {
    const html = panel({ ...VOLUMEN, cortes: 0 });
    expect(html).toContain('no se puede comprobar');
    expect(html).not.toContain('type="file"');
  });

  it('sin pieza elegida o sin CBCT no aparece', () => {
    expect(panel(VOLUMEN, null)).toBe('');
    expect(panel(null)).toBe('');
  });
});

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * `Apariencia` pide `sceneRevealMode: Instant` para que la arcada salga entera, sin el
 * revelado radial que la biblioteca trae por defecto. El fallo que esto guarda: que una
 * versión nueva cambie el valor de la constante o la forma de leer la opción, y el
 * revelado vuelva sin que nadie lo note. Se comprueba contra el bundle INSTALADO.
 */
describe('el revelado instantáneo existe en la biblioteca instalada', () => {
  const require = createRequire(import.meta.url);
  const raiz = dirname(require.resolve('@mkkellogg/gaussian-splats-3d/package.json'));
  const fuente = readFileSync(join(raiz, 'build', 'gaussian-splats-3d.module.js'), 'utf8');

  it('Instant no vale 0, porque la opción se lee con `||` y un 0 caería al revelado por defecto', () => {
    expect(fuente).toMatch(/const SceneRevealMode = \{[^}]*Instant: 2/);
    expect(fuente).toContain('this.sceneRevealMode = options.sceneRevealMode || SceneRevealMode.Default;');
  });

  it('con Instant el shader da el revelado por terminado desde el primer fotograma', () => {
    expect(fuente).toContain(
      'const shaderFadeInComplete = (fadeInComplete || sceneRevealMode === SceneRevealMode.Instant) ? 1 : 0;',
    );
  });
});

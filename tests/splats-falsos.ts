/** El rasterizador de splats sin dibujar: un grupo con sus escenas. Para `vi.mock('@mkkellogg/gaussian-splats-3d', …)`. */

import { Group } from 'three';

export const SceneFormat = {}, SceneRevealMode = {};

export class DropInViewer extends Group {
  private readonly escenas: { visible: boolean; opacity: number }[] = [];
  readonly viewer = { splatMesh: null, getSceneCount: () => this.escenas.length,
    getSplatScene: (i: number) => this.escenas[i] };
  async addSplatScenes(nuevas: unknown[]): Promise<void> {
    this.escenas.push(...nuevas.map(() => ({ visible: true, opacity: 1 })));
  }
  async dispose(): Promise<void> {}
}

import type { MinigameModule } from './types';

export const loaders: Record<string, () => Promise<MinigameModule>> = {
  masher: () => import('./masher/index'),
  timing: () => import('./timing/index'),
  memory: () => import('./memory/index'),
  tiles: () => import('./tiles/index'),
  beam: () => import('./beam/index'),
  rail: () => import('./rail/index'),
  slide: () => import('./slide/index'),
  stack: () => import('./stack/index'),
  maze: () => import('./maze/index'),
  vault: () => import('./vault/index'),
  charge: () => import('./charge/index'),
  fuse: () => import('./fuse/index'),
  power: () => import('./power/index'),
  crossfire: () => import('./crossfire/index'),
};

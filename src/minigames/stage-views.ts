import type { StageViewModule } from './types';

// Stage views by game id, loaded when a round of that game goes live. A game
// without an entry gets the stage's bars. The stage bundle imports nothing from
// the games themselves: only these loaders.
export const stageViews: Record<string, () => Promise<StageViewModule>> = {
  tiles: () => import('./tiles/stage'),
  fuse: () => import('./fuse/stage'),
  power: () => import('./power/stage'),
  crossfire: () => import('./crossfire/stage'),
};

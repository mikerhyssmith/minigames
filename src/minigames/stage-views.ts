import type { StageViewModule } from './types';

// Stage views by game id, loaded when a round of that game goes live. A game
// without an entry gets the stage's bars. The stage bundle imports nothing from
// the games themselves: only these loaders.
export const stageViews: Record<string, () => Promise<StageViewModule>> = {
  tiles: () => import('./tiles/stage'),
  fuse: () => import('./fuse/stage'),
  power: () => import('./power/stage'),
  crossfire: () => import('./crossfire/stage'),
  curling: () => import('./curling/stage'),
  skiing: () => import('./skiing/stage'),
  rugby: () => import('./rugby/stage'),
  football: () => import('./football/stage'),
  archery: () => import('./archery/stage'),
  baseball: () => import('./baseball/stage'),
  cycling: () => import('./cycling/stage'),
  sprint: () => import('./sprint/stage'),
  doodle: () => import('./doodle/stage'),
  imposter: () => import('./imposter/stage'),
  sneak: () => import('./sneak/stage'),
  quickfire: () => import('./quickfire/stage'),
  bagsy: () => import('./bagsy/stage'),
  pindrop: () => import('./pindrop/stage'),
  roast: () => import('./roast/stage'),
  goodboy: () => import('./goodboy/stage'),
  poodle: () => import('./poodle/stage'),
  bowls: () => import('./bowls/stage'),
  headcount: () => import('./headcount/stage'),
  orderup: () => import('./orderup/stage'),
  chop: () => import('./chop/stage'),
  spud: () => import('./spud/stage'),
  tray: () => import('./tray/stage'),
  halves: () => import('./halves/stage'),
  hotpot: () => import('./hotpot/stage'),
};

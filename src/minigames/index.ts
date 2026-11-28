import type { MinigameModule } from './types';

export const loaders: Record<string, () => Promise<MinigameModule>> = {
  masher: () => import('./masher/index'),
  timing: () => import('./timing/index'),
  memory: () => import('./memory/index'),
};

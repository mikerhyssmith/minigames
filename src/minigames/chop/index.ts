// To be written: docs/cooking.md.
import type { MinigameContext, MinigameInstance } from '../types';

export function mount(_container: HTMLElement, _ctx: MinigameContext): MinigameInstance {
  return { start() {}, end: () => 0, destroy() {} };
}

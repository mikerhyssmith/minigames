// Penalty Save: stage view. A stub until the game's builder replaces it.

import type { StageContext, StageViewInstance } from '../types';

export function mountStage(container: HTMLElement, _ctx: StageContext): StageViewInstance {
  container.textContent = 'Penalty Save: coming soon';
  return {
    destroy() {
      container.innerHTML = '';
    },
    status: () => '',
  };
}

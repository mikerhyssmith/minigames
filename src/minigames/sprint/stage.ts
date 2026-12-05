// 100 Metres: stage view. A stub until the game's builder replaces it.

import type { StageContext, StageViewInstance } from '../types';

export function mountStage(container: HTMLElement, _ctx: StageContext): StageViewInstance {
  container.textContent = '100 Metres: coming soon';
  return {
    destroy() {
      container.innerHTML = '';
    },
    status: () => '',
  };
}

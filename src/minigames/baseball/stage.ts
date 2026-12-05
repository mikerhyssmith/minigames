// Home Run Derby: stage view. A stub until the game's builder replaces it.

import type { StageContext, StageViewInstance } from '../types';

export function mountStage(container: HTMLElement, _ctx: StageContext): StageViewInstance {
  container.textContent = 'Home Run Derby: coming soon';
  return {
    destroy() {
      container.innerHTML = '';
    },
    status: () => '',
  };
}

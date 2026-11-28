import { MINIGAMES } from '../meta';
import type { MinigameContext, MinigameInstance } from '../types';

// Placeholder: replaced by the real game.
export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const meta = MINIGAMES['masher']!;
  container.innerHTML = '';
  const title = document.createElement('h1');
  title.textContent = meta.title;
  const button = document.createElement('button');
  button.textContent = 'Finish';
  button.style.cssText = 'font-size:2rem;padding:2rem;width:100%';
  let started = false;
  let done = false;
  button.addEventListener('click', () => {
    if (!started || done) return;
    done = true;
    ctx.finish(1);
  });
  container.append(title, button);
  return {
    start() { started = true; },
    end() { done = true; return 0; },
    destroy() { container.innerHTML = ''; },
  };
}

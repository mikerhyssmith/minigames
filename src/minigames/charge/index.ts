import { MINIGAMES } from '../meta';
import type { MinigameContext, MinigameInstance } from '../types';

// Placeholder until this game is built: shows the title and a button that
// finishes the round with score 1. Replace the whole file.
export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  container.innerHTML = '';
  const root = document.createElement('div');
  root.style.cssText = 'height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px';
  const title = document.createElement('h1');
  title.textContent = MINIGAMES['charge']!.title;
  const button = document.createElement('button');
  button.textContent = 'Finish';
  button.style.cssText = 'padding:14px 28px;border:0;border-radius:12px;background:var(--yellow);color:var(--bg)';
  root.append(title, button);
  container.appendChild(root);

  let started = false;
  let done = false;
  const onClick = (): void => {
    if (!started || done) return;
    done = true;
    ctx.finish(1);
  };
  button.addEventListener('click', onClick);

  return {
    start() {
      started = true;
    },
    end() {
      done = true;
      return 1;
    },
    destroy() {
      button.removeEventListener('click', onClick);
      container.innerHTML = '';
    },
  };
}

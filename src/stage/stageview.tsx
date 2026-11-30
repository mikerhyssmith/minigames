import { useEffect, useRef } from 'preact/hooks';
import type { GameChannel } from '../client/gamechannel';
import { stageViews } from '../minigames/stage-views';
import type { MinigamePlayer, StageViewModule } from '../minigames/types';
import { serverTime } from './ticker';

export type StageViewStatus = 'loading' | 'ready' | 'failed';

export const hasStageView = (game: string): boolean => Object.hasOwn(stageViews, game);

const loading = new Map<string, Promise<StageViewModule>>();

// Loads a game's stage view once. Called early (the intro beat) so the view is
// there by the time the round goes live; a failed load is tried again next time.
export function loadStageView(game: string): Promise<StageViewModule> {
  let p = loading.get(game);
  if (!p) {
    const loader = stageViews[game];
    if (!loader) return Promise.reject(new Error(`no stage view for ${game}`));
    p = loader();
    p.catch(() => loading.delete(game));
    loading.set(game, p);
  }
  return p;
}

interface Props {
  game: string;
  round: number;
  seed: number;
  durationMs: number;
  goAt: number;
  players: MinigamePlayer[];
  channel: GameChannel | null;
  status: StageViewStatus;
  onStatus(status: StageViewStatus): void;
}

// Hosts a game's stage view in the area below the live header. The container is
// laid out from the start (so the view measures real sizes); until the view has
// loaded the caller shows the bars over it.
export function StageView(p: Props) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(p);
  latest.current = p;

  useEffect(() => {
    let dead = false;
    let instance: { destroy(): void } | null = null;
    loadStageView(p.game).then(
      (mod) => {
        if (dead || !box.current) return;
        const { seed, durationMs, goAt, players, channel } = latest.current;
        if (!channel) return; // cannot happen while live; the bars stay
        instance = mod.mountStage(box.current, {
          seed,
          durationMs,
          players,
          now: () => serverTime() - goAt,
          onMessage: (h) => channel.onMessage(h),
        });
        latest.current.onStatus('ready');
      },
      (err) => {
        console.error(err);
        if (!dead) latest.current.onStatus('failed');
      },
    );
    return () => {
      dead = true;
      try {
        instance?.destroy();
      } catch (err) {
        console.error(err);
      }
    };
  }, [p.game, p.round]);

  return <div class={p.status === 'ready' ? 'stage-view ready' : 'stage-view'} ref={box} />;
}

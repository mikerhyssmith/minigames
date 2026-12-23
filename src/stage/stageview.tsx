import { useEffect, useRef } from 'preact/hooks';
import { viewMessages, type GameChannel } from '../client/gamechannel';
import { stageViews } from '../minigames/stage-views';
import type { MinigamePlayer, SpokenLine, StageViewInstance, StageViewModule } from '../minigames/types';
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
  // Filled with the mounted view (null while there is none), so the header can ask it for its status().
  instance: { current: StageViewInstance | null };
  say(line: SpokenLine): void; // the announcer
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
    let instance: StageViewInstance | null = null;
    let detach: (() => void) | null = null;
    loadStageView(p.game).then(
      (mod) => {
        if (dead || !box.current) return;
        const { seed, durationMs, goAt, players, channel } = latest.current;
        if (!channel) return; // cannot happen while live; the bars stay
        const messages = viewMessages(channel);
        instance = mod.mountStage(box.current, {
          seed,
          durationMs,
          players,
          now: () => serverTime() - goAt,
          onMessage: messages.onMessage,
          say: (line) => latest.current.say(line),
        });
        detach = messages.attach(); // the replay, to every handler the view registered
        latest.current.instance.current = instance;
        latest.current.onStatus('ready');
      },
      (err) => {
        console.error(err);
        if (!dead) latest.current.onStatus('failed');
      },
    );
    return () => {
      dead = true;
      latest.current.instance.current = null;
      detach?.();
      try {
        instance?.destroy();
      } catch (err) {
        console.error(err);
      }
    };
  }, [p.game, p.round]);

  return <div class={p.status === 'ready' ? 'stage-view ready' : 'stage-view'} ref={box} />;
}

// The header text a mounted view asks for, or '' (no view, no status(), nothing to say, or it threw).
export function viewStatusText(instance: StageViewInstance | null): string {
  try {
    return instance?.status?.() ?? '';
  } catch (err) {
    console.error(err);
    return '';
  }
}

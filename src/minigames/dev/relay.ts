// An in-page stand-in for the room server's game channel, for the split-screen
// dev page. It is not a copy of the rules: it runs the same GameRelay the
// Director uses (size and rate limits, timestamps, 50 ms batches, echo, volatile)
// and the same GameChannel the phone and stage use to turn batches into
// messages, so a game behaves here as it will on the wire. What it leaves out is
// the network: pass lagMs to add some delay to every delivery.

import { GameChannel } from '../../client/gamechannel';
import { RESULT_GRACE_MS } from '../../shared/constants';
import { GameRelay, itemsFor } from '../../shared/gamerelay';
import type { StageContext, MinigameContext, MinigamePlayer } from '../types';

// Where the relay gets its time and timers: the wall clock unless the dev page's step mode passes its virtual one.
export interface RelayClock {
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

const wallClock: RelayClock = {
  now: () => Date.now(),
  setTimer: (fn, ms) => window.setTimeout(fn, ms),
  clearTimer: (h) => window.clearTimeout(h as number),
};

export interface DevRelayOptions {
  players: MinigamePlayer[];
  durationMs: number;
  lagMs?: number;
  clock?: RelayClock;
}

export interface DevRelay {
  // Opens the round: goAt is on the relay's clock (Date.now() unless a clock was given). Messages count from then until the grace period after time-up.
  open(goAt: number): void;
  // The channel part of one player's MinigameContext.
  playerContext(playerId: string): Pick<MinigameContext, 'send' | 'onMessage'>;
  // The stage view's side: now() is ms since go, onMessage is the stream with volatile messages included.
  stageContext(): Pick<StageContext, 'now' | 'onMessage'>;
  close(): void;
  stats(): { accepted: number; dropped: number };
}

export function createDevRelay(opts: DevRelayOptions): DevRelay {
  const lag = opts.lagMs ?? 0;
  const clock = opts.clock ?? wallClock;
  let goAt = 0;
  let open = false;
  let accepted = 0;
  let dropped = 0;
  const channels = new Map<string, GameChannel>();
  let stage: GameChannel | null = null;
  const timers = new Set<unknown>();

  const deliver = (to: GameChannel | undefined, items: ReturnType<typeof itemsFor>): void => {
    if (!to || items.length === 0) return;
    if (lag <= 0) {
      to.receive(items);
      return;
    }
    const id = clock.setTimer(() => {
      timers.delete(id);
      to.receive(items);
    }, lag);
    timers.add(id);
  };

  const relay = new GameRelay({
    now: () => clock.now(),
    setTimer: (fn, ms) => clock.setTimer(fn, ms),
    clearTimer: (h) => clock.clearTimer(h),
    flush(entries) {
      deliver(stage ?? undefined, itemsFor(entries, null));
      for (const p of opts.players) deliver(channels.get(p.id), itemsFor(entries, p.id));
    },
  });

  const isLive = (): boolean => open && clock.now() >= goAt && clock.now() < goAt + opts.durationMs + RESULT_GRACE_MS;

  return {
    open(at) {
      this.close();
      goAt = at;
      open = true;
      relay.reset();
      for (const p of opts.players) {
        channels.set(
          p.id,
          new GameChannel(0, goAt, (msg) => {
            if (msg.type !== 'game' || msg.round !== 0 || !isLive()) return;
            if (relay.submit(p.id, msg.data, msg.volatile === true)) accepted++;
            else dropped++;
          }),
        );
      }
      stage = new GameChannel(0, goAt, () => {});
    },
    playerContext(playerId) {
      return {
        send: (data, o) => channels.get(playerId)?.send(data, o),
        onMessage: (handler) => channels.get(playerId)?.onMessage(handler) ?? (() => {}),
      };
    },
    stageContext() {
      return {
        now: () => clock.now() - goAt,
        onMessage: (handler) => stage?.onMessage(handler) ?? (() => {}),
      };
    },
    close() {
      if (open) relay.flush();
      open = false;
      relay.reset();
      timers.forEach((t) => clock.clearTimer(t));
      timers.clear();
      for (const c of channels.values()) c.close();
      channels.clear();
      stage?.close();
      stage = null;
      accepted = 0;
      dropped = 0;
    },
    stats: () => ({ accepted, dropped }),
  };
}

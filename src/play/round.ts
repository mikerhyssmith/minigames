import type { ClientMessage, GameItem, RoomState } from '../shared/protocol';
import { GameChannel } from '../client/gamechannel';
import { loaders } from '../minigames/index';
import type { MinigameInstance, MinigameModule, MinigamePlayer } from '../minigames/types';
import { createProgressSender, type ProgressSender } from './logic';

// Runs one minigame round on this phone: loads and mounts the game, starts it
// at goAt and ends it at goAt + durationMs, both measured on the server clock,
// and reports progress and exactly one result.

export type RoundMode =
  | 'none'       // not taking part in a round right now
  | 'game'       // the game is (or is about to be) on screen
  | 'submitted'; // joined late or reloaded after finishing: no game, show Done

export type RoundPhase = 'loading' | 'ready' | 'playing' | 'done';

export interface RoundView {
  mode: RoundMode;
  phase: RoundPhase;
  score: number | null;
  failed: boolean; // the game's code could not be loaded
}

export interface RoundIO {
  send(msg: ClientMessage): void;
  serverNow(): number;
  onChange(): void;
}

interface RoundInfo {
  key: string;
  round: number;
  game: string;
  seed: number;
  goAt: number;
  durationMs: number;
  me: MinigamePlayer;
  players: MinigamePlayer[];
}

const IDLE: RoundView = { mode: 'none', phase: 'loading', score: null, failed: false };
const RESEND_MS = 1000;
const LOAD_RETRY_MS = 1500;

export class RoundController {
  view: RoundView = IDLE;
  lastResult: { round: number; score: number } | null = null;

  private info: RoundInfo | null = null;
  private el: HTMLElement | null = null;
  private module: MinigameModule | null = null;
  private instance: MinigameInstance | null = null;
  private started = false;
  private sent = false;
  private sentAt = 0;
  private startTimer: ReturnType<typeof setTimeout> | null = null;
  private endTimer: ReturnType<typeof setTimeout> | null = null;
  private loadTimer: ReturnType<typeof setTimeout> | null = null;
  private progress: ProgressSender | null = null;
  private channel: GameChannel | null = null;
  private destroyed = false;

  constructor(private io: RoundIO) {}

  update(state: RoomState, playerId: string | null): void {
    const beat = state.beat;
    if (beat.kind === 'intro') this.preload(beat.game);

    const playing = beat.kind === 'countdown' || beat.kind === 'live';
    if (!playing || !playerId || !state.roundPlayers.includes(playerId)) {
      this.teardown();
      return;
    }

    const key = `${beat.round}:${beat.goAt}`;
    if (this.info?.key !== key) {
      this.teardown();
      const players: MinigamePlayer[] = [];
      for (const id of state.roundPlayers) {
        const p = state.players.find((q) => q.id === id);
        if (p) players.push({ id: p.id, name: p.name, colour: p.colour, character: p.character });
      }
      const me = players.find((p) => p.id === playerId);
      if (!me) {
        this.teardown();
        return;
      }
      this.begin(
        { key, round: beat.round, game: beat.game, seed: beat.seed, goAt: beat.goAt, durationMs: beat.durationMs, me, players },
        beat.kind === 'live' && state.submitted.includes(playerId),
      );
    } else if (beat.kind === 'live' && this.sent && !state.submitted.includes(playerId)) {
      this.resendResult();
    }
  }

  // A batch of the game channel (or the replay after a reload) for the round on screen.
  receiveGame(round: number, items: readonly GameItem[], replay = false): void {
    if (this.info?.round === round) this.channel?.receive(items, replay);
  }

  // The element the game is mounted into; null when it leaves the screen.
  attach(el: HTMLElement | null): void {
    this.el = el;
    if (el) this.maybeMount();
    else this.destroyInstance();
  }

  destroy(): void {
    this.destroyed = true;
    this.teardown();
  }

  private preload(game: string): void {
    void loaders[game]?.().catch(() => {});
  }

  private begin(info: RoundInfo, alreadySubmitted: boolean): void {
    this.info = info;
    this.sent = false;
    this.started = false;
    this.channel = new GameChannel(info.round, info.goAt, (m) => this.io.send(m));
    const over = this.io.serverNow() >= info.goAt + info.durationMs;
    if (alreadySubmitted || over || !loaders[info.game]) {
      this.setView({ mode: 'submitted', phase: 'done', score: null, failed: false });
      return;
    }
    this.setView({ mode: 'game', phase: 'loading', score: null, failed: false });
    this.progress = createProgressSender(
      (value) => this.io.send({ type: 'progress', round: info.round, value }),
      () => Date.now(),
    );
    this.load(info.game);
  }

  private load(game: string): void {
    const key = this.info?.key;
    loaders[game]!().then(
      (mod) => {
        if (this.destroyed || this.info?.key !== key) return;
        this.module = mod;
        this.maybeMount();
      },
      () => {
        if (this.destroyed || this.info?.key !== key) return;
        this.setView({ ...this.view, failed: true });
        this.loadTimer = setTimeout(() => this.load(game), LOAD_RETRY_MS);
      },
    );
  }

  private maybeMount(): void {
    const info = this.info;
    if (!info || this.instance || !this.el || !this.module || this.view.mode !== 'game') return;
    this.el.innerHTML = '';
    const channel = this.channel!;
    this.instance = this.module.mount(this.el, {
      seed: info.seed,
      durationMs: info.durationMs,
      me: info.me,
      players: info.players,
      now: () => this.io.serverNow() - info.goAt,
      reportProgress: (value) => {
        if (this.started && !this.sent) this.progress?.report(value);
      },
      finish: (score) => this.complete(score),
      send: (data, opts) => channel.send(data, opts),
      onMessage: (handler) => channel.onMessage(handler),
    });
    this.setView({ mode: 'game', phase: 'ready', score: null, failed: false });
    this.scheduleStart();
    this.scheduleEnd();
  }

  // Timers are re-checked against the synced clock when they fire, because the
  // clock estimate can improve between scheduling and firing.
  private scheduleStart(): void {
    const info = this.info!;
    const wait = info.goAt - this.io.serverNow();
    if (wait <= 2) {
      this.go();
      return;
    }
    this.startTimer = setTimeout(() => this.scheduleStart(), wait - 1);
  }

  private scheduleEnd(): void {
    const info = this.info!;
    const wait = info.goAt + info.durationMs - this.io.serverNow();
    if (wait <= 2) {
      this.timeUp();
      return;
    }
    this.endTimer = setTimeout(() => this.scheduleEnd(), wait - 1);
  }

  private go(): void {
    if (this.started || !this.instance) return;
    this.started = true;
    this.instance.start();
    try {
      navigator.vibrate?.(60);
    } catch {
      // not supported
    }
    this.setView({ ...this.view, phase: 'playing' });
  }

  private timeUp(): void {
    if (this.sent || !this.instance) return;
    if (!this.started) this.go();
    this.complete(this.instance.end());
  }

  private complete(score: number): void {
    const info = this.info;
    if (!info || this.sent) return;
    this.sent = true;
    this.clearTimers();
    this.progress?.stop();
    this.lastResult = { round: info.round, score };
    this.sendResult();
    this.setView({ ...this.view, phase: 'done', score });
  }

  private sendResult(): void {
    if (!this.lastResult) return;
    this.sentAt = Date.now();
    this.io.send({ type: 'result', round: this.lastResult.round, score: this.lastResult.score });
  }

  // The send is dropped if the socket was down at that moment; the server's
  // state tells us whether it arrived.
  private resendResult(): void {
    if (Date.now() - this.sentAt >= RESEND_MS) this.sendResult();
  }

  private clearTimers(): void {
    for (const t of [this.startTimer, this.endTimer, this.loadTimer]) if (t) clearTimeout(t);
    this.startTimer = this.endTimer = this.loadTimer = null;
  }

  private teardown(): void {
    this.clearTimers();
    this.progress?.stop();
    this.progress = null;
    this.destroyInstance();
    this.channel?.close();
    this.channel = null;
    this.module = null;
    this.info = null;
    if (this.view !== IDLE) this.setView(IDLE);
  }

  private destroyInstance(): void {
    const instance = this.instance;
    this.instance = null;
    try {
      instance?.destroy();
    } catch {
      // a broken game must not break the shell
    }
  }

  private setView(view: RoundView): void {
    this.view = view;
    this.io.onChange();
  }
}

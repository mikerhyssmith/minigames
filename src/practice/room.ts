// A whole room inside the page: the server's own Director, the bots as players, and sockets that are only
// function calls. The phone's and the stage's pages join it as they would a real one (src/client/practice.ts).
import { Director } from '../server/director';
import { ROUND_END_HOLD_MS } from '../shared/constants';
import type { ClientMessage, RoomState, ServerMessage } from '../shared/protocol';
import type { RoomSocket } from '../client/practice';
import type { BotPlayer, BotRound, playRound } from './bots';

export const PRACTICE_CODE = 'BCDF'; // never sent anywhere; it only has to look like a room's code

export interface BotKit {
  playRound: typeof playRound;
  loadBot(game: string): Promise<BotPlayer | undefined>;
}

export interface PracticeRoomOptions {
  bots: { name: string; character: string }[]; // at least one: the first is the host, so the person is not
  kit: BotKit;
  onState(state: RoomState): void;
}

let made = 0;

export class PracticeRoom {
  readonly id = ++made;
  private director: Director;
  private clients = new Map<string, (msg: ServerMessage) => void>();
  private closers = new Map<string, () => void>();
  private nextConn = 1;
  private host = '';
  private player: BotPlayer | undefined; // how the bots play the game that is on
  private bots: { stop(): void }[] = [];
  private asked = 0;
  private closed = false;
  state!: RoomState;

  constructor(private opts: PracticeRoomOptions) {
    this.director = new Director({
      code: PRACTICE_CODE,
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      random: () => Math.random(),
      roundEndHoldMs: ROUND_END_HOLD_MS,
      send: (id, msg) => this.clients.get(id)?.(msg),
      close: (id) => this.closers.get(id)?.(),
    });
    opts.bots.forEach((b, i) => this.addBot(b, i));
    const watcher = this.connect((msg) => {
      if (msg.type !== 'welcome' && msg.type !== 'state') return;
      this.state = msg.state;
      opts.onState(msg.state);
    });
    this.say(watcher, { type: 'hello', role: 'stage' });
  }

  // Starts `game`, whatever is going on now. The room stays the same one, so the Director goes on dealing
  // questions and prompts it has not dealt yet. quick: without the intro.
  async play(game: string, quick: boolean): Promise<void> {
    this.stop();
    const mine = this.asked;
    const player = await this.opts.kit.loadBot(game);
    if (this.closed || mine !== this.asked) return;
    this.player = player;
    this.say(this.host, { type: 'start', playlist: [game] });
    if (quick) this.director.hurry();
  }

  // Back to the lobby.
  stop(): void {
    this.asked++;
    this.say(this.host, { type: 'end' });
    this.say(this.host, { type: 'again' });
  }

  // On from the intro or the results.
  hurry(): void {
    this.director.hurry();
  }

  close(): void {
    this.closed = true;
    this.bots.forEach((b) => b.stop());
    this.director.dispose();
    this.clients.clear();
    this.closers.clear();
  }

  openSocket(): RoomSocket {
    let id = '';
    const socket: RoomSocket = {
      readyState: 0,
      onopen: null,
      onmessage: null,
      onclose: null,
      onerror: null,
      send: (data) => {
        if (socket.readyState === 1) this.director.onMessage(id, data);
      },
      close: () => {
        if (socket.readyState === 3) return;
        socket.readyState = 3;
        this.clients.delete(id);
        this.closers.delete(id);
        if (id && !this.closed) this.director.onDisconnect(id);
      },
    };
    setTimeout(() => {
      if (this.closed || socket.readyState !== 0) return;
      socket.readyState = 1;
      id = this.connect((msg) => {
        const data = JSON.stringify(msg);
        queueMicrotask(() => socket.readyState === 1 && socket.onmessage?.({ data } as MessageEvent));
      });
      this.closers.set(id, () => {
        socket.close();
        socket.onclose?.({} as CloseEvent);
      });
      socket.onopen?.({} as Event);
    }, 0);
    return socket;
  }

  private connect(receive: (msg: ServerMessage) => void): string {
    const id = `c${this.nextConn++}`;
    this.clients.set(id, receive);
    this.director.onConnect(id);
    return id;
  }

  private say(conn: string, msg: ClientMessage): void {
    if (!this.closed) this.director.onMessage(conn, JSON.stringify(msg));
  }

  private addBot(bot: { name: string; character: string }, i: number): void {
    let me = '';
    let key = '';
    let play: BotRound | null = null;
    const stop = (): void => {
      play?.stop();
      play = null;
    };
    const conn = this.connect((msg) => {
      if (msg.type === 'game') return play?.receive(msg.items);
      if (msg.type === 'welcome') me = msg.playerId ?? '';
      if (msg.type !== 'welcome' && msg.type !== 'state') return;
      const { beat, roundPlayers } = msg.state;
      if ((beat.kind !== 'countdown' && beat.kind !== 'live') || !roundPlayers.includes(me)) {
        key = '';
        return stop();
      }
      if (key === String(beat.goAt)) return;
      key = String(beat.goAt);
      stop();
      const { game, round, seed, goAt, durationMs } = beat;
      play = this.opts.kit.playRound({
        player: this.player, game, round, seed, goAt, durationMs, me,
        ids: roundPlayers,
        now: () => Date.now(),
        send: (m) => this.say(conn, m),
      });
    });
    this.bots.push({ stop });
    if (i === 0) this.host = conn;
    this.say(conn, { type: 'hello', role: 'player', name: bot.name, token: `practice-bot-${i}`, character: bot.character });
  }
}

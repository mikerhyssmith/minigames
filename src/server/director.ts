import type { Beat, ClientMessage, PartySetup, PlayerInfo, RoomState, RoundResult, ServerMessage } from '../shared/protocol';
import { isCharacterId, pickCharacter } from '../shared/characters';
import {
  AWAY_TAG,
  BACK_TAG,
  COUNTDOWN_MS,
  EMOTE_MIN_INTERVAL_MS,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MAX_PLAYLIST_LENGTH,
  PARTY_LENGTH,
  PLAYER_COLOURS,
  PROGRESS_BROADCAST_MS,
  RESULT_GRACE_MS,
  STANDINGS_MS,
  revealDurationMs,
} from '../shared/constants';
import { GameRelay, itemsFor, type RelayEntry } from '../shared/gamerelay';
import { DEFAULT_PACK, MINIGAMES, packOf, packs } from '../minigames/meta';
import { inOrder, introMs, setupOf } from '../minigames/setup';
import { computeStandings, finaleAwards, rankRound, rankTotals, roundAwards } from './scoring';

export interface DirectorDeps {
  code: string;
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  send(connId: string, msg: ServerMessage): void;
  close(connId: string): void;
  random(): number;
  // A player connection that has sent nothing for this long is treated as gone (a phone that vanished
  // without closing its socket). Clients ping every 5 s. Off when not given (the unit tests' default).
  silentPlayerMs?: number;
  // A connection that has not said hello within this long is closed. Off when not given.
  helloTimeoutMs?: number;
  // After the last result the round waits this long before the reveal, so phones can show how the game
  // ended and their Done card. Off when not given.
  roundEndHoldMs?: number;
  // A lobby or finale nobody has touched for this long is closed: every connection is told room-closed
  // and closed, then onIdleClose is called. The Director must not be used after that. Off when not given.
  idleCloseMs?: number;
  onIdleClose?(): void;
  // Called with what is needed to carry on after a restart, whenever that has changed.
  save?(snapshot: Snapshot): void;
}

export const LOBBY_REMOVE_AFTER_MS = 15_000;
const MAX_SCORE_MAGNITUDE = 1e6;
// Limits on what one connection may send (docs/netcode.md, "Security"). The largest honest message is
// a hello or a game message, a few hundred bytes; honest traffic peaks around 25 messages a second
// (15 game, 4 progress, the opening burst of pings).
export const MAX_MESSAGE_CHARS = 2048;
export const CONN_RATE_PER_S = 40;     // token bucket refill...
export const CONN_BURST = 80;          // ...and size
const RESULT_EARLY_SLACK_MS = 250;     // a result stamped before go (minus clock slack) is impossible

interface Player {
  id: string;
  name: string;
  token: string;
  colour: string;
  character: string;
  score: number;
  connId: string | null;
  removeTimer: unknown;
  lastEmoteAt: number;
}

// A room as it is kept across a restart of the server (a deploy, a crash, a move). Sockets, timers and the
// messages of the round in play are not kept: that round starts again from its intro. Bump SNAPSHOT_VERSION
// when the shape changes, and an older snapshot is dropped.
export const SNAPSHOT_VERSION = 1;
type SavedPlayer = Omit<Player, 'connId' | 'removeTimer' | 'lastEmoteAt'>;
export interface Snapshot {
  v: typeof SNAPSHOT_VERSION;
  players: SavedPlayer[];
  nextPlayerNumber: number;
  beat: Beat;
  playlist: string[];
  previousPlaylist: string[];
  setup: PartySetup | null;
  winnersByRound: string[][];
  lastStandings: ReturnType<typeof computeStandings>;
  decks: [string, { deck: number; dealt: number }][];
  seenVariants: [string, number[]][];
}

interface Conn {
  role: 'stage' | 'player' | null;
  playerId: string | null;
  openedAt: number;
  lastHeard: number;
  tokens: number; // rate limit bucket
}

class BadMessage extends Error {}

export class Director {
  private players: Player[] = []; // join order
  private conns = new Map<string, Conn>();
  private beat: Beat = { kind: 'lobby' };
  private playlist: string[] = [];
  private setup: PartySetup | null = null; // the host's choice; null until they make one
  private previousPlaylist: string[] = []; // the last party's games, so the next one can avoid them
  private roundPlayers: string[] = [];
  private submitted = new Map<string, number>();
  private progress = new Map<string, number>();
  private progressDirty = false;
  private lastProgressSentAt = -Infinity;
  private progressTimer: unknown = null;
  private beatTimer: unknown = null;
  private beatNext: (() => void) | null = null; // what beatTimer will do when the beat's time is up
  private endHold = false; // the last result is in and the round is waiting out ROUND_END_HOLD_MS
  private nextPlayerNumber = 1;
  private decks = new Map<string, { deck: number; dealt: number }>(); // for games with meta.dealt
  private relay: GameRelay;
  private seenVariants = new Map<string, Set<number>>(); // game -> contents this room has had (meta.variants)
  private sweepTimer: unknown = null;
  private lastActivity: number; // when a person last did something here (not a ping, not a reconnect)

  private lastSaved = ''; // the snapshot last given to deps.save, as JSON

  // History of the current party, for awards and the finale.
  private winnersByRound: string[][] = [];
  private lastStandings: ReturnType<typeof computeStandings> = [];

  constructor(private deps: DirectorDeps) {
    this.lastActivity = deps.now();
    this.relay = new GameRelay({
      now: () => deps.now(),
      setTimer: (fn, ms) => deps.setTimer(fn, ms),
      clearTimer: (h) => deps.clearTimer(h),
      flush: (entries) => this.sendGameBatch(entries),
    });
  }

  // ---- surviving a restart -----------------------------------------------

  private snapshot(): Snapshot {
    return {
      v: SNAPSHOT_VERSION,
      players: this.players.map(({ id, name, token, colour, character, score }) => ({ id, name, token, colour, character, score })),
      nextPlayerNumber: this.nextPlayerNumber,
      beat: this.beat,
      playlist: this.playlist,
      previousPlaylist: this.previousPlaylist,
      setup: this.setup,
      winnersByRound: this.winnersByRound,
      lastStandings: this.lastStandings,
      decks: [...this.decks],
      seenVariants: [...this.seenVariants].map(([game, seen]) => [game, [...seen]]),
    };
  }

  // Picks up a saved room, in a Director that has seen nothing yet. Everyone is away until their phone
  // reconnects, which it does by itself. False, and nothing changed, if the snapshot is of no use here.
  restore(saved: Snapshot): boolean {
    if (saved.v !== SNAPSHOT_VERSION) return false;
    const games = [...saved.playlist, ...(saved.setup?.games ?? [])];
    if (!games.every((id) => Object.hasOwn(MINIGAMES, id))) return false; // a game this version no longer has
    this.players = saved.players.map((p) => ({ ...p, connId: null, removeTimer: null, lastEmoteAt: -Infinity }));
    this.nextPlayerNumber = saved.nextPlayerNumber;
    this.playlist = saved.playlist;
    this.previousPlaylist = saved.previousPlaylist;
    this.setup = saved.setup;
    this.winnersByRound = saved.winnersByRound;
    this.lastStandings = saved.lastStandings;
    this.decks = new Map(saved.decks);
    this.seenVariants = new Map(saved.seenVariants.map(([game, seen]) => [game, new Set(seen)]));
    const beat = (this.beat = saved.beat);
    switch (beat.kind) {
      case 'lobby':
        for (const p of this.players) p.removeTimer = this.deps.setTimer(() => this.removeIfStillAway(p.id), LOBBY_REMOVE_AFTER_MS);
        break;
      case 'intro':
      case 'countdown':
      case 'live':
        this.startIntro(beat.round); // it had no result yet, so it is played again
        break;
      case 'reveal':
        this.startStandings(beat.results); // the points are added on the way into the standings
        break;
      case 'standings':
        if (beat.isFinal) this.startFinale();
        else this.startIntro(beat.round + 1);
        break;
      case 'finale':
        break;
    }
    return true;
  }

  get code(): string {
    return this.deps.code;
  }

  get connectionCount(): number {
    return this.conns.size;
  }

  // ---- inbound ----------------------------------------------------------

  onConnect(connId: string): void {
    const now = this.deps.now();
    this.conns.set(connId, { role: null, playerId: null, openedAt: now, lastHeard: now, tokens: CONN_BURST });
    this.armSweep();
  }

  onDisconnect(connId: string): void {
    const conn = this.conns.get(connId);
    if (!conn) return; // already replaced or closed by us
    this.conns.delete(connId);
    if (conn.role !== 'player') return;

    const player = this.playerById(conn.playerId);
    if (!player || player.connId !== connId) return;
    player.connId = null;

    if (this.beat.kind === 'lobby') {
      player.removeTimer = this.deps.setTimer(() => this.removeIfStillAway(player.id), LOBBY_REMOVE_AFTER_MS);
    }
    this.broadcastState();
    this.postPresence(player.id, AWAY_TAG);
    if (this.beat.kind === 'live') this.endRoundIfComplete();
  }

  onMessage(connId: string, raw: string): void {
    const conn = this.conns.get(connId);
    if (!conn) return;
    const now = this.deps.now();
    conn.tokens = Math.min(CONN_BURST, conn.tokens + (Math.max(0, now - conn.lastHeard) * CONN_RATE_PER_S) / 1000);
    conn.lastHeard = now;
    if (raw.length > MAX_MESSAGE_CHARS) {
      // No honest client sends this: close rather than parse it.
      this.onDisconnect(connId);
      this.deps.close(connId);
      return;
    }
    if (conn.tokens < 1) return; // over the rate: dropped without a reply, so flooding gets nothing back
    conn.tokens -= 1;
    try {
      const msg = parseMessage(raw);
      this.handle(connId, conn, msg);
    } catch (e) {
      if (!(e instanceof BadMessage)) throw e;
      this.deps.send(connId, { type: 'error', code: 'bad-message', message: e.message });
    }
  }

  // Moves on from a beat that only shows something (the intro, a result) without waiting for its end. For the
  // practice page (src/practice), which has a Director of its own; no message does this.
  hurry(): void {
    const next = this.beatNext;
    if (!next || (this.beat.kind !== 'intro' && this.beat.kind !== 'reveal' && this.beat.kind !== 'standings')) return;
    this.clearBeatTimer();
    next();
  }

  // Cancels every timer. The Director must not be used afterwards.
  dispose(): void {
    if (this.sweepTimer) this.deps.clearTimer(this.sweepTimer);
    this.sweepTimer = null;
    this.clearBeatTimer();
    this.clearProgressTimer();
    this.relay.reset();
    for (const p of this.players) this.clearRemoveTimer(p);
  }

  // A phone whose socket died without a close (it left the wifi, its battery died) would otherwise
  // hold its seat, and the host's role, until the platform noticed, which can take minutes.
  // A connection that never says hello is closed too, so idle sockets cannot pile up in a room.
  // The same sweep closes a room left open with nobody using it (idleCloseMs).
  private armSweep(): void {
    const silent = this.deps.silentPlayerMs ?? Infinity;
    const hello = this.deps.helloTimeoutMs ?? Infinity;
    const every = Math.min(silent, hello, this.deps.idleCloseMs ?? Infinity) / 3;
    if (!Number.isFinite(every) || this.sweepTimer || this.conns.size === 0) return;
    this.sweepTimer = this.deps.setTimer(() => {
      this.sweepTimer = null;
      const now = this.deps.now();
      for (const [id, conn] of [...this.conns]) {
        const gone =
          (conn.role === 'player' && now - conn.lastHeard > silent) || (conn.role === null && now - conn.openedAt > hello);
        if (gone) {
          this.onDisconnect(id);
          this.deps.close(id);
        }
      }
      if (this.closeIfIdle(now)) return;
      this.armSweep();
    }, every);
  }

  // A stage left on the TV, or a phone left on a table, keeps its socket open and pings for ever, and an
  // open room costs the free plan's quota by the hour (docs/netcode.md). A party always runs itself to
  // the finale, so only the lobby and the finale can go quiet.
  private closeIfIdle(now: number): boolean {
    if (this.beat.kind !== 'lobby' && this.beat.kind !== 'finale') {
      this.lastActivity = now;
      return false;
    }
    if (now - this.lastActivity < (this.deps.idleCloseMs ?? Infinity)) return false;
    const ids = [...this.conns.keys()];
    this.conns.clear();
    this.dispose();
    for (const id of ids) {
      this.deps.send(id, { type: 'error', code: 'room-closed', message: 'This party closed because nobody was playing.' });
      this.deps.close(id);
    }
    this.deps.onIdleClose?.();
    return true;
  }

  // ---- message handling --------------------------------------------------

  private handle(connId: string, conn: Conn, msg: ClientMessage): void {
    if (msg.type === 'sync') {
      this.deps.send(connId, { type: 'sync', t0: msg.t0, t1: this.deps.now() });
      return;
    }
    if (msg.type === 'hello') {
      if (conn.role) throw new BadMessage('Already joined.');
      this.handleHello(connId, conn, msg);
      return;
    }
    if (!conn.role) throw new BadMessage('Send hello first.');
    if (conn.role === 'stage') return; // the stage only watches
    this.lastActivity = this.deps.now();

    const player = this.playerById(conn.playerId)!;
    switch (msg.type) {
      case 'start':
        if (this.beat.kind === 'lobby' && this.isHost(player) && player.connId === connId) this.startParty(msg.playlist, msg.pack);
        break;
      case 'setup':
        if (this.beat.kind === 'lobby' && this.isHost(player)) {
          this.setup = msg.setup;
          this.broadcastState();
        }
        break;
      case 'character':
        this.handleCharacter(player, msg.character);
        break;
      case 'skip':
        if (this.isHost(player)) this.skipGame(msg.round);
        break;
      case 'end':
        if (this.isHost(player)) this.endParty();
        break;
      case 'again':
        if (this.beat.kind === 'finale' && this.isHost(player)) this.backToLobby();
        break;
      case 'emote':
        this.handleEmote(player);
        break;
      case 'progress':
        this.handleProgress(player, msg.round, msg.value);
        break;
      case 'result':
        this.handleResult(player, msg.round, msg.score);
        break;
      case 'game':
        this.handleGame(player, msg.round, msg.data, msg.volatile === true);
        break;
    }
  }

  private handleHello(connId: string, conn: Conn, msg: Extract<ClientMessage, { type: 'hello' }>): void {
    if (msg.role === 'stage') {
      conn.role = 'stage';
      this.deps.send(connId, { type: 'welcome', role: 'stage', playerId: null, state: this.state(), serverNow: this.deps.now() });
      this.broadcastState();
      this.replayGame(connId, null);
      return;
    }

    const name = cleanName(msg.name);
    if (!name) throw new BadMessage('Name is empty.');
    if (msg.token.length < 8 || msg.token.length > 64) throw new BadMessage('Token must be 8 to 64 characters.');

    let player = this.players.find((p) => p.token === msg.token);
    if (player) {
      if (player.connId) {
        this.conns.delete(player.connId);
        this.deps.close(player.connId);
      }
      this.clearRemoveTimer(player);
      if (this.beat.kind === 'lobby') player.name = this.uniqueName(name, player);
    } else {
      if (this.players.length >= MAX_PLAYERS) {
        this.deps.send(connId, { type: 'error', code: 'room-full', message: 'This room is full.' });
        return;
      }
      player = {
        id: `p${this.nextPlayerNumber++}`,
        name: this.uniqueName(name, null),
        token: msg.token,
        colour: this.freeColour(),
        character: pickCharacter(msg.character, this.players.map((p) => p.character)),
        score: 0,
        connId: null,
        removeTimer: null,
        lastEmoteAt: -Infinity,
      };
      this.players.push(player);
      this.lastActivity = this.deps.now(); // someone new; a known phone reconnecting may be nobody's doing
    }
    const wasAway = player.connId === null;
    player.connId = connId;
    conn.role = 'player';
    conn.playerId = player.id;
    this.deps.send(connId, { type: 'welcome', role: 'player', playerId: player.id, state: this.state(), serverNow: this.deps.now() });
    this.broadcastState();
    this.replayGame(connId, player.id);
    if (wasAway) this.postPresence(player.id, BACK_TAG); // after the replay, so the phone gets the stream in order
  }

  private handleCharacter(player: Player, character: string): void {
    if (this.beat.kind !== 'lobby' || !isCharacterId(character) || character === player.character) return;
    if (this.players.some((p) => p.id !== player.id && p.character === character)) return;
    player.character = character;
    this.broadcastState();
  }

  private handleEmote(player: Player): void {
    const now = this.deps.now();
    if (now - player.lastEmoteAt < EMOTE_MIN_INTERVAL_MS) return;
    player.lastEmoteAt = now;
    this.sendToStages({ type: 'emote', playerId: player.id });
  }

  private handleProgress(player: Player, round: number, value: number): void {
    const beat = this.beat;
    if (beat.kind !== 'live' || beat.round !== round || !this.roundPlayers.includes(player.id)) return;
    this.progress.set(player.id, Math.min(1, Math.max(0, value)));
    this.progressDirty = true;
    this.scheduleProgressBroadcast();
  }

  // Scores come from the phones, so a modified phone can lie. What is checked here needs no game rules:
  // a result cannot come before go; scores are whole numbers (docs/minigames.md); and a game that
  // declares a scoreRange in its meta gets its scores clamped into it.
  private handleResult(player: Player, round: number, score: number): void {
    const beat = this.beat;
    if (beat.kind !== 'live' || beat.round !== round || !this.roundPlayers.includes(player.id)) return;
    if (this.submitted.has(player.id)) return;
    if (this.deps.now() < beat.goAt - RESULT_EARLY_SLACK_MS) return;
    const range = MINIGAMES[beat.game]?.scoreRange;
    const [lo, hi] = range ?? [-MAX_SCORE_MAGNITUDE, MAX_SCORE_MAGNITUDE];
    this.submitted.set(player.id, Math.round(Math.max(lo, Math.min(hi, score))));
    this.broadcastState();
    this.endRoundIfComplete();
  }

  // ---- game channel ------------------------------------------------------

  private handleGame(player: Player, round: number, data: unknown, volatile: boolean): void {
    const beat = this.beat;
    if (beat.kind !== 'live' || beat.round !== round || !this.roundPlayers.includes(player.id)) return;
    this.relay.submit(player.id, data, volatile);
  }

  // Every stage gets the whole batch; a round player gets it without their own volatile messages.
  private sendGameBatch(entries: RelayEntry[]): void {
    if (this.beat.kind !== 'live') return;
    const round = this.beat.round;
    let forStages: ServerMessage | null = null;
    for (const [id, conn] of this.conns) {
      if (conn.role === 'stage') {
        forStages ??= { type: 'game', round, items: itemsFor(entries, null) };
        this.deps.send(id, forStages);
      } else if (conn.role === 'player' && conn.playerId && this.roundPlayers.includes(conn.playerId)) {
        const items = itemsFor(entries, conn.playerId);
        if (items.length > 0) this.deps.send(id, { type: 'game', round, items });
      }
    }
  }

  // A round player or stage that connects during live gets the round so far, in one message.
  private replayGame(connId: string, playerId: string | null): void {
    const beat = this.beat;
    if (beat.kind !== 'live') return;
    if (playerId !== null && !this.roundPlayers.includes(playerId)) return;
    const items = this.relay.kept;
    if (items.length > 0) this.deps.send(connId, { type: 'game', round: beat.round, items: [...items], replay: true });
  }

  private postPresence(playerId: string, tag: string): void {
    const beat = this.beat;
    if (beat.kind !== 'live' || !MINIGAMES[beat.game]?.presence || !this.roundPlayers.includes(playerId)) return;
    this.relay.post(playerId, [tag]);
  }

  // ---- show flow ---------------------------------------------------------

  private startParty(playlist?: string[], pack?: string): void {
    if (!this.players.some((p) => p.connId)) return;
    const list = playlist ?? this.pickPlaylist(pack);
    if (list.length === 0) return; // nothing these players can play
    for (const p of this.players) {
      p.score = 0;
      this.clearRemoveTimer(p); // nobody is removed once the show has started
    }
    this.playlist = list;
    this.winnersByRound = [];
    this.lastStandings = [];
    this.startIntro(0);
  }

  private startIntro(round: number): void {
    const now = this.deps.now();
    const length = introMs(this.playlist[round]!);
    this.beat = {
      kind: 'intro',
      round,
      totalRounds: this.playlist.length,
      game: this.playlist[round]!,
      startedAt: now,
      endsAt: now + length,
    };
    this.afterBeatChange(length, () => this.startCountdown());
  }

  private startCountdown(): void {
    const intro = this.beat as Extract<Beat, { kind: 'intro' }>;
    const now = this.deps.now();
    this.roundPlayers = this.players.filter((p) => p.connId).map((p) => p.id);
    this.submitted.clear();
    this.progress.clear();
    this.progressDirty = false;
    const durationMs = MINIGAMES[intro.game]!.durationMs;
    this.beat = {
      kind: 'countdown',
      round: intro.round,
      totalRounds: intro.totalRounds,
      game: intro.game,
      seed: this.nextSeed(intro.game),
      startedAt: now,
      goAt: now + COUNTDOWN_MS,
      durationMs,
    };
    this.afterBeatChange(COUNTDOWN_MS, () => this.startLive());
  }

  // A random seed. For a game with meta.dealt, the next hand of the room's deck (deck * 8 + hand), with a new
  // deck after eight; for one with meta.variants, a seed whose seed % variants this room has not had yet
  // (all had: start over).
  private nextSeed(game: string): number {
    const { dealt, variants: n } = MINIGAMES[game]!;
    if (dealt) {
      let d = this.decks.get(game);
      if (!d || d.dealt >= 8) this.decks.set(game, (d = { deck: Math.floor(this.deps.random() * 2 ** 29), dealt: 0 }));
      return d.deck * 8 + d.dealt++;
    }
    if (!n) return Math.floor(this.deps.random() * 2 ** 32) >>> 0;
    let seen = this.seenVariants.get(game);
    if (!seen || seen.size >= n) this.seenVariants.set(game, (seen = new Set()));
    const fresh = Array.from({ length: n }, (_, i) => i).filter((i) => !seen.has(i));
    const variant = fresh[Math.floor(this.deps.random() * fresh.length)]!;
    seen.add(variant);
    return Math.floor(this.deps.random() * Math.floor(2 ** 32 / n)) * n + variant;
  }

  private startLive(): void {
    const c = this.beat as Extract<Beat, { kind: 'countdown' }>;
    this.endHold = false;
    const endsAt = c.goAt + c.durationMs + RESULT_GRACE_MS;
    this.beat = {
      kind: 'live',
      round: c.round,
      totalRounds: c.totalRounds,
      game: c.game,
      seed: c.seed,
      goAt: c.goAt,
      durationMs: c.durationMs,
      endsAt,
    };
    this.lastProgressSentAt = -Infinity;
    this.relay.reset();
    this.afterBeatChange(Math.max(0, endsAt - this.deps.now()), () => this.endRound());
    // Phones that dropped during the countdown; after the state, so every client has its channel open.
    for (const id of this.roundPlayers) if (!this.playerById(id)?.connId) this.postPresence(id, AWAY_TAG);
  }

  private endRoundIfComplete(): void {
    if (this.beat.kind !== 'live') return;
    const connected = this.roundPlayers.filter((id) => this.playerById(id)?.connId);
    // With nobody connected there is nobody to wait for, but also nobody to
    // cut short: let the clock run so a dropped phone can come back.
    if (connected.length === 0 || !connected.every((id) => this.submitted.has(id)) || this.endHold) return;
    // Everyone is in. The round does not cut to the reveal at once: each phone is still showing how its
    // game ended, then its Done card. The beat's own end stands if it comes sooner.
    const hold = this.deps.roundEndHoldMs ?? 0;
    if (hold <= 0) return this.endRound();
    if (this.beat.endsAt - this.deps.now() <= hold) return;
    this.endHold = true;
    this.clearBeatTimer();
    this.beatTimer = this.deps.setTimer(() => {
      this.beatTimer = null;
      this.endRound();
    }, hold);
  }

  private endRound(): void {
    this.endHold = false;
    const live = this.beat as Extract<Beat, { kind: 'live' }>;
    this.clearProgressTimer();
    this.relay.flush(); // the last messages of the round still reach everyone
    this.relay.reset();
    const direction = MINIGAMES[live.game]!.scoring;
    const entries = this.players
      .filter((p) => this.roundPlayers.includes(p.id))
      .map((p) => ({ playerId: p.id, score: this.submitted.get(p.id) ?? null }));
    const results = rankRound(entries, direction, MINIGAMES[live.game]!.points);
    this.winnersByRound.push(results.filter((r) => r.score !== null && r.place === 1).map((r) => r.playerId));

    const now = this.deps.now();
    const duration = revealDurationMs(this.roundPlayers.length);
    this.beat = {
      kind: 'reveal',
      round: live.round,
      totalRounds: live.totalRounds,
      game: live.game,
      results,
      startedAt: now,
      endsAt: now + duration,
    };
    this.roundPlayers = [];
    this.submitted.clear();
    this.progress.clear();
    this.afterBeatChange(duration, () => this.startStandings(results));
  }

  private startStandings(results: RoundResult[]): void {
    const reveal = this.beat as Extract<Beat, { kind: 'reveal' }>;
    const standings = this.applyResults(results);
    const isFinal = reveal.round === this.playlist.length - 1;
    const now = this.deps.now();
    this.beat = {
      kind: 'standings',
      round: reveal.round,
      totalRounds: reveal.totalRounds,
      standings,
      awards: roundAwards({ standings, joinOrder: this.players.map((p) => p.id), winnersByRound: this.winnersByRound }),
      isFinal,
      startedAt: now,
      endsAt: now + STANDINGS_MS,
    };
    this.afterBeatChange(STANDINGS_MS, () => (isFinal ? this.startFinale() : this.startIntro(reveal.round + 1)));
  }

  private applyResults(results: RoundResult[]): ReturnType<typeof computeStandings> {
    const previousRanks = this.lastStandings.length === 0 ? null : rankTotals(this.totals()); // null: the first round scored
    for (const r of results) {
      const p = this.playerById(r.playerId);
      if (p) p.score += r.points;
    }
    this.lastStandings = computeStandings(this.totals(), previousRanks);
    return this.lastStandings;
  }

  // The host drops the game being introduced or played. It counts for nothing and is not replaced.
  private skipGame(round: number): void {
    const beat = this.beat;
    if ((beat.kind !== 'intro' && beat.kind !== 'countdown' && beat.kind !== 'live') || beat.round !== round) return;
    this.abandonRound();
    if (round + 1 < this.playlist.length) this.startIntro(round + 1);
    else this.closeParty();
  }

  // The host stops the party. A round whose results are on show counts; one still being played does not.
  private endParty(): void {
    const beat = this.beat;
    if (beat.kind === 'lobby' || beat.kind === 'finale') return;
    if (beat.kind === 'reveal') this.applyResults(beat.results);
    this.abandonRound();
    this.playlist = this.playlist.slice(0, beat.round + 1); // the rest were not played, so the next party may draw them
    this.closeParty();
  }

  private abandonRound(): void {
    this.endHold = false;
    this.clearProgressTimer();
    this.relay.reset();
    this.roundPlayers = [];
    this.submitted.clear();
    this.progress.clear();
  }

  private closeParty(): void {
    if (this.lastStandings.length > 0) this.startFinale();
    else this.backToLobby(); // nothing was scored: there is no winner to crown
  }

  private startFinale(): void {
    this.beat = {
      kind: 'finale',
      standings: this.lastStandings,
      awards: finaleAwards({
        standings: this.lastStandings,
        joinOrder: this.players.map((p) => p.id),
        winnersByRound: this.winnersByRound,
      }),
      startedAt: this.deps.now(),
    };
    this.afterBeatChange(null);
  }

  private currentSetup(): PartySetup {
    return this.setup ?? { games: [], rounds: PARTY_LENGTH }; // nothing is picked until the host picks it
  }

  // The games of the next party. From the room's setup, or from the unparked games of `pack` when the
  // start names one; a named pack these players cannot play falls back to the default pack.
  private pickPlaylist(pack?: string): string[] {
    if (!pack) return this.draw(this.currentSetup());
    const from = (p: string): string[] => {
      const s = setupOf([p]);
      return this.draw({ ...s, games: s.games.filter((id) => !MINIGAMES[id]!.parked) });
    };
    const list = from(pack);
    return list.length > 0 ? list : from(DEFAULT_PACK);
  }

  // As many games as the setup has rounds, drawn with deps.random() from its games that the connected
  // players are enough for; empty if there are none. Games of the previous party come after the others.
  // When there are more rounds than games, those played least in this party come round again, never one
  // twice in a row if there is a choice. Every pack in the setup gets a round if there are enough: the
  // last rounds are kept for packs not drawn yet, so one with a single game is not lost among many.
  private draw(setup: PartySetup): string[] {
    const connected = this.players.filter((p) => p.connId).length;
    const eligible = setup.games.filter((id) => MINIGAMES[id]!.minPlayers <= connected);
    if (eligible.length === 0) return [];
    const picked: string[] = [];
    while (picked.length < setup.rounds) {
      const drawn = new Set(picked.map(packOf));
      const waiting = eligible.filter((id) => !drawn.has(packOf(id)));
      const reserved = waiting.length > 0 && setup.rounds - picked.length <= new Set(waiting.map(packOf)).size;
      const from = reserved ? waiting : eligible;
      const times = (id: string): number => picked.filter((p) => p === id).length;
      const free = from.length > 1 ? from.filter((id) => id !== picked[picked.length - 1]) : from;
      const least = Math.min(...free.map(times));
      const next = free.filter((id) => times(id) === least);
      const fresh = next.filter((id) => !this.previousPlaylist.includes(id));
      const pool = fresh.length > 0 ? fresh : next;
      picked.push(pool[Math.floor(this.deps.random() * pool.length)]!);
    }
    return picked;
  }

  private backToLobby(): void {
    this.previousPlaylist = this.playlist;
    this.playlist = [];
    for (const p of this.players) p.score = 0;
    this.players = this.players.filter((p) => p.connId);
    this.winnersByRound = [];
    this.lastStandings = [];
    this.beat = { kind: 'lobby' };
    this.afterBeatChange(null);
  }

  private afterBeatChange(nextInMs: number | null, next?: () => void): void {
    this.clearBeatTimer();
    if (nextInMs !== null && next) {
      this.beatNext = next;
      this.beatTimer = this.deps.setTimer(() => {
        this.beatTimer = this.beatNext = null;
        next();
      }, nextInMs);
    }
    this.broadcastState();
  }

  // ---- progress throttle -------------------------------------------------

  private scheduleProgressBroadcast(): void {
    if (this.progressTimer) return;
    const wait = this.lastProgressSentAt + PROGRESS_BROADCAST_MS - this.deps.now();
    if (wait <= 0) {
      this.flushProgress();
      return;
    }
    this.progressTimer = this.deps.setTimer(() => {
      this.progressTimer = null;
      this.flushProgress();
    }, wait);
  }

  private flushProgress(): void {
    if (!this.progressDirty || this.beat.kind !== 'live') return;
    this.progressDirty = false;
    this.lastProgressSentAt = this.deps.now();
    this.sendToStages({ type: 'progress', round: this.beat.round, values: Object.fromEntries(this.progress) });
  }

  // ---- helpers -----------------------------------------------------------

  private removeIfStillAway(playerId: string): void {
    const p = this.playerById(playerId);
    if (!p || p.connId || this.beat.kind !== 'lobby') return;
    this.players = this.players.filter((x) => x !== p);
    this.broadcastState();
  }

  private clearBeatTimer(): void {
    if (this.beatTimer) this.deps.clearTimer(this.beatTimer);
    this.beatTimer = this.beatNext = null;
  }

  private clearProgressTimer(): void {
    if (this.progressTimer) this.deps.clearTimer(this.progressTimer);
    this.progressTimer = null;
  }

  private clearRemoveTimer(p: Player): void {
    if (p.removeTimer) this.deps.clearTimer(p.removeTimer);
    p.removeTimer = null;
  }

  private playerById(id: string | null): Player | undefined {
    return id ? this.players.find((p) => p.id === id) : undefined;
  }

  private hostId(): string | null {
    return this.players.find((p) => p.connId)?.id ?? null;
  }

  private isHost(p: Player): boolean {
    return this.hostId() === p.id;
  }

  private totals(): { playerId: string; score: number }[] {
    return this.players.map((p) => ({ playerId: p.id, score: p.score }));
  }

  private uniqueName(name: string, self: Player | null): string {
    const taken = new Set(this.players.filter((p) => p !== self).map((p) => p.name));
    if (!taken.has(name)) return name;
    for (let n = 2; ; n++) {
      // Keep the suffix inside the length limit by trimming the base name.
      const suffix = ` ${n}`;
      const candidate = name.slice(0, MAX_NAME_LENGTH - suffix.length).trimEnd() + suffix;
      if (!taken.has(candidate)) return candidate;
    }
  }

  private freeColour(): string {
    const used = new Set(this.players.map((p) => p.colour));
    return PLAYER_COLOURS.find((c) => !used.has(c)) ?? PLAYER_COLOURS[0]!;
  }

  private state(): RoomState {
    const host = this.hostId();
    const players: PlayerInfo[] = this.players.map((p) => ({
      id: p.id,
      name: p.name,
      colour: p.colour,
      isHost: p.id === host,
      connected: p.connId !== null,
      score: p.score,
      character: p.character,
    }));
    return {
      code: this.deps.code,
      players,
      playlist: this.playlist,
      setup: this.currentSetup(),
      beat: this.beat,
      roundPlayers: this.roundPlayers,
      submitted: [...this.submitted.keys()],
    };
  }

  private broadcastState(): void {
    const msg: ServerMessage = { type: 'state', state: this.state() };
    for (const [id, conn] of this.conns) if (conn.role) this.deps.send(id, msg);
    this.saveIfChanged();
  }

  // Everything a snapshot holds changes only on the way to a state broadcast. Most broadcasts (a result
  // is in, a phone dropped) change none of it, and a write to storage is not free.
  private saveIfChanged(): void {
    if (!this.deps.save) return;
    const snapshot = this.snapshot();
    const json = JSON.stringify(snapshot);
    if (json === this.lastSaved) return;
    this.lastSaved = json;
    this.deps.save(snapshot);
  }

  private sendToStages(msg: ServerMessage): void {
    for (const [id, conn] of this.conns) if (conn.role === 'stage') this.deps.send(id, msg);
  }
}

// Control and format characters (zero-width spaces, bidi overrides) are removed, so a name cannot
// pass for another player's or turn the text around it backwards.
function cleanName(raw: string): string {
  return raw.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH).trim();
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function parsePlaylist(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_PLAYLIST_LENGTH) {
    throw new BadMessage(`Playlist must have 1 to ${MAX_PLAYLIST_LENGTH} games.`);
  }
  for (const id of raw) {
    if (typeof id !== 'string' || !Object.hasOwn(MINIGAMES, id)) throw new BadMessage('Unknown game in playlist.');
  }
  return raw as string[];
}

function parseSetup(raw: unknown): PartySetup {
  const m = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const { games, rounds } = m;
  if (!Array.isArray(games) || !games.every((id) => typeof id === 'string' && Object.hasOwn(MINIGAMES, id))) {
    throw new BadMessage('Unknown game in setup.');
  }
  if (!Number.isInteger(rounds) || (rounds as number) < 1 || (rounds as number) > MAX_PLAYLIST_LENGTH) {
    throw new BadMessage(`Setup must have 1 to ${MAX_PLAYLIST_LENGTH} rounds.`);
  }
  return { games: inOrder(games as string[]), rounds: rounds as number };
}

function parseMessage(raw: string): ClientMessage {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new BadMessage('Invalid JSON.');
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new BadMessage('Expected an object.');
  const m = data as Record<string, unknown>;
  switch (m.type) {
    case 'hello':
      if (m.role === 'stage') return { type: 'hello', role: 'stage' };
      if (m.role === 'player' && typeof m.name === 'string' && typeof m.token === 'string') {
        if (m.character !== undefined && typeof m.character !== 'string') throw new BadMessage('Bad hello.');
        return { type: 'hello', role: 'player', name: m.name, token: m.token, ...(m.character !== undefined ? { character: m.character } : {}) };
      }
      throw new BadMessage('Bad hello.');
    case 'sync':
      if (isNum(m.t0)) return { type: 'sync', t0: m.t0 };
      throw new BadMessage('Bad sync.');
    case 'setup':
      return { type: 'setup', setup: parseSetup(m.setup) };
    case 'start':
      if (m.pack !== undefined && (typeof m.pack !== 'string' || !packs().includes(m.pack))) throw new BadMessage('Unknown pack.');
      return {
        type: 'start',
        ...(m.playlist !== undefined ? { playlist: parsePlaylist(m.playlist) } : {}),
        ...(m.pack !== undefined ? { pack: m.pack as string } : {}),
      };
    case 'character':
      if (typeof m.character === 'string') return { type: 'character', character: m.character };
      throw new BadMessage('Bad character.');
    case 'skip':
      if (isNum(m.round)) return { type: 'skip', round: m.round };
      throw new BadMessage('Bad skip.');
    case 'emote':
    case 'end':
    case 'again':
      return { type: m.type };
    case 'progress':
      if (isNum(m.round) && isNum(m.value)) return { type: 'progress', round: m.round, value: m.value };
      throw new BadMessage('Bad progress.');
    case 'result':
      if (isNum(m.round) && isNum(m.score)) return { type: 'result', round: m.round, score: m.score };
      throw new BadMessage('Bad result.');
    case 'game':
      if (isNum(m.round) && 'data' in m && (m.volatile === undefined || typeof m.volatile === 'boolean')) {
        return { type: 'game', round: m.round, data: m.data, ...(m.volatile ? { volatile: true } : {}) };
      }
      throw new BadMessage('Bad game message.');
    default:
      throw new BadMessage('Unknown message type.');
  }
}

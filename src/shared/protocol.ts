// Wire protocol shared by the room server, the phone client and the stage.
// All times are server epoch milliseconds.

export type Role = 'player' | 'stage';

export interface PlayerInfo {
  id: string;         // stable for the room's lifetime
  name: string;
  colour: string;     // hex colour assigned by the server from PLAYER_COLOURS
  isHost: boolean;    // host = first connected player in join order
  connected: boolean;
  score: number;      // total placement points so far
  character: string;  // a CharacterId (src/shared/characters.ts), unique in the room
}

export interface RoundResult {
  playerId: string;
  score: number | null; // null = no result submitted
  place: number;        // 1-based; ties share a place; no-result players share last place
  points: number;       // placement points awarded this round
}

export interface Standing {
  playerId: string;
  score: number;                // total points
  rank: number;                 // 1-based; ties share a rank
  previousRank: number | null;  // rank before this round; null after the first round
}

export interface Award {
  id: string;       // e.g. 'biggest-climber'
  title: string;    // e.g. 'Biggest climber'
  playerId: string;
  detail: string;   // e.g. 'Up 3 places'
}

export type Beat =
  | { kind: 'lobby' }
  | { kind: 'intro'; round: number; totalRounds: number; game: string; startedAt: number; endsAt: number }
  | { kind: 'countdown'; round: number; totalRounds: number; game: string; seed: number; startedAt: number; goAt: number; durationMs: number }
  | { kind: 'live'; round: number; totalRounds: number; game: string; seed: number; goAt: number; durationMs: number; endsAt: number }
  | { kind: 'reveal'; round: number; totalRounds: number; game: string; results: RoundResult[]; startedAt: number; endsAt: number }
  | { kind: 'standings'; round: number; totalRounds: number; standings: Standing[]; awards: Award[]; isFinal: boolean; startedAt: number; endsAt: number }
  | { kind: 'finale'; standings: Standing[]; awards: Award[]; startedAt: number };

// What the host has chosen to play (docs/flow.md). Kept for the room's life, whoever is host.
export interface PartySetup {
  games: string[];  // the games a party is drawn from, in MINIGAMES order; may be empty while the host is choosing
  rounds: number;   // 1..MAX_PLAYLIST_LENGTH
}

export interface RoomState {
  code: string;
  players: PlayerInfo[];  // in join order
  playlist: string[];     // minigame ids, in play order; empty in the lobby until a party starts
  setup: PartySetup;      // what the next party is drawn from
  beat: Beat;
  // During countdown/live: ids of the players taking part in this round
  // (those connected when the countdown began). Empty otherwise.
  roundPlayers: string[];
  // During live: ids of players whose result has arrived. Empty otherwise.
  submitted: string[];
}

// room-closed: the room shut itself after ROOM_IDLE_CLOSE_MS without anyone using it. Clients stop there:
// they neither reconnect nor make a new room by themselves.
export type ErrorCode = 'room-not-found' | 'room-full' | 'room-closed' | 'bad-message';

export type ClientMessage =
  | { type: 'hello'; role: 'stage' }
  // token: random id the phone keeps in localStorage, used to rejoin the same player slot
  // character: the phone's remembered choice; the server gives it if free
  | { type: 'hello'; role: 'player'; name: string; token: string; character?: string }
  | { type: 'character'; character: string }            // player, lobby only; ignored if unknown or taken
  | { type: 'sync'; t0: number }
  | { type: 'setup'; setup: PartySetup }                // host only, lobby only
  // host only, lobby only. Without the testing aids the server draws the party from the room's setup.
  // playlist: exactly these games (1..12 ids). pack: draw from this pack instead of the setup's games.
  | { type: 'start'; playlist?: string[]; pack?: string }
  | { type: 'emote' }                                   // player; rate-limited by the server
  | { type: 'progress'; round: number; value: number }  // 0..1 during live
  | { type: 'result'; round: number; score: number }
  | { type: 'skip'; round: number }                     // host only, intro to live of that round: drop the game, nobody scores
  | { type: 'end' }                                     // host only, during a party: to the finale, or the lobby if nothing was scored
  | { type: 'again' }                                   // host only, finale only: back to lobby, scores reset
  // Game channel, live only, round players only. data is any JSON value up to GAME_MAX_BYTES serialised.
  // volatile: goes to everyone but the sender and is not kept (positions).
  | { type: 'game'; round: number; data: unknown; volatile?: boolean };

// One message of the game channel as the server relays it. `at` is the
// server's receive time (epoch ms) and never goes backwards.
export interface GameItem {
  from: string;   // player id
  at: number;
  data: unknown;
}

export type ServerMessage =
  | { type: 'welcome'; role: Role; playerId: string | null; state: RoomState; serverNow: number }
  | { type: 'state'; state: RoomState }                 // full snapshot, sent to everyone on every change
  | { type: 'sync'; t0: number; t1: number }
  | { type: 'progress'; round: number; values: Record<string, number> } // stage only, at most 5 per second
  | { type: 'emote'; playerId: string }                 // stage only
  // Game channel batch, in arrival order: sent as soon as a normal message arrives (with any volatile
  // ones waiting), else GAME_FLUSH_MS after the first waiting volatile one; also the replay to a round
  // player or stage that connects during live (replay: true, all the round's normal messages so far;
  // a client that already has some of them skips those). Round players and stages only.
  | { type: 'game'; round: number; items: GameItem[]; replay?: true }
  | { type: 'error'; code: ErrorCode; message: string };

import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { CHARACTERS } from '../shared/characters';
import { MAX_NAME_LENGTH, MAX_PLAYERS, ROOM_CODE_LENGTH } from '../shared/constants';
import type { Beat, PlayerInfo, RoomState } from '../shared/protocol';
import { MINIGAMES, formatScore } from '../minigames/meta';
import type { RoundController, RoundView } from './round';
import { countdownLabel, movement, movementText, normaliseCode, ordinal, playlistFromSearch, pointsText, timeLeftFraction } from './logic';

type Send = (msg: { type: 'start'; playlist?: string[] } | { type: 'emote' } | { type: 'again' }) => void;

interface Ctx {
  state: RoomState;
  me: PlayerInfo | undefined;
  host: PlayerInfo | undefined;
  send: Send;
  serverNow: () => number;
  round: RoundController;
  view: RoundView;
  onLeave: () => void;
  onCharacter: (id: string) => void;
}

function Screen(props: { children: ComponentChildren; class?: string }) {
  return <main class={`screen ${props.class ?? ''}`}>{props.children}</main>;
}

export function Message(props: { title: string; text?: string; children?: ComponentChildren }) {
  return (
    <Screen class="center">
      <h1 class="big">{props.title}</h1>
      {props.text && <p class="lead">{props.text}</p>}
      {props.children}
    </Screen>
  );
}

export function JoinForm(props: {
  room: string | null;
  initialCode: string;
  initialName: string;
  error: string;
  onJoin: (code: string, name: string) => void;
  onChangeRoom: () => void;
}) {
  const [code, setCode] = useState(props.initialCode);
  const [name, setName] = useState(props.initialName);
  const [problem, setProblem] = useState('');
  const codeRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const roomCode = props.room ?? code;

  function submit(e: Event): void {
    e.preventDefault();
    if (roomCode.length !== ROOM_CODE_LENGTH) {
      setProblem(`Type the ${ROOM_CODE_LENGTH} letters from the TV`);
      codeRef.current?.focus();
    } else if (!name.trim()) {
      setProblem('Type your name so everyone knows who you are');
      nameRef.current?.focus();
    } else {
      setProblem('');
      props.onJoin(roomCode, name);
    }
  }

  const message = problem || props.error;
  return (
    <Screen class="center">
      <h1 class="big">Join the party</h1>
      <form class="form" onSubmit={submit}>
        {props.room ? (
          <div class="room-badge">
            Room <b>{props.room}</b>
            <button type="button" class="link" onClick={props.onChangeRoom}>Wrong room?</button>
          </div>
        ) : (
          <label>
            <span class="label">Room code from the TV</span>
            <input
              ref={codeRef}
              class="field code-field"
              name="code"
              value={code}
              maxLength={ROOM_CODE_LENGTH}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellcheck={false}
              placeholder="ABCD"
              onInput={(e) => setCode(normaliseCode((e.target as HTMLInputElement).value))}
            />
          </label>
        )}
        <label>
          <span class="label">Your name</span>
          <input
            ref={nameRef}
            class="field"
            name="name"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="nickname"
            autoCorrect="off"
            placeholder="Type your name"
            onInput={(e) => setName((e.target as HTMLInputElement).value)}
          />
        </label>
        {message && <p class="problem" role="alert">{message}</p>}
        <button type="submit" class="btn">Join</button>
      </form>
    </Screen>
  );
}

function PlayerChips(props: { players: PlayerInfo[]; meId: string | undefined }) {
  return (
    <ul class="chips">
      {props.players.map((p) => (
        <li key={p.id} class={`chip ${p.connected ? '' : 'away'}`}>
          <i style={{ background: p.colour }} />
          {p.name}
          {p.isHost && <small>host</small>}
        </li>
      ))}
    </ul>
  );
}

// ?playlist=a,b,c on the address is a testing aid; players never see it.
function startPlaylist(): string[] | undefined {
  try {
    return playlistFromSearch(location.search);
  } catch {
    return undefined;
  }
}

// Plain text picker: taken characters are marked and cannot be tapped.
function CharacterPicker(props: { players: PlayerInfo[]; me: PlayerInfo | undefined; onPick: (id: string) => void }) {
  return (
    <ul class="characters" aria-label="Pick your character">
      {CHARACTERS.map((c) => {
        const owner = props.players.find((p) => p.character === c.id);
        const mine = !!owner && owner.id === props.me?.id;
        const taken = !!owner && !mine;
        return (
          <li key={c.id}>
            <button
              type="button"
              class={`character ${mine ? 'mine' : ''} ${taken ? 'taken' : ''}`}
              aria-pressed={mine}
              disabled={taken}
              onClick={() => props.onPick(c.id)}
            >
              {c.name}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Lobby({ state, me, host, send, onLeave, onCharacter }: Ctx) {
  const [waved, setWaved] = useState(0);
  const isHost = !!me?.isHost;
  return (
    <Screen class="lobby">
      <header>
        <h1 class="big" style={{ color: me?.colour }}>You're in, {me?.name}!</h1>
        <p class="lead small">{state.players.length} of {MAX_PLAYERS} players in room {state.code}</p>
      </header>
      <PlayerChips players={state.players} meId={me?.id} />
      <CharacterPicker players={state.players} me={me} onPick={onCharacter} />
      <div class="actions">
        <button
          key={waved}
          class={`btn btn-alt ${waved ? 'wave' : ''}`}
          onClick={() => {
            setWaved((n) => n + 1);
            send({ type: 'emote' });
            try { navigator.vibrate?.(15); } catch { /* unsupported */ }
          }}
        >
          👋 Wave
        </button>
        {isHost ? (
          <button class="btn" onClick={() => send({ type: 'start', playlist: startPlaylist() })}>Start the game</button>
        ) : (
          <p class="lead">Waiting for {host?.name ?? 'the host'} to start</p>
        )}
        <button class="link" onClick={onLeave}>Leave</button>
      </div>
    </Screen>
  );
}

function Intro({ beat }: { beat: Extract<Beat, { kind: 'intro' }> }) {
  const meta = MINIGAMES[beat.game];
  return (
    <Screen class="center">
      <p class="eyebrow">Round {beat.round + 1} of {beat.totalRounds}</p>
      <div class="icon" aria-hidden="true">{meta?.icon ?? '🎮'}</div>
      <h1 class="big">{meta?.title ?? 'Next game'}</h1>
      <p class="lead">{meta?.instruction ?? 'Get ready!'}</p>
    </Screen>
  );
}

// Redraws every frame, but only touches the DOM through the ref.
function TimeBar({ beat, serverNow }: { beat: { goAt: number; durationMs: number }; serverNow: () => number }) {
  const fill = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const frame = (): void => {
      const left = timeLeftFraction(serverNow(), beat.goAt, beat.durationMs);
      if (fill.current) fill.current.style.transform = `scaleX(${left})`;
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [beat.goAt, beat.durationMs]);
  return (
    <div class="timebar" aria-hidden="true">
      <div class="timebar-fill" ref={fill} />
    </div>
  );
}

function CountdownOverlay({ goAt, serverNow }: { goAt: number; serverNow: () => number }) {
  const [label, setLabel] = useState<string | null>(() => countdownLabel(goAt, serverNow()));
  useEffect(() => {
    let raf = 0;
    const frame = (): void => {
      setLabel(countdownLabel(goAt, serverNow()));
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [goAt]);
  if (!label) return null;
  return (
    <div class="overlay countdown" aria-live="polite">
      <div class={`count ${label.length > 2 ? 'count-word' : ''}`} key={label}>{label}</div>
    </div>
  );
}

function GameBox({ round }: { round: RoundController }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    round.attach(ref.current);
    return () => round.attach(null);
  }, []);
  return <div class="game-box" ref={ref} />;
}

// A game that just ended shows its own ending (the OUT panel, the final total,
// the blow) for about the kit's afterglow before this card covers it. The
// result has already gone to the server by then. With no game on screen
// (joined late, reloaded) the card shows at once.
const DONE_DELAY_MS = 1200;

function DoneOverlay({ game, score, delayMs }: { game: string; score: number | null; delayMs: number }) {
  const [shown, setShown] = useState(delayMs <= 0);
  useEffect(() => {
    if (delayMs <= 0) return;
    const timer = setTimeout(() => setShown(true), delayMs);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <div class="overlay done">
      <div class="done-card">
        <div class="tick" aria-hidden="true">✔</div>
        <h1 class="big">Done!</h1>
        {score !== null && <p class="score">{formatScore(game, score)}</p>}
        <p class="lead">Look at the TV</p>
      </div>
    </div>
  );
}

function Round({ beat, ctx }: { beat: Extract<Beat, { kind: 'countdown' | 'live' }>; ctx: Ctx }) {
  const { view, state, me } = ctx;
  if (!me || !state.roundPlayers.includes(me.id)) {
    return (
      <Message title="You're in from the next round" text="Watch the TV" />
    );
  }
  return (
    <div class="round">
      <TimeBar beat={beat} serverNow={ctx.serverNow} />
      {view.mode === 'game' && <GameBox key={`${beat.round}:${beat.goAt}`} round={ctx.round} />}
      {view.mode === 'game' && view.phase !== 'done' && <CountdownOverlay goAt={beat.goAt} serverNow={ctx.serverNow} />}
      {view.mode === 'game' && view.phase === 'loading' && !view.failed && <div class="overlay"><p class="lead">Loading…</p></div>}
      {view.mode === 'game' && view.failed && <div class="overlay"><p class="lead">Having trouble loading the game…</p></div>}
      {view.phase === 'done' && view.mode !== 'none' && (
        <DoneOverlay key={`${beat.round}:${beat.goAt}`} game={beat.game} score={view.score} delayMs={view.mode === 'game' ? DONE_DELAY_MS : 0} />
      )}
    </div>
  );
}

function Reveal({ beat, ctx }: { beat: Extract<Beat, { kind: 'reveal' }>; ctx: Ctx }) {
  const mine = beat.results.find((r) => r.playerId === ctx.me?.id);
  const score = mine?.score ?? null;
  return (
    <Screen class="center">
      <p class="eyebrow">Round {beat.round + 1} of {beat.totalRounds}</p>
      {score !== null ? (
        <>
          <p class="lead">Your score</p>
          <p class="score huge">{formatScore(beat.game, score)}</p>
        </>
      ) : (
        <h1 class="big">{mine ? 'No score this time' : 'You sat this one out'}</h1>
      )}
      <p class="lead">Watch the TV for the results</p>
    </Screen>
  );
}

function Standings({ beat, ctx }: { beat: Extract<Beat, { kind: 'standings' }>; ctx: Ctx }) {
  const mine = beat.standings.find((s) => s.playerId === ctx.me?.id);
  const awards = beat.awards.filter((a) => a.playerId === ctx.me?.id);
  if (!mine) {
    return <Message title="You're in from the next round" text="Watch the TV" />;
  }
  const move = movement(mine);
  return (
    <Screen class="center">
      <p class="eyebrow">After round {beat.round + 1} of {beat.totalRounds}</p>
      <h1 class="big" style={{ color: ctx.me?.colour }}>You're {ordinal(mine.rank)}</h1>
      <p class="score">{pointsText(mine.score)}</p>
      {move.direction !== 'new' && <p class={`move move-${move.direction}`}>{movementText(move)}</p>}
      {awards.map((a) => (
        <div class="award" key={a.id}>
          <span aria-hidden="true">🏆</span>
          <div><b>{a.title}</b><small>{a.detail}</small></div>
        </div>
      ))}
    </Screen>
  );
}

function Finale({ beat, ctx }: { beat: Extract<Beat, { kind: 'finale' }>; ctx: Ctx }) {
  const mine = beat.standings.find((s) => s.playerId === ctx.me?.id);
  const awards = beat.awards.filter((a) => a.playerId === ctx.me?.id);
  const isHost = !!ctx.me?.isHost;
  return (
    <Screen class="center">
      {mine ? (
        <>
          <div class="icon" aria-hidden="true">{mine.rank === 1 ? '🏆' : '🎉'}</div>
          <h1 class="big" style={{ color: ctx.me?.colour }}>
            {mine.rank === 1 ? 'Champion!' : `You finished ${ordinal(mine.rank)}`}
          </h1>
          <p class="score">{pointsText(mine.score)}</p>
        </>
      ) : (
        <h1 class="big">That's the game!</h1>
      )}
      {awards.map((a) => (
        <div class="award" key={a.id}>
          <span aria-hidden="true">🏆</span>
          <div><b>{a.title}</b><small>{a.detail}</small></div>
        </div>
      ))}
      {isHost ? (
        <button class="btn" onClick={() => ctx.send({ type: 'again' })}>Play again</button>
      ) : (
        <p class="lead">Waiting for {ctx.host?.name ?? 'the host'} to play again</p>
      )}
    </Screen>
  );
}

export function RoomScreen(ctx: Ctx) {
  const beat = ctx.state.beat;
  switch (beat.kind) {
    case 'lobby': return <Lobby {...ctx} />;
    case 'intro': return <Intro beat={beat} />;
    case 'countdown':
    case 'live': return <Round beat={beat} ctx={ctx} />;
    case 'reveal': return <Reveal beat={beat} ctx={ctx} />;
    case 'standings': return <Standings beat={beat} ctx={ctx} />;
    case 'finale': return <Finale beat={beat} ctx={ctx} />;
  }
}

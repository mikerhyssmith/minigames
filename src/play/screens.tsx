import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { CHARACTERS, CHARACTER_PAGES, characterPage, isCharacterId, type CharacterId } from '../shared/characters';
import { MAX_NAME_LENGTH, MAX_PLAYERS, ROOM_CODE_LENGTH, ROUND_CHOICES } from '../shared/constants';
import type { Award, Beat, PartySetup, PlayerInfo, RoomState, Standing } from '../shared/protocol';
import { MINIGAMES, formatScore, goWordOf } from '../minigames/meta';
import { describeSetup, inOrder, menuPacks, packGames, packTitle, sameSetup, setupMinutes, setupOf, setupProblem } from '../minigames/setup';
import { PAL, animLength, drawHead, inkOn, teamRamp, textWidth } from '../minigames/pixel';
import { CharacterSprite } from '../ui/character';
import { GestureHint } from '../ui/gesture';
import { PixelText } from '../ui/pixel-text';
import type { RoundController, RoundView } from './round';
import { countdownLabel, countdownSpot, type CountdownSpot, movement, movementText, normaliseCode, ordinal, packsFromSearch, playlistFromSearch, pointsText, timeLeftFraction } from './logic';
import { SHELL_W, usePx } from './px';

type Send = (msg: { type: 'start'; playlist?: string[] } | { type: 'setup'; setup: PartySetup } | { type: 'emote' } | { type: 'skip'; round: number } | { type: 'end' } | { type: 'again' }) => void;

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

// ---- small pieces -------------------------------------------------------

const AVAIL = SHELL_W - 8; // art px of text width inside a screen

function fitScale(text: string, max: number, avail = AVAIL): number {
  for (let s = max; s > 1; s--) if (textWidth(text, s) <= avail) return s;
  return 1;
}

// One line of text at the largest whole scale (up to `max`) that fits.
function Fit(p: { text: string; max?: number; avail?: number; colour?: string; shadow?: boolean; class?: string }) {
  return <PixelText text={p.text} scale={fitScale(p.text, p.max ?? 2, p.avail)} colour={p.colour} shadow={p.shadow} class={p.class} />;
}

function wrap(text: string, scale: number, avail: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, scale) > avail) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// Text that may need more than one line. Never used for text a test reads as one string.
function Lines(p: { text: string; scale?: number; avail?: number; colour?: string; shadow?: boolean; class?: string }) {
  const scale = p.scale ?? 1;
  return (
    <div class={`lines ${p.class ?? ''}`}>
      {wrap(p.text, scale, p.avail ?? AVAIL).map((l, i) => (
        <PixelText key={i} text={l} scale={scale} colour={p.colour ?? PAL.mist} shadow={p.shadow} />
      ))}
    </div>
  );
}

function clip(text: string, maxPx: number): string {
  let out = text;
  while (out.length > 1 && textWidth(out) > maxPx) out = out.slice(0, -1);
  return out;
}

// A stable clock for the sprites, whatever function the parent passes.
function useStableNow(fn: () => number): () => number {
  const ref = useRef(fn);
  ref.current = fn;
  return useCallback(() => ref.current(), []);
}

// The 7-letter grid cells hold 42 px of text; one name is longer.
const CELL_NAME: Record<string, string> = { sprinter: 'Sprint' };

function charOf(p: PlayerInfo | undefined): CharacterId {
  return p && isCharacterId(p.character) ? p.character : CHARACTERS[0].id;
}

function Head(p: { player: PlayerInfo }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, 16, 16);
    drawHead(c, 3, 3, { character: charOf(p.player), colour: p.player.colour });
  }, [p.player.character, p.player.colour]);
  return <canvas ref={ref} class="head" width={16} height={16} aria-hidden="true" />;
}

function Hero(p: { player: PlayerInfo | undefined; anim?: 'idle' | 'rest' | 'cheer' | 'slump' | 'wave'; startAt?: number; now: () => number; size?: 1 | 2 }) {
  const size = p.size ?? 2;
  if (!p.player) return null;
  return (
    <span class={`sprite sp${size}`}>
      <CharacterSprite character={charOf(p.player)} colour={p.player.colour} anim={p.anim ?? 'idle'} startAt={p.startAt} now={p.now} scale={size} />
    </span>
  );
}

function NameTag(p: { name: string; colour: string; max?: number }) {
  const ramp = teamRamp(p.colour);
  return (
    <span class="nametag" style={`background:${ramp.dark};box-shadow:inset 0 calc(var(--px) * -1) 0 0 ${ramp.mid}`}>
      <PixelText text={clip(p.name, p.max ?? 100)} />
    </span>
  );
}

function Tag(p: { text: string; colour: string }) {
  return (
    <span class="tag" style={`background:${p.colour}`}>
      <PixelText text={p.text} colour={inkOn(p.colour)} />
    </span>
  );
}

function Button(p: { label: string; main?: boolean; small?: boolean; disabled?: boolean; onClick: () => void; class?: string }) {
  return (
    <button type="button" class={`btn panel ${p.main ? 'main' : ''} ${p.small ? 'small' : ''} ${p.class ?? ''}`} disabled={p.disabled} onClick={p.onClick}>
      <PixelText text={p.label} colour={p.disabled ? PAL.mist : p.main ? PAL.ink : PAL.white} />
    </button>
  );
}

function Mid(props: { children: ComponentChildren; class?: string }) {
  return <div class={`mid ${props.class ?? ''}`}>{props.children}</div>;
}

function Screen(props: { children: ComponentChildren; class?: string }) {
  return <main class={`screen ${props.class ?? ''}`}>{props.children}</main>;
}

export function Message(props: { title: string; text?: string; children?: ComponentChildren }) {
  return (
    <Screen class="center">
      <Lines text={props.title} scale={2} colour={PAL.white} shadow />
      {props.text && <Lines text={props.text} />}
      {props.children}
    </Screen>
  );
}

// ---- join ---------------------------------------------------------------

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
      <Fit text="Pixel Party" max={2} colour={PAL.yellow} shadow />
      <form class="form" onSubmit={submit}>
        {props.room ? (
          <div class="room-badge">
            <PixelText text="Room" colour={PAL.mist} />
            <PixelText text={props.room} scale={3} colour={PAL.yellow} shadow />
            <Button small label="Wrong room?" onClick={props.onChangeRoom} />
          </div>
        ) : (
          <label>
            <span class="label"><PixelText text="Room code from the TV" colour={PAL.mist} /></span>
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
          <span class="label"><PixelText text="Your name" colour={PAL.mist} /></span>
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
        {message && (
          <div class="problem" role="alert">
            <Lines text={message} colour={PAL.white} avail={AVAIL - 12} shadow />
          </div>
        )}
        <button type="submit" class="btn panel main">
          <PixelText text="Join" scale={2} colour={PAL.ink} />
        </button>
      </form>
      {!props.room && window.innerWidth >= 700 && (
        <Button small label="Use this as the big screen" onClick={() => location.assign(import.meta.env.DEV ? '/stage.html' : '/stage')} />
      )}
    </Screen>
  );
}

// ---- lobby --------------------------------------------------------------

function namedPacks(): string[] {
  try {
    return packsFromSearch(location.search);
  } catch {
    return [];
  }
}

// ?playlist=a,b,c on the address is a testing aid; players never see it.
function startPlaylist(): string[] | undefined {
  try {
    return playlistFromSearch(location.search);
  } catch {
    return undefined;
  }
}

// Twelve characters at a time, each passing the time in its own way: the athletes on one page, the animals on the other, which opens on
// the page your character is on. A taken one is a ghost with its taker's name; yours wears your colour.
// The room state decides who has what: a tap only asks.
function CharacterPicker(props: { rowGap: number; players: PlayerInfo[]; me: PlayerInfo | undefined; now: () => number; onPick: (id: string) => void }) {
  const mineColour = props.me?.colour ?? PAL.blue;
  const [page, setPage] = useState(() => characterPage(props.me?.character));
  return (
    <div class="picker">
    <div class="row pages" role="tablist">
      {CHARACTER_PAGES.map((p, i) => (
        <button key={p.title} type="button" role="tab" class={`btn panel page ${i === page ? 'main' : ''}`} aria-selected={i === page} onClick={() => setPage(i)}>
          <PixelText text={p.title} colour={i === page ? PAL.ink : PAL.white} />
        </button>
      ))}
    </div>
    <ul class="characters" aria-label="Pick your character" style={`row-gap:calc(var(--px) * ${props.rowGap})`}>
      {CHARACTER_PAGES[page]!.characters.map((c) => {
        const owner = props.players.find((p) => p.character === c.id);
        const mine = !!owner && owner.id === props.me?.id;
        const taken = !!owner && !mine;
        const ramp = teamRamp(owner?.colour ?? mineColour);
        const look = mine
          ? `--face:${ramp.dark};--hi:${ramp.light};--lo:${ramp.mid};--line:${PAL.ink}`
          : taken
            ? `--face:${PAL.night};--hi:${PAL.navy};--lo:${PAL.navy}`
            : '';
        return (
          <li key={c.id}>
            <button
              type="button"
              class={`character panel ${mine ? 'mine' : ''} ${taken ? 'taken' : ''}`}
              style={look}
              aria-pressed={mine}
              aria-label={`${c.name}, ${c.sport}${taken ? `, taken by ${owner.name}` : ''}`}
              disabled={taken}
              onClick={() => props.onPick(c.id)}
            >
              <span class="sprite sp1">
                <CharacterSprite character={c.id} colour={owner?.colour ?? mineColour} anim="rest" now={props.now} scale={1} ghost={taken} label={c.name} />
              </span>
              <PixelText text={CELL_NAME[c.id] ?? c.name} colour={taken ? PAL.lavender : PAL.white} />
              {taken && (
                <span class="taker"><Tag text={clip(owner.name, 35)} colour={owner.colour} /></span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
    </div>
  );
}

// The host's choice of games as their phone shows it: a tap shows at once, and the server's copy takes
// over when it agrees. `start` sends the choice again first, in case a tap was lost on the way.
function useSetup(state: RoomState, isHost: boolean, send: Send) {
  const [draft, setDraft] = useState<PartySetup | null>(null);
  const setup = (isHost && draft) || state.setup;
  const choose = (next: PartySetup): void => {
    setDraft(next);
    send({ type: 'setup', setup: next });
  };
  useEffect(() => {
    if (draft && (!isHost || sameSetup(draft, state.setup))) setDraft(null);
  }, [draft, isHost, state.setup]);
  // Packs named on the address (a testing aid) start switched on, unless the host has already chosen something.
  useEffect(() => {
    const named = namedPacks();
    if (isHost && named.length > 0 && state.setup.games.length === 0) choose(setupOf(named));
  }, [isHost]);
  const start = (): void => {
    if (draft) send({ type: 'setup', setup: draft });
    send({ type: 'start', playlist: startPlaylist() });
  };
  return { setup, choose, start };
}

function StartButton(p: { setup: PartySetup; players: number; onStart: () => void }) {
  const problem = startPlaylist() ? '' : setupProblem(p.setup, p.players);
  return <Button main label={problem || 'Start the game'} disabled={problem !== ''} onClick={p.onStart} />;
}

function Check({ on }: { on: 'all' | 'some' | 'none' }) {
  return (
    <span class={`check ${on}`}>
      {on !== 'none' && <PixelText text={on === 'all' ? '✓' : '-'} colour={PAL.ink} />}
    </span>
  );
}

// The host's menu: how many rounds, which packs, which games (docs/flow.md). With `onLeave` it is the
// host's first screen, which leads on to the characters; without it, a change made from the lobby.
function PartyMenu(props: { setup: PartySetup; players: number; onChange: (s: PartySetup) => void; onDone: () => void; onStart: () => void; onLeave?: () => void }) {
  const { setup, onChange } = props;
  // Fixed while the menu is open, so a pack switched off does not vanish from under the thumb.
  const [packs] = useState(() => menuPacks(setup, namedPacks()));
  const minutes = setupMinutes(setup, props.players);
  const [open, setOpen] = useState(packs.length === 1 ? packs[0] : '');
  const set = (ids: string[], on: boolean): void =>
    onChange({ ...setup, games: inOrder(on ? [...setup.games, ...ids] : setup.games.filter((id) => !ids.includes(id))) });
  return (
    <Screen class="party">
      <PixelText text="Choose games" scale={2} colour={PAL.yellow} shadow />
      <div class="party-rounds">
        <div class="party-line">
          <PixelText text="Rounds" colour={PAL.mist} />
          <PixelText class="party-time" text={minutes > 0 ? `Up to ${minutes} min` : ''} colour={PAL.mist} />
        </div>
        <div class="row">
          {ROUND_CHOICES.map((n) => {
            const on = setup.rounds === n;
            return (
              <button key={n} type="button" class={`btn panel round-choice ${on ? 'main' : ''}`} aria-pressed={on} aria-label={`${n} rounds`} onClick={() => onChange({ ...setup, rounds: n })}>
                <PixelText text={String(n)} scale={2} colour={on ? PAL.ink : PAL.white} />
              </button>
            );
          })}
        </div>
      </div>
      <div class="party-packs">
        {packs.map((pack) => {
          const games = packGames(pack);
          const inIt = games.filter((id) => setup.games.includes(id)).length;
          const on = inIt === 0 ? 'none' : inIt === games.length ? 'all' : 'some';
          const need = Math.min(...games.map((id) => MINIGAMES[id]!.minPlayers));
          const shown = open === pack;
          return (
            <section key={pack}>
              <div class="pack">
                <button type="button" class="pack-main panel raised" role="checkbox" aria-checked={on === 'some' ? 'mixed' : on === 'all'} aria-label={packTitle(pack)} onClick={() => set(games, on !== 'all')}>
                  <Check on={on} />
                  <span class="grow"><PixelText text={clip(packTitle(pack), 72)} colour={on === 'none' ? PAL.lavender : PAL.white} /></span>
                  <PixelText text={need > props.players ? `${need}+ players` : `${inIt}/${games.length}`} colour={need > props.players ? PAL.pink : PAL.yellow} />
                </button>
                <button type="button" class="btn panel pack-open" aria-expanded={shown} aria-label={`${packTitle(pack)} games`} onClick={() => setOpen(shown ? '' : pack)}>
                  <PixelText text={shown ? '-' : '+'} />
                </button>
              </div>
              {shown && (
                <ul class="pack-games">
                  {games.map((id) => {
                    const meta = MINIGAMES[id]!;
                    const picked = setup.games.includes(id);
                    return (
                      <li key={id}>
                        <button type="button" class="game-row" role="checkbox" aria-checked={picked} aria-label={meta.title} onClick={() => set([id], !picked)}>
                          <Check on={picked ? 'all' : 'none'} />
                          <span class="grow"><PixelText text={meta.title} colour={picked ? PAL.white : PAL.lavender} /></span>
                          {meta.minPlayers > props.players && <PixelText text={`${meta.minPlayers}+ players`} colour={PAL.pink} />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      <div class="row">
        {props.onLeave ? (
          <>
            <Button label="Leave" onClick={props.onLeave} />
            <Button main label={setup.games.length > 0 ? 'Next' : 'Pick a game'} disabled={setup.games.length === 0} onClick={props.onDone} />
          </>
        ) : (
          <>
            <Button label="Done" disabled={setup.games.length === 0} onClick={props.onDone} />
            <StartButton setup={setup} players={props.players} onStart={props.onStart} />
          </>
        )}
      </div>
    </Screen>
  );
}

function Lobby({ state, me, host, send, onLeave, onCharacter, serverNow }: Ctx) {
  const now = useStableNow(serverNow);
  const [wave, setWave] = useState<number | null>(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const isHost = !!me?.isHost;
  const { setup, choose, start } = useSetup(state, isHost, send);
  const [menu, setMenu] = useState<'' | 'first' | 'change'>('');
  const players = state.players.filter((p) => p.connected).length;
  const { artH } = usePx();
  const rowGap = artH >= 400 ? 8 : artH >= 360 ? 5 : 2;
  const info = CHARACTERS.find((c) => c.id === me?.character);
  const chosen = setup.games.length > 0 || !!startPlaylist();
  const hostName = host?.name ?? 'the host';
  // The host chooses the games before anything else, characters included. The menu stays until they tap
  // Next, not just until the first game is ticked. A player who becomes host with nothing chosen gets it too.
  const mustChoose = isHost && !chosen;
  useEffect(() => {
    if (mustChoose) setMenu('first');
  }, [mustChoose]);

  function doWave(): void {
    setWave(now());
    send({ type: 'emote' });
    try { navigator.vibrate?.(15); } catch { /* unsupported */ }
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setWave(null), animLength('wave', charOf(me)) + 100);
  }

  if (isHost && (menu || mustChoose)) {
    const first = menu !== 'change';
    return <PartyMenu setup={setup} players={players} onChange={choose} onDone={() => setMenu('')} onStart={start} onLeave={first ? onLeave : undefined} />;
  }
  return (
    <Screen class="lobby spread">
      <header class="me">
        <Hero player={me} anim={wave === null ? 'rest' : 'wave'} startAt={wave ?? 0} now={now} />
        <div class="me-info">
          {me && <NameTag name={me.name} colour={me.colour} max={96} />}
          <Fit text={info?.name ?? ''} max={2} avail={100} colour={PAL.white} shadow />
          <PixelText text={info?.sport ?? ''} colour={PAL.mist} />
          <PixelText text={`Room ${state.code}  ${state.players.length}/${MAX_PLAYERS}`} colour={PAL.yellow} />
          {isHost && <Tag text="HOST" colour={PAL.teal} />}
        </div>
      </header>
      <CharacterPicker rowGap={rowGap} players={state.players} me={me} now={now} onPick={onCharacter} />
      <div class="actions">
        <div class="row">
          <Button label="Wave" onClick={doWave} />
          {isHost && <StartButton setup={setup} players={players} onStart={start} />}
        </div>
        {!isHost && chosen && <PixelText class="lobby-setup" text={describeSetup(setup, 28)} colour={PAL.yellow} />}
        {!isHost && <Lines text={chosen ? `Waiting for ${hostName} to start` : `${hostName} is choosing the games`} />}
        <div class="row lobby-foot">
          {isHost && <Button class="choose" label={`${startPlaylist() ? 'Test playlist' : describeSetup(setup, 18)} →`} onClick={() => setMenu('change')} />}
          <Button small={!isHost} class="leave" label="Leave" onClick={onLeave} />
        </div>
      </div>
    </Screen>
  );
}

// ---- intro --------------------------------------------------------------

function Intro({ beat, serverNow }: { beat: Extract<Beat, { kind: 'intro' }>; serverNow: () => number }) {
  const meta = MINIGAMES[beat.game];
  const now = useStableNow(serverNow);
  const { artH } = usePx();
  const hintScale = artH >= 250 ? 2 : 1;
  return (
    <Screen class="spread">
      <PixelText class="eyebrow" text={`Round ${beat.round + 1} of ${beat.totalRounds}`} colour={PAL.yellow} />
      <Mid>
        <Lines text={meta?.title ?? 'Next game'} scale={2} colour={PAL.white} shadow />
        <Lines text={meta?.instruction ?? 'Get ready!'} colour={PAL.mist} />
        {meta?.gesture && <GestureHint gesture={meta.gesture} scale={hintScale} now={now} />}
      </Mid>
      <span class="spacer" />
    </Screen>
  );
}

// ---- rounds -------------------------------------------------------------

// Redraws every frame, but only touches the DOM when a whole art px changes.
const BAR_PX = SHELL_W - 4;
function TimeBar({ beat, serverNow }: { beat: { goAt: number; durationMs: number }; serverNow: () => number }) {
  const fill = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let shown = -1;
    const frame = (): void => {
      const n = Math.floor(timeLeftFraction(serverNow(), beat.goAt, beat.durationMs) * BAR_PX);
      if (n !== shown && fill.current) {
        shown = n;
        fill.current.style.width = `calc(var(--px) * ${n})`;
      }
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

function CountdownOverlay({ goAt, serverNow, goWord }: { goAt: number; serverNow: () => number; goWord: string }) {
  const [label, setLabel] = useState<string | null>(() => countdownLabel(goAt, serverNow(), goWord));
  const { px } = usePx();
  const box = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<CountdownSpot>({ place: 'above', top: 0, right: 0 });
  useEffect(() => {
    let raf = 0;
    const frame = (): void => {
      setLabel(countdownLabel(goAt, serverNow(), goWord));
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [goAt, goWord]);
  // The overlay covers the game's box exactly, so the game's picture sits in it as it does in its own canvas.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const next = countdownSpot(r.width, r.height, window.devicePixelRatio || 1, px);
    setSpot((prev) => (prev.place === next.place && prev.top === next.top && prev.right === next.right ? prev : next));
  }, [label, px]);
  if (!label) return null;
  const word = label.length > 2 && label !== 'GO!';
  const colour = label === 'GO!' ? PAL.good : word ? PAL.white : PAL.yellow;
  if (spot.place === 'corner') {
    return (
      <div class="overlay countdown corner" aria-live="polite" ref={box}>
        <div class="count-badge" style={`top:${spot.top}px;right:${spot.right}px`}>
          <PixelText key={label} class="count" text={label} scale={label === 'GO!' || word ? 1 : 2} colour={colour} />
        </div>
      </div>
    );
  }
  return (
    <div class="overlay countdown" aria-live="polite" ref={box}>
      <PixelText
        key={label}
        class={`count ${word ? 'count-word' : ''}`}
        text={label}
        scale={word ? 2 : 3}
        colour={colour}
        shadow
      />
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

function DoneOverlay({ game, score, delayMs, me, now }: { game: string; score: number | null; delayMs: number; me: PlayerInfo | undefined; now: () => number }) {
  const [shown, setShown] = useState(delayMs <= 0);
  useEffect(() => {
    if (delayMs <= 0) return;
    const timer = setTimeout(() => setShown(true), delayMs);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <div class="overlay done">
      <div class="done-card panel">
        <Hero player={me} anim="cheer" startAt={now()} now={now} />
        <PixelText text="Done!" scale={3} colour={PAL.good} shadow />
        {score !== null && <Fit class="score" text={formatScore(game, score)} max={2} avail={AVAIL - 12} colour={PAL.yellow} shadow />}
        <PixelText text="Look at the TV" colour={PAL.mist} />
      </div>
    </div>
  );
}

function Round({ beat, ctx }: { beat: Extract<Beat, { kind: 'countdown' | 'live' }>; ctx: Ctx }) {
  const { view, state, me } = ctx;
  const now = useStableNow(ctx.serverNow);
  if (!me || !state.roundPlayers.includes(me.id)) {
    return (
      <Message title="You're in from the next round" text="Watch the TV" />
    );
  }
  return (
    <div class="round">
      {!MINIGAMES[beat.game]?.ownClock && <TimeBar beat={beat} serverNow={ctx.serverNow} />}
      {view.mode === 'game' && <GameBox key={`${beat.round}:${beat.goAt}`} round={ctx.round} />}
      {view.mode === 'game' && view.phase !== 'done' && <CountdownOverlay goAt={beat.goAt} serverNow={ctx.serverNow} goWord={goWordOf(beat.game)} />}
      {view.mode === 'game' && view.phase === 'loading' && !view.failed && <div class="overlay"><Lines text="Loading..." /></div>}
      {view.mode === 'game' && view.failed && <div class="overlay"><Lines text="Having trouble loading the game..." avail={140} /></div>}
      {view.phase === 'done' && view.mode !== 'none' && (
        <DoneOverlay key={`done:${beat.round}:${beat.goAt}`} game={beat.game} score={view.score} delayMs={view.mode === 'game' ? DONE_DELAY_MS : 0} me={me} now={now} />
      )}
    </div>
  );
}

// ---- results ------------------------------------------------------------

function Reveal({ beat, ctx }: { beat: Extract<Beat, { kind: 'reveal' }>; ctx: Ctx }) {
  const now = useStableNow(ctx.serverNow);
  const mine = beat.results.find((r) => r.playerId === ctx.me?.id);
  const score = mine?.score ?? null;
  return (
    <Screen class="spread">
      <PixelText class="eyebrow" text={`Round ${beat.round + 1} of ${beat.totalRounds}`} colour={PAL.yellow} />
      <Mid>
        <Hero player={ctx.me} anim={score === null ? 'slump' : 'idle'} now={now} />
        {score !== null ? (
          <>
            <PixelText text="Your score" colour={PAL.mist} />
            <Fit class="score" text={formatScore(beat.game, score)} max={3} colour={PAL.yellow} shadow />
          </>
        ) : (
          <Lines text={mine ? 'No score this time' : 'You sat this one out'} scale={2} colour={PAL.white} shadow />
        )}
      </Mid>
      <PixelText text="Watch the TV for the results" colour={PAL.mist} />
    </Screen>
  );
}

function AwardCard({ a }: { a: Award }) {
  return (
    <div class="award panel raised">
      <PixelText text="★" scale={2} colour={PAL.yellow} />
      <div class="award-text">
        <PixelText text={clip(a.title, 120)} colour={PAL.yellow} />
        <PixelText text={clip(a.detail, 120)} colour={PAL.mist} />
      </div>
    </div>
  );
}

// The top of the table as rows of heads. You are always shown, in your colour.
function Table({ standings, players, meId }: { standings: Standing[]; players: PlayerInfo[]; meId: string | undefined }) {
  const sorted = standings.slice().sort((a, b) => a.rank - b.rank);
  let rows = sorted.slice(0, 3);
  const mine = sorted.find((s) => s.playerId === meId);
  if (mine && !rows.includes(mine)) rows = [...rows.slice(0, 2), mine];
  if (rows.length < 2) return null;
  return (
    <ol class="table">
      {rows.map((s) => {
        const p = players.find((x) => x.id === s.playerId);
        if (!p) return null;
        const me = s.playerId === meId;
        const ramp = teamRamp(p.colour);
        return (
          <li key={s.playerId} class={`row-line ${me ? 'me-row' : ''}`} style={me ? `background:${ramp.dark};box-shadow:inset 0 calc(var(--px) * -1) 0 0 ${ramp.mid}` : ''}>
            <PixelText text={String(s.rank)} colour={s.rank === 1 ? PAL.yellow : PAL.mist} />
            <Head player={p} />
            <span class="grow"><PixelText text={clip(p.name, 84)} /></span>
            <PixelText text={String(s.score)} colour={PAL.yellow} />
          </li>
        );
      })}
    </ol>
  );
}

function Standings({ beat, ctx }: { beat: Extract<Beat, { kind: 'standings' }>; ctx: Ctx }) {
  const now = useStableNow(ctx.serverNow);
  const mine = beat.standings.find((s) => s.playerId === ctx.me?.id);
  const awards = beat.awards.filter((a) => a.playerId === ctx.me?.id);
  if (!mine) {
    return <Message title="You're in from the next round" text="Watch the TV" />;
  }
  const move = movement(mine);
  return (
    <Screen class="spread">
      <PixelText class="eyebrow" text={`After round ${beat.round + 1} of ${beat.totalRounds}`} colour={PAL.yellow} />
      <Mid>
      <Hero player={ctx.me} anim={mine.rank === 1 ? 'cheer' : 'idle'} startAt={0} now={now} />
      <Fit text={`You're ${ordinal(mine.rank)}`} max={3} colour={ctx.me?.colour} shadow />
      <PixelText class="score" text={pointsText(mine.score)} scale={2} colour={PAL.yellow} shadow />
      {move.direction !== 'new' && (
        <PixelText class={`move move-${move.direction}`} text={movementText(move)} colour={move.direction === 'up' ? PAL.good : move.direction === 'down' ? PAL.pink : PAL.mist} />
      )}
      <Table standings={beat.standings} players={ctx.state.players} meId={ctx.me?.id} />
      {awards.map((a) => <AwardCard key={a.id} a={a} />)}
      </Mid>
      <span class="spacer" />
    </Screen>
  );
}

function Finale({ beat, ctx }: { beat: Extract<Beat, { kind: 'finale' }>; ctx: Ctx }) {
  const now = useStableNow(ctx.serverNow);
  const mine = beat.standings.find((s) => s.playerId === ctx.me?.id);
  const awards = beat.awards.filter((a) => a.playerId === ctx.me?.id);
  const isHost = !!ctx.me?.isHost;
  return (
    <Screen class="spread">
      <Mid>
      {mine ? (
        <>
          <Hero player={ctx.me} anim={mine.rank === 1 ? 'cheer' : 'idle'} now={now} />
          <Fit
            text={mine.rank === 1 ? 'Champion!' : `You finished ${ordinal(mine.rank)}`}
            max={mine.rank === 1 ? 3 : 2}
            avail={AVAIL}
            colour={mine.rank === 1 ? PAL.yellow : ctx.me?.colour}
            shadow
          />
          <PixelText class="score" text={pointsText(mine.score)} scale={2} colour={PAL.yellow} shadow />
        </>
      ) : (
        <Lines text="That's the game!" scale={2} colour={PAL.white} shadow />
      )}
      <Table standings={beat.standings} players={ctx.state.players} meId={ctx.me?.id} />
      {awards.map((a) => <AwardCard key={a.id} a={a} />)}
      </Mid>
      {isHost ? (
        <div class="row">
          <Button label="Lobby" onClick={() => ctx.send({ type: 'again' })} />
          <Button
            main
            label="Play again"
            onClick={() => {
              // Back to the lobby and straight out of it: the same setup, a new draw.
              ctx.send({ type: 'again' });
              ctx.send({ type: 'start', playlist: startPlaylist() });
            }}
          />
        </div>
      ) : (
        <Lines text={`Waiting for ${ctx.host?.name ?? 'the host'} to play again`} />
      )}
    </Screen>
  );
}

// The host's way out of a game or a party: a small tab in the top left corner, the one place no game
// draws in, and the sheet it opens. The game keeps running underneath: everyone else is still playing.
function HostControls({ beat, send }: { beat: Exclude<Beat, { kind: 'lobby' | 'finale' }>; send: Send }) {
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false); // ending is for everyone, so it takes a second tap
  const show = (on: boolean): void => {
    setOpen(on);
    setSure(false);
  };
  useEffect(() => show(false), [beat.round]); // the round the sheet was opened for is over
  const inGame = beat.kind === 'intro' || beat.kind === 'countdown' || beat.kind === 'live';
  if (!open) {
    return (
      <div class="host-tab">
        <button type="button" aria-label="Host controls" onClick={() => show(true)}><i /><i /><i /></button>
      </div>
    );
  }
  return (
    <div class="host-sheet" role="dialog" aria-label="Host controls">
      <div class="host-card">
        {inGame && <Button label="Skip this game" onClick={() => send({ type: 'skip', round: beat.round })} />}
        <Button class={sure ? 'danger' : ''} label={sure ? 'Tap again to end' : 'End the party'} onClick={() => (sure ? send({ type: 'end' }) : setSure(true))} />
        <Button main label="Keep playing" onClick={() => show(false)} />
      </div>
    </div>
  );
}

export function RoomScreen(ctx: Ctx) {
  const beat = ctx.state.beat;
  return (
    <>
      <BeatScreen {...ctx} />
      {ctx.me?.isHost && beat.kind !== 'lobby' && beat.kind !== 'finale' && <HostControls beat={beat} send={ctx.send} />}
    </>
  );
}

function BeatScreen(ctx: Ctx) {
  const beat = ctx.state.beat;
  switch (beat.kind) {
    case 'lobby': return <Lobby {...ctx} />;
    case 'intro': return <Intro beat={beat} serverNow={ctx.serverNow} />;
    case 'countdown':
    case 'live': return <Round beat={beat} ctx={ctx} />;
    case 'reveal': return <Reveal beat={beat} ctx={ctx} />;
    case 'standings': return <Standings beat={beat} ctx={ctx} />;
    case 'finale': return <Finale beat={beat} ctx={ctx} />;
  }
}

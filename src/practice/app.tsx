// The practice page: pick any game and play it alone against bots, with the TV's picture beside the phone's.
// Everything runs in this page (room.ts); docs/flow.md, "Trying games out".
import { useEffect, useRef, useState } from 'preact/hooks';
import { CHARACTER_IDS } from '../shared/characters';
import type { RoomState, RoundResult } from '../shared/protocol';
import type { PracticeWindow } from '../client/practice';
import { MINIGAMES, formatScore, packOf } from '../minigames/meta';
import { menuPacks, packTitle } from '../minigames/setup';
import { PRACTICE_CODE, PracticeRoom } from './room';
import { loadNotes, notesText, withNote } from './notes';
import '@fontsource/press-start-2p/latin-400.css';

const NAMES = ['Ava', 'Ben', 'Cleo', 'Dev', 'Eli', 'Fay', 'Gus', 'Hana', 'Ivy', 'Jon', 'Kit'];
const BOT_COUNTS = [1, 3, 5, 7, 11];
// Games that cannot be played, or make no sense, without the TV: they start with its picture large.
const NEEDS_TV = ['headcount', 'sneak', 'doodle', 'imposter', 'hotpot', 'halves', 'bowls'];

const packs = menuPacks({ games: [], rounds: 1 });
const ids = Object.keys(MINIGAMES);
const open = packs.flatMap((p) => ids.filter((id) => packOf(id) === p && !MINIGAMES[id]!.parked));
const older = ids.filter((id) => MINIGAMES[id]!.parked);
const order = [...open, ...older];
const PHONE_URL = `/?room=${PRACTICE_CODE}`;
const STAGE_URL = `${import.meta.env.DEV ? '/stage.html' : '/stage'}?room=${PRACTICE_CODE}`;

function remembered(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function shuffled<T>(list: readonly T[]): T[] {
  return list.map((v) => ({ v, k: Math.random() })).sort((a, b) => a.k - b.k).map((x) => x.v);
}

// The phone's page looks these up as it starts: it then walks straight into the room.
function phoneStorage(character: string): Storage {
  const kept = new Map([
    ['pixelparty.name', remembered('pixelparty.name') || 'You'],
    ['pixelparty.room', PRACTICE_CODE],
    ['pixelparty.token', 'practice-person-token'],
    ['pixelparty.character', character],
  ]);
  return {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  } as Storage;
}

const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const isMe = (state: RoomState): string => state.players.at(-1)!.id; // the bots joined first

interface Table { size: number; room: PracticeRoom }

export function App() {
  const [game, setGame] = useState<string | null>(null);
  const [bots, setBots] = useState(3);
  const [table, setTable] = useState<Table | null>(null); // the room, and the frames that show it
  const [state, setState] = useState<RoomState | null>(null);
  const [results, setResults] = useState<RoundResult[] | null>(null);
  const [bigTv, setBigTv] = useState(false);
  const [notes, setNotes] = useState(loadNotes);
  const [writing, setWriting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState('');
  const seen = useRef(new Set<string>()); // games whose intro has been shown in full
  const pending = useRef<string | null>(null); // the game to start once both frames have joined
  const audio = useRef<{ unlock(): void } | null>(null);
  const joined = useRef(0);
  const current = useRef<PracticeRoom | null>(null);
  const picked = useRef(0);

  useEffect(() => {
    const unlock = (): void => audio.current?.unlock();
    window.addEventListener('pointerup', unlock);
    const asked = new URLSearchParams(location.search).get('game');
    if (asked && Object.hasOwn(MINIGAMES, asked)) void pick(asked);
    return () => window.removeEventListener('pointerup', unlock);
  }, []);

  function begin(room: PracticeRoom, id: string): void {
    const quick = seen.current.has(id);
    seen.current.add(id);
    void room.play(id, quick).catch(() => setProblem('That game did not load. Check the connection and try again.'));
  }

  async function pick(id: string): Promise<void> {
    const mine = ++picked.current;
    setGame(id);
    setResults(null);
    setWriting(false);
    setProblem('');
    setBigTv(NEEDS_TV.includes(id));
    const url = new URL(location.href);
    url.searchParams.set('game', id);
    history.replaceState(null, '', url);

    const size = Math.max(bots, MINIGAMES[id]!.minPlayers - 1);
    if (table?.size === size && current.current === table.room) {
      if (joined.current >= 2) begin(table.room, id);
      else pending.current = id;
      return;
    }
    let kit;
    try {
      kit = await import('./bots');
    } catch {
      if (mine === picked.current) setProblem('The bots did not load. Check the connection and try again.');
      return;
    }
    if (mine !== picked.current) return;
    current.current?.close();
    current.current = null; // a new room reports its state before `room` below is set
    const known = CHARACTER_IDS as readonly string[];
    const saved = remembered('pixelparty.character');
    const mineCharacter = known.includes(saved) ? saved : shuffled(known)[0]!;
    const others = shuffled(known.filter((c) => c !== mineCharacter));
    const names = shuffled(NAMES);
    joined.current = 0;
    pending.current = id;
    const room = new PracticeRoom({
      kit,
      bots: Array.from({ length: size }, (_, i) => ({ name: names[i]!, character: others[i]! })),
      onState(next) {
        if (current.current && current.current !== room) return;
        setState(next);
        const { beat } = next;
        if (beat.kind === 'reveal') setResults(beat.results);
        else if (beat.kind === 'intro' || beat.kind === 'countdown') setResults(null);
      },
    });
    current.current = room;
    const arrived = (): void => {
      joined.current++;
      // A moment for the page to say hello: its socket opens before it does.
      if (joined.current === 2) setTimeout(() => {
        const next = pending.current;
        pending.current = null;
        if (next && current.current === room) begin(room, next);
      }, 50);
    };
    (window as Window & PracticeWindow).__practiceHost = {
      openSocket() {
        const socket = room.openSocket();
        setTimeout(arrived, 0);
        return socket;
      },
      storage: phoneStorage(mineCharacter),
      onStage: (a) => (audio.current = a),
    };
    setState(null);
    setTable({ size, room });
  }

  function leave(): void {
    picked.current++;
    pending.current = null;
    current.current?.stop();
    setGame(null);
    setResults(null);
    const url = new URL(location.href);
    url.searchParams.delete('game');
    history.replaceState(null, '', url);
  }

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(notesText(notes));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setProblem('This browser would not copy. Press and hold the notes below to copy them.');
    }
  }

  const row = (id: string) => {
    const m = MINIGAMES[id]!;
    return (
      <li key={id}>
        <button class="game" data-game={id} onClick={() => void pick(id)}>
          <span class="icon">{m.icon}</span>
          <span class="about"><b>{m.title}</b><span>{m.instruction}</span></span>
          {notes[id] && <span class="has-note">Note</span>}
        </button>
      </li>
    );
  };

  const next = game ? order[(order.indexOf(game) + 1) % order.length]! : '';
  const beat = state?.beat;
  const me = state && isMe(state);
  const over = beat?.kind === 'standings' || beat?.kind === 'finale';
  const canSkip = beat?.kind === 'intro' || beat?.kind === 'reveal';
  const written = notesText(notes);

  return (
    <>
      {!game && (
        <main class="list">
          <h1>Practice</h1>
          <p class="lead">Play any game on your own against bots. You get the phone and the TV on one screen.</p>
          <label class="bots">Bots to play against
            <select value={bots} onChange={(e) => setBots(Number(e.currentTarget.value))}>
              {BOT_COUNTS.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          {problem && <p class="problem" role="alert">{problem}</p>}
          {packs.map((p) => (
            <section key={p}><h2>{packTitle(p)}</h2><ul>{open.filter((id) => packOf(id) === p).map(row)}</ul></section>
          ))}
          <details><summary>Older games, not on the menu</summary><ul>{older.map(row)}</ul></details>
          {written && (
            <section class="notes">
              <h2>Your notes</h2>
              <button class="act" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy all notes'}</button>
              <pre>{written}</pre>
            </section>
          )}
        </main>
      )}
      {table && (
        <div class={`table${bigTv ? ' big-tv' : ''}`} hidden={!game}>
          <Tv key={`tv${table.room.id}`} onToggle={() => setBigTv(!bigTv)} big={bigTv} />
          <nav class="bar">
            <button class="act" onClick={leave}>Games</button>
            <button class="act" onClick={() => game && void pick(game)}>Restart</button>
            <button class="act" onClick={() => void pick(next)}>Next</button>
            <button class="act" onClick={() => setWriting(!writing)}>Note</button>
          </nav>
          <div class="phone">
            <iframe
              key={`phone${table.room.id}`}
              title="Your phone"
              src={PHONE_URL}
              onLoad={(e) => e.currentTarget.contentWindow?.addEventListener('pointerup', () => audio.current?.unlock())}
            />
            {canSkip && !writing && <button class="act skip" onClick={() => table.room.hurry()}>{beat?.kind === 'intro' ? 'Skip intro' : 'Skip'}</button>}
            {over && results && game && !writing && (
              <div class="card result">
                <h2>{MINIGAMES[game]!.title}</h2>
                <ol>
                  {[...results].sort((a, b) => a.place - b.place).map((r) => (
                    <li key={r.playerId} class={r.playerId === me ? 'me' : ''}>
                      <span>{ordinal(r.place)}</span>
                      <span>{r.playerId === me ? 'You' : state?.players.find((p) => p.id === r.playerId)?.name}</span>
                      <span>{r.score === null ? 'No score' : formatScore(game, r.score)}</span>
                    </li>
                  ))}
                </ol>
                <button class="act main" onClick={() => void pick(game)}>Play again</button>
                <button class="act" onClick={() => setWriting(true)}>Write a note</button>
                <button class="act" onClick={() => void pick(next)}>Next: {MINIGAMES[next]!.title}</button>
              </div>
            )}
            {writing && game && (
              <div class="card">
                <h2>{MINIGAMES[game]!.title}</h2>
                <textarea
                  aria-label={`Note about ${MINIGAMES[game]!.title}`}
                  placeholder="What should change?"
                  value={notes[game] ?? ''}
                  onInput={(e) => setNotes(withNote(notes, game, e.currentTarget.value))}
                />
                <button class="act main" onClick={() => setWriting(false)}>Done</button>
              </div>
            )}
            {problem && <p class="problem" role="alert">{problem}</p>}
          </div>
        </div>
      )}
    </>
  );
}

// The stage's page, drawn a little large and shrunk to fit, so it looks as it does on a TV.
function Tv({ big, onToggle }: { big: boolean; onToggle: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => entry && entry.contentRect.width > 0 && setWidth(entry.contentRect.width));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const w = Math.max(2, Math.ceil(width / 320)) * 320; // the stage draws in whole multiples of 320
  return (
    <div class="tv" ref={box}>
      <iframe title="The TV" src={STAGE_URL} style={{ width: `${w}px`, height: `${(w * 9) / 16}px`, transform: `scale(${width / w})` }} />
      <button aria-label={big ? 'Make the TV smaller' : 'Make the TV bigger'} onClick={onToggle} />
    </div>
  );
}

// The stage's music, as data (played by music.ts). One string per bar of sixteen steps: a note is
// `C#5:4` (name, octave, length in steps), a rest `-:4`. A bar has one chord, or two of half a bar each.
// The melody lands on a note of the chord on beats one and three (test/stage/tunes.test.ts), which is most of
// what keeps a tune sounding meant. Drums are sixteen characters a bar: x hit, o soft hit, . nothing.

export type TuneId = 'lobby' | 'show' | 'calm' | 'finale' | 'dash' | 'hopscotch' | 'nightrun';

export interface Tune {
  bpm: number;
  swing: number;           // how late every second step is, in steps: 0 straight, 0.33 a shuffle
  lead: 'pulse' | 'thin' | 'soft';
  comp: string;            // when the chords are struck
  arp: boolean;            // a quiet run up and down the chord behind the tune
  bass: string;            // one character a step: r root, 5 fifth, o the root an octave up, . nothing
  kick: string;
  snare: string;
  hat: string;
  chords: readonly string[];
  melody: readonly string[];
}

const twice = <T>(a: readonly T[]): T[] => [...a, ...a];

// The front of the house: bright and unhurried, since it plays for as long as people take to join.
const LOBBY_A = [
  'G4:2 C5:2 E5:3 G5:3 E5:2 C5:2 -:2',
  'A4:2 C5:2 E5:3 A5:3 G5:2 E5:4',
  'F5:3 A5:3 F5:2 C5:4 D5:2 E5:2',
  'D5:6 -:2 B4:2 C5:2 D5:4',
  'G4:2 C5:2 E5:3 G5:3 E5:2 C5:2 -:2',
  'A4:2 C5:2 E5:3 A5:3 G5:2 E5:4',
  'F5:3 E5:3 D5:2 G5:3 F5:3 B4:2',
  'C5:4 G5:2 E5:2 C5:4 -:4',
];
const LOBBY_A_CHORDS = ['C', 'Am', 'F', 'G', 'C', 'Am', 'Dm G', 'C'];

export const TUNES: Readonly<Record<TuneId, Tune>> = {
  lobby: {
    bpm: 114, swing: 0.3, lead: 'pulse', comp: '..x...x...x...x.', arp: false,
    bass: 'r..r..5.r..r..5.', kick: 'x.......x..o....', snare: '....x.......x...', hat: 'o.x.o.x.o.x.o.xo',
    chords: [...LOBBY_A_CHORDS, 'F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'G', ...LOBBY_A_CHORDS],
    melody: [
      ...LOBBY_A,
      'A5:4 C6:4 A5:3 G5:3 F5:2',
      'G5:4 B5:4 G5:3 F5:3 D5:2',
      'G5:3 B5:3 G5:2 E5:4 -:4',
      'A5:3 C6:3 A5:2 E5:4 -:4',
      'F5:2 G5:2 A5:4 C6:4 A5:4',
      'G5:2 A5:2 B5:4 D6:4 B5:4',
      'C6:6 G5:2 E5:4 G5:4',
      'D5:4 G5:4 -:4 G4:2 B4:2',
      ...LOBBY_A,
    ],
  },

  // Between the games: a game show's shuffle, with room left for the announcer.
  show: {
    bpm: 120, swing: 0.33, lead: 'pulse', comp: '......x.......x.', arp: false,
    bass: 'r...o...5...o...', kick: 'x.......x.......', snare: '....x.......x...', hat: 'x..ox..ox..ox..o',
    chords: ['F7', 'F7', 'Bb7', 'F7', 'C7', 'Bb7', 'F7', 'C7'],
    melody: [
      'C5:3 D5:1 C5:2 A4:2 F4:4 -:4',
      'C5:3 D5:1 C5:2 A4:2 C5:4 -:4',
      'D5:3 F5:1 D5:2 Bb4:2 Ab4:4 -:4',
      'C5:3 D5:1 C5:2 A4:2 F4:4 -:4',
      'E5:3 G5:1 E5:2 C5:2 Bb4:4 -:4',
      'D5:3 F5:1 D5:2 Bb4:2 Ab4:4 -:4',
      'C5:2 Eb5:2 F5:4 -:2 C5:2 A4:2 C5:2',
      'E5:2 F5:2 G5:4 -:8',
    ],
  },

  // Under a quiz, a drawing or an argument: slow, soft and easy to talk over.
  calm: {
    bpm: 84, swing: 0.25, lead: 'soft', comp: 'x.....o...x.....', arp: false,
    bass: 'r.....r.5.......', kick: 'x.........x.....', snare: '....o.......o...', hat: '..o...o...o...o.',
    chords: ['Fmaj7', 'Dm7', 'Gm7', 'C7', 'Fmaj7', 'Dm7', 'Gm7 C7', 'Fmaj7'],
    melody: [
      'A4:6 C5:6 E5:4',
      'D5:8 C5:4 A4:4',
      'Bb4:6 D5:6 F5:4',
      'E5:8 -:8',
      'A5:6 G5:2 E5:4 C5:4',
      'F5:6 D5:2 A4:8',
      'Bb4:4 D5:4 E5:4 G5:4',
      'F5:8 -:8',
    ],
  },

  finale: {
    bpm: 126, swing: 0, lead: 'pulse', comp: 'x..x..x.x..x..x.', arp: true,
    bass: 'r.r.r.o.r.r.5.o.', kick: 'x...x...x...x...', snare: '....x.......x.oo', hat: '..x...x...x...x.',
    chords: ['C', 'G', 'Am', 'F', 'C', 'G', 'F G', 'C'],
    melody: [
      'C5:2 C5:2 G5:4 E5:4 G5:4',
      'D5:2 D5:2 B5:4 G5:4 D5:4',
      'E5:2 E5:2 C6:4 A5:4 E5:4',
      'F5:4 A5:4 C6:8',
      'C6:4 G5:4 E5:4 G5:4',
      'B5:4 G5:4 D5:4 G5:4',
      'A5:3 G5:3 F5:2 G5:3 A5:3 B5:2',
      'C6:8 -:8',
    ],
  },

  // Three to play to, taken in turn.
  dash: {
    bpm: 148, swing: 0, lead: 'thin', comp: '..x...x...x...x.', arp: true,
    bass: 'r.r.o.r.r.r.o.5.', kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'o.x.o.x.o.x.o.x.',
    chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G E', ...['Dm', 'Am', 'F', 'E'], ...['Dm', 'Am', 'F G', 'Am']],
    melody: [
      'A4:2 C5:2 E5:2 A5:4 G5:2 E5:4',
      'F5:2 E5:2 F5:2 A5:4 F5:2 C5:4',
      'G5:2 E5:2 G5:2 C6:4 B5:2 G5:4',
      'B5:4 A5:2 G5:4 F5:2 D5:4',
      'A4:2 C5:2 E5:2 A5:4 G5:2 E5:4',
      'F5:2 E5:2 F5:2 A5:4 F5:2 C5:4',
      'G5:2 E5:2 G5:2 C6:4 B5:2 G5:4',
      'B5:4 D6:4 B5:2 G#5:2 E5:4',
      'D5:3 F5:3 A5:4 F5:2 A5:4',
      'C6:3 B5:3 A5:4 E5:2 A5:4',
      'A5:3 G5:3 F5:4 C5:2 F5:4',
      'E5:3 G#5:3 B5:4 G#5:2 E5:4',
      'D5:3 F5:3 A5:4 F5:2 A5:4',
      'C6:3 B5:3 A5:4 E5:2 A5:4',
      'A5:4 C6:4 B5:4 D6:4',
      'C6:2 B5:2 A5:4 -:4 E5:2 G5:2',
    ],
  },

  hopscotch: {
    bpm: 136, swing: 0.12, lead: 'pulse', comp: '..x...x...x...x.', arp: false,
    bass: 'r...5...r...5.o.', kick: 'x.....x.x.......', snare: '....x.......x..o', hat: 'x.o.x.o.x.o.x.o.',
    chords: ['D', 'G', 'D', 'A', 'D', 'G', 'Em A', 'D', 'Bm', 'F#m', 'G', 'D', 'Bm', 'F#m', 'G A', 'A'],
    melody: [
      'F#5:2 A5:2 F#5:2 D5:2 A4:4 D5:4',
      'G5:2 B5:2 G5:2 D5:2 B4:4 G4:4',
      'F#5:2 A5:2 F#5:2 D5:2 F#5:4 A5:4',
      'E5:6 C#5:2 A4:4 -:4',
      'F#5:2 A5:2 F#5:2 D5:2 A4:4 D5:4',
      'G5:2 B5:2 G5:2 D5:2 B4:4 G4:4',
      'G5:3 F#5:3 E5:2 C#5:3 E5:3 A4:2',
      'D5:4 A5:2 F#5:2 D5:4 -:4',
      'D6:3 C#6:3 B5:2 F#5:4 B5:4',
      'C#6:3 B5:3 A5:2 F#5:4 A5:4',
      'B5:3 A5:3 G5:2 D5:4 G5:4',
      'A5:4 F#5:4 D5:8',
      'D6:3 C#6:3 B5:2 F#5:4 B5:4',
      'C#6:3 B5:3 A5:2 F#5:4 A5:4',
      'B5:4 G5:4 A5:4 C#6:4',
      'E5:4 C#5:4 A4:4 -:4',
    ],
  },

  nightrun: {
    bpm: 130, swing: 0, lead: 'thin', comp: 'x.......x.......', arp: true,
    bass: 'r.rrr.rrr.rrr.rr', kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...xo',
    chords: ['Em', 'C', 'G', 'D', 'Em', 'C', 'G', 'D', ...twice(['Am', 'Em', 'C', 'B'])],
    melody: [
      'E5:6 F#5:2 G5:4 B5:4',
      'G5:6 E5:2 C5:8',
      'D5:6 G5:2 B5:4 G5:4',
      'A5:6 F#5:2 D5:8',
      'B5:6 A5:2 G5:4 E5:4',
      'C6:6 B5:2 G5:4 E5:4',
      'B5:6 A5:2 G5:4 D5:4',
      'F#5:4 A5:4 D5:8',
      'C6:3 B5:3 A5:2 E5:8',
      'B5:3 A5:3 G5:2 E5:8',
      'E5:2 G5:2 C6:4 G5:4 E5:4',
      'D#5:4 F#5:4 B5:8',
      'C6:3 B5:3 A5:2 E5:8',
      'B5:3 A5:3 G5:2 E5:8',
      'C6:4 G5:4 E5:4 G5:4',
      'F#5:4 D#5:4 B4:8',
    ],
  },
};

export const PLAY_TUNES: readonly TuneId[] = ['dash', 'hopscotch', 'nightrun'];

// ---- reading the notation

const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitchClass = (s: string): number => (SEMITONE[s[0]!]! + (s[1] === '#' ? 1 : s[1] === 'b' ? 11 : 0)) % 12;

export interface Note { step: number; len: number; midi: number }
export function parseBar(bar: string): { notes: Note[]; length: number } {
  const notes: Note[] = [];
  let step = 0;
  for (const token of bar.split(' ')) {
    const m = /^(?:-|([A-G][#b]?)(\d)):(\d+)$/.exec(token);
    if (!m) throw new Error(`bad note ${token}`);
    const len = Number(m[3]);
    if (m[1]) notes.push({ step, len, midi: pitchClass(m[1]) + 12 * (Number(m[2]) + 1) });
    step += len;
  }
  return { notes, length: step };
}

const SHAPES: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] };
export interface Chord { root: number; tones: number[] } // pitch classes
export function parseChord(s: string): Chord {
  const m = /^([A-G][#b]?)(maj7|m7|m|7|)$/.exec(s);
  if (!m) throw new Error(`bad chord ${s}`);
  const root = pitchClass(m[1]!);
  return { root, tones: SHAPES[m[2]!]!.map((i) => (root + i) % 12) };
}
export function chordAt(bar: string, step: number): Chord {
  const [first, second] = bar.split(' ');
  return parseChord(step >= 8 && second ? second : first!);
}

import { describe, expect, it } from 'vitest';
import { RESORT_MS, fewerDecimals, fitBoard, holdTies, placeLabel, settleOrder } from '../../src/minigames/kit/sports-stage';
import {
  ResultBook, ordinal, rankRows, rivalStripText, type ResultSpec, type RivalRow,
} from '../../src/minigames/kit/sports';
import type { GameMessage, MinigamePlayer } from '../../src/minigames/types';

const P = (id: string, name = id.toUpperCase(), colour = '#ff5a8a'): MinigamePlayer => ({ id, name, colour, character: 'swimmer' });
const players = [P('a', 'Mum'), P('b', 'Dad'), P('c', 'Kid'), P('d', 'Nan')];
const M = (from: string, at: number, data: unknown): GameMessage => ({ from, at, data });

// An attempt game: ['r', attempt, value], the score is the sum of the attempts.
const sumSpec = (direction: ResultSpec['direction']): ResultSpec => ({
  direction,
  fold(prev, m) {
    const d = m.data;
    if (!Array.isArray(d) || d[0] !== 'r' || typeof d[2] !== 'number') return undefined;
    const score = (prev?.score ?? 0) + d[2];
    return { score, text: String(score), attempts: (prev?.attempts ?? 0) + 1 };
  },
});

describe('ResultBook', () => {
  it('folds messages per player and reports whether a result changed', () => {
    const b = new ResultBook(players, sumSpec('higher-wins'));
    expect(b.get('a')).toBeNull();
    expect(b.push(M('a', 1, ['r', 1, 40]))).toBe(true);
    expect(b.push(M('a', 2, ['r', 2, 30]))).toBe(true);
    expect(b.get('a')).toEqual({ score: 70, text: '70', attempts: 2 });
    expect(b.push(M('a', 3, ['r', 3, 0]))).toBe(true);  // same score, one more attempt
    expect(b.push(M('a', 3, ['zz']))).toBe(false);      // fold ignored it
    expect(b.push(M('nobody', 3, ['r', 1, 5]))).toBe(false);
  });

  it('sorts higher-wins best first, ties share a place, no result last in player order', () => {
    const b = new ResultBook(players, sumSpec('higher-wins'));
    b.push(M('c', 1, ['r', 1, 50]));
    b.push(M('b', 2, ['r', 1, 80]));
    b.push(M('d', 3, ['r', 1, 80]));
    expect(b.standings().map((r) => [r.player.id, r.place])).toEqual([['b', 1], ['d', 1], ['c', 3], ['a', null]]);
    expect(b.standings()[3]!.result).toBeNull();
  });

  it('sorts lower-wins best first', () => {
    const spec: ResultSpec = {
      direction: 'lower-wins',
      fold: (_p, m) => (Array.isArray(m.data) && m.data[0] === 'f' ? { score: m.data[1] as number, text: `${m.data[1]}ms`, done: true } : undefined),
    };
    const b = new ResultBook(players, spec);
    b.push(M('a', 1, ['f', 9000]));
    b.push(M('b', 2, ['f', 8000]));
    b.push(M('c', 3, ['f', 9000]));
    expect(b.standings().map((r) => [r.player.id, r.place])).toEqual([['b', 1], ['a', 2], ['c', 2], ['d', null]]);
  });

  it('never shows a ghost message to the fold', () => {
    let seen = 0;
    const b = new ResultBook(players, { direction: 'higher-wins', fold: () => { seen++; return { score: 1, text: '1' }; } });
    expect(b.push(M('a', 1, ['g', 10, 20]))).toBe(false);
    expect(b.push(M('a', 1, ['g', 10, 20, 3]))).toBe(false);
    expect(seen).toBe(0);
    expect(b.get('a')).toBeNull();
  });

  it('the same stream gives the same standings, whenever it arrives', () => {
    const stream = [
      M('a', 10, ['r', 1, 30]), M('b', 11, ['g', 1, 1]), M('b', 12, ['r', 1, 45]), M('c', 13, ['r', 1, 45]),
      M('a', 14, ['r', 2, 20]), M('d', 15, ['r', 1, 5]),
    ];
    const run = (): unknown => {
      const b = new ResultBook(players, sumSpec('higher-wins'));
      for (const m of stream) b.push(m);
      return b.standings();
    };
    expect(run()).toEqual(run());
    // a phone that joined late gets the whole stream replayed in one go: same answer
    const early = new ResultBook(players, sumSpec('higher-wins'));
    stream.slice(0, 3).forEach((m) => early.push(m));
    stream.slice(3).forEach((m) => early.push(m));
    expect(early.standings()).toEqual(run());
  });
});

const row = (id: string, name: string, score: number | null, text = score === null ? '' : String(score)): RivalRow => ({
  id, name, colour: '#00c2a8', score, text,
});

describe('placeLabel', () => {
  it('marks a shared place while there is room for the mark', () => {
    expect(placeLabel(1, true)).toBe('=1');
    expect(placeLabel(1, false)).toBe('1');
    expect(placeLabel(9, true)).toBe('=9');
    expect(placeLabel(10, true)).toBe('10');
  });
});

describe('fewerDecimals', () => {
  it('drops one decimal at a time, rounded, and keeps what is round it', () => {
    expect(fewerDecimals('+10.56')).toBe('+10.6');
    expect(fewerDecimals('+10.6')).toBe('+11');
    expect(fewerDecimals('+11')).toBeNull();
    expect(fewerDecimals('9.96s')).toBe('10.0s');
    expect(fewerDecimals('3  192m')).toBeNull();
    expect(fewerDecimals('DNF')).toBeNull();
  });
});

describe('fitBoard', () => {
  // The board beside a 212 px world: 59 px for a name and its score, nine characters between them.
  const ROOM = 59;
  const cell = (name: string, text: string, trim = false) => ({ name, text, trim });
  it('leaves a row that fits alone', () => {
    expect(fitBoard([cell('Mum', '+10.56', true), cell('Grandad', '10')], ROOM)).toEqual([
      { name: 'Mum', score: '+10.56' }, { name: 'Grandad', score: '10' },
    ]);
  });
  it('drops decimals from a gap or a projection until the name has six letters, the same on every such row', () => {
    expect(fitBoard([cell('Cousin', '+10.56', true), cell('Uncle', '+2.25', true), cell('Grandad', '41.5', true)], ROOM)).toEqual([
      { name: 'Cousin', score: '+11' }, { name: 'Uncle', score: '+2' }, { name: 'Grandad', score: '42' },
    ]);
  });
  it('trims every projection alike when one long name needs the room: 35.6 never sits beside 36', () => {
    // The Keirin board before the bell: "Auntie" needs its sixth letter, so "Bro" loses his decimal too.
    const KEIRIN = 53; // eight characters: "Auntie" and "35.6" are two too many
    expect(fitBoard([cell('Me', '34.8', true), cell('Auntie', '35.6', true), cell('Bro', '35.6', true)], KEIRIN)).toEqual([
      { name: 'Me', score: '35' }, { name: 'Auntie', score: '36' }, { name: 'Bro', score: '36' },
    ]);
  });
  it('leaves results and rows with no decimals out of it', () => {
    const KEIRIN = 53;
    expect(fitBoard([cell('Mum', '36.93'), cell('Auntie', '35.6', true), cell('Bro', '37.2', true), cell('Sis', '--', true)], KEIRIN)).toEqual([
      { name: 'Mum', score: '36.93' }, { name: 'Auntie', score: '36' }, { name: 'Bro', score: '37' }, { name: 'Sis', score: '--' },
    ]);
  });
  it('rounds once from what was written, not a rounding of a rounding', () => {
    // 2.45 is 2 to no decimals; by way of 2.5 it would have read 3
    expect(fitBoard([cell('Cousin', '+10.56', true), cell('Uncle', '+2.45', true)], ROOM)[1]).toEqual({ name: 'Uncle', score: '+2' });
  });
  it('never trims a result: the name is cut instead', () => {
    expect(fitBoard([cell('Grandad', '33.53')], ROOM)).toEqual([{ name: 'Gran', score: '33.53' }]);
  });
  it('asks for no more letters than minNameChars', () => {
    expect(fitBoard([cell('Grandad', '+2.25', true)], ROOM, 4)).toEqual([{ name: 'Gran', score: '+2.25' }]);
  });
  it('tells two names apart with a mark, not by taking decimals from the whole board', () => {
    // five letters of each read "Grand"; a seventh would cost every gap its decimal
    expect(fitBoard([cell('Grandma', '+2.5', true), cell('Grandmo', '+3.5', true), cell('Mum', '+4.5', true)], ROOM, 4)).toEqual([
      { name: "Gra'a", score: '+2.5' }, { name: "Gra'o", score: '+3.5' }, { name: 'Mum', score: '+4.5' },
    ]);
  });
  it('keeps one decimal on the Slalom board of twelve: Gran and Grandad are told apart by the mark', () => {
    const SLALOM = 56; // minNameChars 4: "+10.42" leaves three letters, "+10.4" four
    const rows = [cell('Pops', '38.90'), cell('Cousin', '+4.36', true), cell('Gran', '+9.02', true), cell('Bro', '+10.42', true), cell('Grandad', '+11.25', true)];
    expect(fitBoard(rows, SLALOM, 4)).toEqual([
      { name: 'Pops', score: '38.90' }, { name: 'Cousi', score: '+4.4' }, { name: 'Gran', score: '+9.0' }, { name: 'Bro', score: '+10.4' }, { name: "Gr'd", score: '+11.3' },
    ]);
  });
  it('uses the start, a mark and the letter that differs for results too', () => {
    expect(fitBoard([cell('Grandad', '33.53'), cell('Grandma', '34.10'), cell('Mum', '35.00')], ROOM)).toEqual([
      { name: "Gr'a", score: '33.53' }, { name: "Gr'm", score: '34.10' }, { name: 'Mum', score: '35.00' },
    ]);
  });
  it('leaves two players with the same name alone', () => {
    expect(fitBoard([cell('Grandad', '33.53'), cell('Grandad', '34.10')], ROOM).map((r) => r.name)).toEqual(['Gran', 'Gran']);
  });
});

describe('rankRows', () => {
  const rows = [row('a', 'Mum', 10), row('b', 'Dad', null), row('c', 'Kid', 30), row('d', 'Nan', 30), row('e', 'Pop', 20)];
  it('higher wins, shared places, null last in the given order', () => {
    expect(rankRows(rows, 'higher-wins').map((r) => [r.id, r.place])).toEqual([['c', 1], ['d', 1], ['e', 3], ['a', 4], ['b', null]]);
  });
  it('lower wins', () => {
    expect(rankRows(rows, 'lower-wins').map((r) => [r.id, r.place])).toEqual([['a', 1], ['e', 2], ['c', 3], ['d', 3], ['b', null]]);
  });
  it('marks the rows that share a place, and no others', () => {
    expect(rankRows(rows, 'higher-wins').map((r) => [r.id, r.tied ?? false])).toEqual([['c', true], ['d', true], ['e', false], ['a', false], ['b', false]]);
  });
  it('scores within tieWithin of the first of a group share its place', () => {
    const times = [row('a', 'Mum', 30040), row('b', 'Dad', 30000), row('c', 'Kid', 30090), row('d', 'Nan', 30130), row('e', 'Pop', null)];
    // 30000 and 30040 tie; 30090 is 90 from the first of that group, so it starts the next, which 30130 joins
    expect(rankRows(times, 'lower-wins', 50).map((r) => [r.id, r.place, r.tied ?? false])).toEqual([
      ['b', 1, true], ['a', 1, true], ['c', 3, true], ['d', 3, true], ['e', null, false],
    ]);
    expect(rankRows(times, 'lower-wins').map((r) => r.place)).toEqual([1, 2, 3, 4, null]);
  });
  it("'text': rows that read the same share a place, and rows that read differently never do", () => {
    const times = [
      row('a', 'Nana', 10350, '10.4'), row('b', 'Lily', 10440, '10.4'), row('c', 'Aunt', 10940, '10.9'),
      row('d', 'Dad', 10960, '11.0'), row('e', 'Uncle', 11040, '11.0'), row('f', 'Pop', null),
    ];
    expect(rankRows(times, 'lower-wins', 'text').map((r) => [r.id, r.place, r.tied ?? false])).toEqual([
      ['a', 1, true], ['b', 1, true], ['c', 3, false], ['d', 4, true], ['e', 4, true], ['f', null, false],
    ]);
    // a projection's text is not its score: two runners both at "45 m" are not level
    const running = [{ ...row('a', 'Mum', 20100, '45 m'), tentative: true }, { ...row('b', 'Dad', 20300, '45 m'), tentative: true }];
    expect(rankRows(running, 'lower-wins', 'text').map((r) => r.place)).toEqual([1, 2]);
    // within 50 would tie 10.9 with 11.0 and rank the two 10.4s apart
    expect(rankRows(times, 'lower-wins', 50).map((r) => r.place)).toEqual([1, 2, 3, 3, 5, null]);
  });
  it('does not change its input', () => {
    const copy = JSON.stringify(rows);
    rankRows(rows, 'higher-wins');
    expect(JSON.stringify(rows)).toBe(copy);
  });
});

describe('ordinal', () => {
  it('handles the teens and the endings', () => {
    const got = [1, 2, 3, 4, 10, 11, 12, 13, 21, 22, 23, 101, 111, 112].map(ordinal);
    expect(got).toEqual(['1st', '2nd', '3rd', '4th', '10th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th', '112th']);
  });
});

describe('rivalStripText', () => {
  const opts = { direction: 'higher-wins' as const };
  const four = [row('me', 'Me', 143), row('dad', 'Dad', 176), row('mum', 'Mum', 188), row('kid', 'Kid', 90)];

  it('behind: place, the player above, the leader', () => {
    expect(rivalStripText(four, 'me', opts)).toBe('3RD  DAD 176  MUM LEADS 188');
  });
  it('second place names only the leader', () => {
    expect(rivalStripText(four, 'dad', opts)).toBe('2ND  MUM LEADS 188');
  });
  it('leading: the gap to second', () => {
    expect(rivalStripText(four, 'mum', opts)).toBe('1ST  +12 ON DAD');
  });
  it('a gap can be written in the game\'s units', () => {
    const rows = [row('me', 'Me', 8000, '8.00s'), row('dad', 'Dad', 8340, '8.34s')];
    const o = { direction: 'lower-wins' as const, gapText: (d: number) => `${(d / 1000).toFixed(2)}s` };
    expect(rivalStripText(rows, 'me', o)).toBe('1ST  +0.34s ON DAD');
    expect(rivalStripText(rows, 'dad', o)).toBe('2ND  ME LEADS 8.00s');
  });
  it('tied for the lead', () => {
    expect(rivalStripText([row('me', 'Me', 5), row('dad', 'Dad', 5)], 'me', opts)).toBe('1ST  TIED DAD');
  });
  it('nobody has scored', () => {
    expect(rivalStripText([row('me', 'Me', null), row('dad', 'Dad', null)], 'me', opts)).toBe('NO SCORES YET');
  });
  it('no result of my own yet', () => {
    expect(rivalStripText([row('me', 'Me', null), row('dad', 'Dad', 70)], 'me', opts)).toBe('--  DAD LEADS 70');
  });
  it('the player above is the nearest strictly better one when places tie', () => {
    const rows = [row('me', 'Me', 50), row('x', 'Xi', 50), row('dad', 'Dad', 70), row('mum', 'Mum', 90)];
    expect(rivalStripText(rows, 'me', opts)).toBe('3RD  DAD 70  MUM LEADS 90');
    expect(rivalStripText(rows, 'x', opts)).toBe('3RD  DAD 70  MUM LEADS 90');
  });
  it('lower wins ranks the other way', () => {
    const rows = [row('me', 'Me', 30, '30'), row('dad', 'Dad', 20, '20')];
    expect(rivalStripText(rows, 'me', { direction: 'lower-wins' })).toBe('2ND  DAD LEADS 20');
  });
  it('alone: your score and the par', () => {
    const me = [row('me', 'Me', 143)];
    expect(rivalStripText(me, 'me', { ...opts, par: 180 })).toBe('YOU 143  PAR 180');
    expect(rivalStripText(me, 'me', { ...opts, par: 18000, parText: '18.0s' })).toBe('YOU 143  PAR 18.0s');
    expect(rivalStripText([row('me', 'Me', null)], 'me', { ...opts, par: 180 })).toBe('YOU --  PAR 180');
    expect(rivalStripText(me, 'me', opts)).toBe('YOU 143');
  });
  it('cuts long names to stay within 30 characters, and in a narrower strip', () => {
    const rows = [row('me', 'Alexandria', 143, '143 pts'), row('dad', 'Bartholomew', 176, '176 pts'), row('mum', 'Christabelle', 188, '188 pts')];
    const s = rivalStripText(rows, 'me', opts);
    expect(s.length).toBeLessThanOrEqual(30);
    expect(s.startsWith('3RD')).toBe(true);
    expect(s).toContain('LEADS 188 pts');
    expect(s).toBe('3RD  CHRISTABELL LEADS 188 pts'); // the player above is dropped, not names cut to nothing
    expect(rivalStripText(rows, 'me', { ...opts, maxChars: 22 })).toBe('3RD  CHR LEADS 188 pts');
    expect(rivalStripText(rows, 'me', { ...opts, maxChars: 24 }).length).toBeLessThanOrEqual(24);
  });
  it('twelve rows still read', () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(`p${i}`, `Player${i}`, 100 - i * 3));
    expect(rivalStripText(rows, 'p7', opts).length).toBeLessThanOrEqual(30);
    expect(rivalStripText(rows, 'p7', opts).startsWith('8TH  ')).toBe(true);
  });
});

describe('the stage board order', () => {
  it('keeps rows that share a place in the order the board already shows', () => {
    const rows = [{ id: 'a', place: 1 }, { id: 'd', place: 2 }, { id: 'c', place: 2 }, { id: 'b', place: 2 }, { id: 'e', place: 5 }];
    expect(holdTies(null, rows)).toEqual(['a', 'd', 'c', 'b', 'e']);
    expect(holdTies(['a', 'b', 'c', 'd', 'e'], rows)).toEqual(['a', 'b', 'c', 'd', 'e']);
    // a real change of place still moves the row; a newcomer to the group goes after the ones held
    expect(holdTies(['e', 'b', 'c', 'a'], rows)).toEqual(['a', 'b', 'c', 'd', 'e']);
    // rows with no place are left in the order given
    expect(holdTies(['y', 'x'], [{ id: 'x', place: null }, { id: 'y', place: null }])).toEqual(['x', 'y']);
  });
  it('takes a new order up at most once every RESORT_MS, so rows never stop half way through a swap', () => {
    let o = settleOrder(null, ['a', 'b', 'c'], 1000);
    expect(o.ids).toEqual(['a', 'b', 'c']);
    // The first change is taken up at once (nothing moved recently).
    o = settleOrder(o, ['b', 'a', 'c'], 1016);
    expect(o).toEqual({ ids: ['b', 'a', 'c'], since: 1016 });
    // Two close rivals swapping on every frame: the board holds until the last move is long done.
    o = settleOrder(o, ['a', 'b', 'c'], 1032);
    o = settleOrder(o, ['b', 'a', 'c'], 1048);
    o = settleOrder(o, ['a', 'b', 'c'], 1016 + RESORT_MS - 1);
    expect(o).toEqual({ ids: ['b', 'a', 'c'], since: 1016 });
    o = settleOrder(o, ['a', 'b', 'c'], 1016 + RESORT_MS);
    expect(o).toEqual({ ids: ['a', 'b', 'c'], since: 1016 + RESORT_MS });
    // The same order again changes nothing, however long it lasts.
    expect(settleOrder(o, ['a', 'b', 'c'], 99_000)).toBe(o);
  });
  it('takes a joiner, a leaver and a clock that went back at once', () => {
    const o = settleOrder(settleOrder(null, ['a', 'b'], 0), ['b', 'a'], 10);
    expect(settleOrder(o, ['b', 'a', 'c'], 20).ids).toEqual(['b', 'a', 'c']);
    expect(settleOrder(o, ['a'], 20).ids).toEqual(['a']);
    expect(settleOrder(o, ['a', 'b'], 5).ids).toEqual(['a', 'b']);
  });
});

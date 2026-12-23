// The characters a player can be: twelve athletes and twelve animals. Ids are on the wire
// (PlayerInfo.character, hello.character, the 'character' message); the art is
// in src/minigames/pixel/characters. The room holds MAX_PLAYERS (12) players,
// so there is always a free character for a new player.

export const CHARACTERS = [
  { id: 'swimmer', name: 'Swimmer', sport: 'Swimming' },
  { id: 'hockey', name: 'Hockey', sport: 'Ice hockey' },
  { id: 'curler', name: 'Curler', sport: 'Curling' },
  { id: 'skier', name: 'Skier', sport: 'Skiing' },
  { id: 'rugby', name: 'Rugby', sport: 'Rugby' },
  { id: 'footballer', name: 'Striker', sport: 'Football' },
  { id: 'archer', name: 'Archer', sport: 'Archery' },
  { id: 'batter', name: 'Slugger', sport: 'Baseball' },
  { id: 'cyclist', name: 'Cyclist', sport: 'Cycling' },
  { id: 'sprinter', name: 'Sprinter', sport: 'Sprinting' },
  { id: 'tennis', name: 'Tennis', sport: 'Tennis' },
  { id: 'hoops', name: 'Hoops', sport: 'Basketball' },
  { id: 'dog', name: 'Dog', sport: 'Animal' },
  { id: 'cat', name: 'Cat', sport: 'Animal' },
  { id: 'rabbit', name: 'Rabbit', sport: 'Animal' },
  { id: 'fox', name: 'Fox', sport: 'Animal' },
  { id: 'bear', name: 'Bear', sport: 'Animal' },
  { id: 'panda', name: 'Panda', sport: 'Animal' },
  { id: 'pig', name: 'Pig', sport: 'Animal' },
  { id: 'frog', name: 'Frog', sport: 'Animal' },
  { id: 'duck', name: 'Duck', sport: 'Animal' },
  { id: 'penguin', name: 'Penguin', sport: 'Animal' },
  { id: 'raccoon', name: 'Raccoon', sport: 'Animal' },
  { id: 'monkey', name: 'Monkey', sport: 'Animal' },
] as const;

export type CharacterId = (typeof CHARACTERS)[number]['id'];

export const CHARACTER_IDS: readonly CharacterId[] = CHARACTERS.map((c) => c.id);

// The pages of the picker and of the stage's title parade.
export const CHARACTER_PAGES = [
  { title: 'Athletes', characters: CHARACTERS.slice(0, 12) },
  { title: 'Animals', characters: CHARACTERS.slice(12) },
] as const;
export function characterPage(id: string | undefined): number {
  return Math.max(0, CHARACTER_PAGES.findIndex((p) => p.characters.some((c) => c.id === id)));
}

export function isCharacterId(v: unknown): v is CharacterId {
  return typeof v === 'string' && (CHARACTER_IDS as readonly string[]).includes(v);
}

// The character a new player gets: their preference if it is free, otherwise
// the first free one in list order. `taken` holds the other players' characters.
export function pickCharacter(preferred: unknown, taken: Iterable<string>): CharacterId {
  const used = new Set(taken);
  if (isCharacterId(preferred) && !used.has(preferred)) return preferred;
  return CHARACTER_IDS.find((id) => !used.has(id)) ?? CHARACTER_IDS[0]!;
}

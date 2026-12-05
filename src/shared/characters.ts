// The twelve sports characters a player can be. Ids are on the wire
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
] as const;

export type CharacterId = (typeof CHARACTERS)[number]['id'];

export const CHARACTER_IDS: readonly CharacterId[] = CHARACTERS.map((c) => c.id);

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

// Stands in for scripts/game-logic.mjs, which loads the rules the Node way, when the bots are built into the
// practice page (vite.config.ts). test/practice/practice.test.ts checks that the two have the same games.
export async function loadLogic(): Promise<Record<string, unknown>> {
  const found = import.meta.glob('../minigames/{fuse,crossfire,power,doodle,imposter,sneak,quickfire,bagsy,pindrop,roast,goodboy,poodle,bowls,headcount,orderup,chop,spud,tray,halves,hotpot,football}/logic.ts');
  const entries = await Promise.all(Object.entries(found).map(async ([path, load]) => [path.split('/').at(-2)!, await load()] as const));
  return Object.fromEntries(entries);
}

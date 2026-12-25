// (The practice page's build uses src/practice/game-logic.ts in place of this file: keep the two lists the same.)
// Loads the rules of Fuse, Crossfire, Power Struggle, Foldover and the later show, animal and cooking games (src/minigames/<id>/logic.ts) into a
// plain Node script, so the e2e test and the bots run the very code the phones run instead of
// a copy of it. No dependency and no build: Node strips the TypeScript types itself (22.18+),
// and the small resolve hook below only adds the ".ts" the sources leave off their relative
// imports (the app's bundler does not need it).
//
//   import { loadLogic } from './game-logic.mjs';
//   const { fuse, crossfire, power, doodle } = await loadLogic();
import { registerHooks } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let registered = false;

export async function loadLogic() {
  if (!registered) {
    registered = true;
    registerHooks({
      resolve(specifier, context, next) {
        if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z]+$/.test(specifier)) {
          try {
            return next(`${specifier}.ts`, context);
          } catch {
            // fall through to the plain specifier
          }
        }
        return next(specifier, context);
      },
    });
  }
  const load = (id) => import(pathToFileURL(join(root, 'src/minigames', id, 'logic.ts')).href);
  const [fuse, crossfire, power, doodle, imposter, sneak, quickfire, bagsy, pindrop, roast, goodboy, poodle, bowls, headcount, orderup, chop, spud, tray, halves, hotpot, football] = await Promise.all([load('fuse'), load('crossfire'), load('power'), load('doodle'), load('imposter'), load('sneak'), load('quickfire'), load('bagsy'), load('pindrop'), load('roast'), load('goodboy'), load('poodle'), load('bowls'), load('headcount'), load('orderup'), load('chop'), load('spud'), load('tray'), load('halves'), load('hotpot'), load('football')]);
  return { fuse, crossfire, power, doodle, imposter, sneak, quickfire, bagsy, pindrop, roast, goodboy, poodle, bowls, headcount, orderup, chop, spud, tray, halves, hotpot, football };
}

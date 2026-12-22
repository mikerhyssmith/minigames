import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The stage bundle must not contain any game: stage views are loaded lazily
// through src/minigames/stage-views.ts, and the rest of the stage may import
// only the registry, meta and types from src/minigames.
describe('stage imports', () => {
  const dir = join(__dirname, '../../src/stage');
  const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f));

  it('imports nothing from a game folder or the kit', () => {
    const allowed = new Set(['setup', 'meta', 'types', 'stage-views', 'pixel']);
    for (const f of files) {
      const src = readFileSync(join(dir, f), 'utf8');
      for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)[^'"\n]*from\s+['"]([^'"]+)['"]/g)) {
        const spec = m[1]!;
        const hit = /minigames\/([^'"]*)/.exec(spec);
        if (!hit) continue;
        expect(allowed.has(hit[1]!), `${f} imports ${spec}`).toBe(true);
      }
      expect(src, `${f} has a static import of a game`).not.toMatch(/from\s+['"][^'"]*minigames\/(tiles|rail|beam|kit)\b/);
    }
  });

  it('keeps the stage view registry lazy', () => {
    const src = readFileSync(join(__dirname, '../../src/minigames/stage-views.ts'), 'utf8');
    const imports = [...src.matchAll(/^import\s.*$/gm)].map((m) => m[0]);
    expect(imports.every((i) => i.startsWith('import type'))).toBe(true);
    expect(src).toMatch(/\(\) => import\('\.\/tiles\/stage'\)/);
  });
});

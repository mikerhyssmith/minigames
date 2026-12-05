import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

// Agent worktrees live under .claude/worktrees and hold a full copy of the
// repo, tests included. Without this exclude Vitest runs those copies too.
export default mergeConfig(
  viteConfig,
  defineConfig({ test: { exclude: [...configDefaults.exclude, '.claude/**'] } }),
);

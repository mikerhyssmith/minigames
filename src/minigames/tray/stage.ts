// To be written: docs/cooking.md.
import type { StageContext, StageViewInstance } from '../types';

export function mountStage(_container: HTMLElement, _ctx: StageContext): StageViewInstance {
  return { destroy() {} };
}

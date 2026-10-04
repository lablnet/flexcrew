import type { SubagentTone } from '../../lib/subagents.js';

/** Badge classes for each role family, shared by the panel, the transcript card and the pane. */
export const SUBAGENT_TONE_CLASSES: Record<SubagentTone, string> = {
  code: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
  explore: 'bg-sky-500/10 border-sky-500/20 text-sky-400',
  review: 'bg-purple-500/10 border-purple-500/20 text-purple-400',
  test: 'bg-amber-500/10 border-amber-500/20 text-amber-400',
  default: 'bg-brand/10 border-brand/20 text-brand-light',
};

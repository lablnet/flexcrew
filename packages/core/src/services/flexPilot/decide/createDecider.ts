/**
 * Pick a decider from a setting: `local` (the default, offline) or
 * `structured:<model id>` (JSON answers from a chat model the host can
 * create). Backends that need a vendor's own decisions service are named so
 * a setting for them fails clearly instead of silently using another one.
 */

import type { Decider } from './decider.js';
import { localDecider } from './localDecider.js';
import { StructuredDecider, type DecisionModel } from './structuredDecider.js';

export const DECIDER_KINDS: Readonly<Record<string, 'local' | 'structured' | 'unavailable'>> = {
  local: 'local',
  heuristic: 'local',
  none: 'local',
  structured: 'structured',
  openai: 'unavailable',
  'openai-decisions': 'unavailable',
  decisions: 'unavailable',
  jev: 'unavailable',
  typesafe: 'unavailable',
  nemotron: 'unavailable',
};

export interface DeciderFactoryDeps {
  /** A decision model for a model id, or null when the host cannot create it. */
  modelFor(modelId: string): DecisionModel | null;
}

/** The decider a spec names. Throws for an unknown, unavailable or unusable spec; never falls back silently. */
export function createDecider(spec: string, deps: DeciderFactoryDeps): Decider {
  const trimmed = spec.trim();
  const colon = trimmed.indexOf(':');
  const kind = (colon < 0 ? trimmed : trimmed.slice(0, colon)).toLowerCase();
  const rest = colon < 0 ? '' : trimmed.slice(colon + 1).trim();
  const resolved = Object.hasOwn(DECIDER_KINDS, kind) ? DECIDER_KINDS[kind] : undefined;
  if (!resolved) throw new Error(`unknown decider '${kind}'; known: ${Object.keys(DECIDER_KINDS).sort().join(', ')}`);
  if (resolved === 'unavailable') throw new Error(`decider '${kind}' is not available in this build`);
  if (resolved === 'local') return localDecider;
  if (!rest) throw new Error('structured needs a model: structured:<model id>');
  const model = deps.modelFor(rest);
  if (!model) throw new Error(`no decision model '${rest}'`);
  return new StructuredDecider(model);
}

import type { EffortLevel } from '../../types/core.js';

/**
 * How much effort a model puts into an answer: more thinking and more careful tool use at higher
 * levels, fewer tokens at lower ones.
 *
 * This replaces the old meaning of `effort`, which only changed the sampling temperature (and did
 * nothing on Claude 5 models, which reject a custom temperature). Each provider has its own control:
 * - Anthropic: `output_config.effort` (`low` … `max`) with adaptive thinking.
 * - OpenAI reasoning models (o-series, GPT-5 family): `reasoning.effort` (`low` … `high`).
 * - Claude Code CLI: `--effort <level>`.
 * Other providers and models have no control, so the composer hides the menu for them.
 *
 * Model support follows Anthropic's and OpenAI's published API docs (checked December 2026). A
 * model missing from the lists below gets no effort, never a guessed parameter that would fail.
 * Pure and Node-free: the renderer imports it.
 */

/** Every level, lowest first. */
export const EFFORT_LEVELS: readonly EffortLevel[] = ['low', 'medium', 'high', 'xhigh', 'max'];

export const EFFORT_LABELS: Record<EffortLevel, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Max',
};

export function isEffortLevel(value: unknown): value is EffortLevel {
  return typeof value === 'string' && (EFFORT_LEVELS as readonly string[]).includes(value);
}

const ALL: EffortLevel[] = ['low', 'medium', 'high', 'xhigh', 'max'];
const NO_XHIGH: EffortLevel[] = ['low', 'medium', 'high', 'max'];
const BASIC: EffortLevel[] = ['low', 'medium', 'high'];

/** Claude models and the effort levels each accepts. Earlier models (Sonnet/Haiku 4.5, Claude 3) have none. */
function anthropicLevels(name: string): EffortLevel[] {
  const model = name.toLowerCase();
  if (/^claude-(fable|mythos)-/.test(model)) return ALL;
  if (/^claude-(opus|sonnet|haiku)-5(-|$)/.test(model)) return ALL;
  if (/^claude-opus-4-[78](-|$)/.test(model)) return ALL;
  if (/^claude-(opus|sonnet)-4-6(-|$)/.test(model)) return NO_XHIGH;
  if (/^claude-opus-4-5(-|$)/.test(model)) return BASIC;
  return [];
}

/** Claude models that think only when asked: effort then also turns on adaptive thinking. */
function anthropicNeedsAdaptiveThinking(name: string): boolean {
  return /^claude-(opus-4-[678]|sonnet-4-6)(-|$)/.test(name.toLowerCase());
}

/** OpenAI reasoning models take `reasoning.effort`; chat models reject it. */
function openAILevels(name: string): EffortLevel[] {
  return /^(o\d|gpt-5)/.test(name.toLowerCase()) ? BASIC : [];
}

function split(model: string): { provider: string; name: string } {
  const separator = model.indexOf(':');
  return separator > 0 ? { provider: model.slice(0, separator), name: model.slice(separator + 1) } : { provider: '', name: model };
}

/** The effort levels `model` (`provider:model`) accepts, lowest first; empty when it has no effort control. */
export function supportedEffortLevels(model: string): EffortLevel[] {
  const { provider, name } = split(model);
  if (provider === 'anthropic') return anthropicLevels(name);
  if (provider === 'openai') return openAILevels(name);
  if (provider === 'claude-cli') return ALL;
  return [];
}

/**
 * The level actually sent for a requested one: itself when supported, otherwise the nearest lower
 * level the model has (Max on a model without it becomes High), or undefined when it has none.
 */
export function effectiveEffort(model: string, requested: EffortLevel | undefined): EffortLevel | undefined {
  if (!requested) return undefined;
  const supported = supportedEffortLevels(model);
  if (!supported.length) return undefined;
  if (supported.includes(requested)) return requested;
  const below = EFFORT_LEVELS.slice(0, EFFORT_LEVELS.indexOf(requested)).reverse();
  return below.find(level => supported.includes(level)) ?? supported[0];
}

/** Options for `ChatAnthropic`: the effort, and adaptive thinking where the model does not think by default. */
export function anthropicEffortOptions(name: string, requested: EffortLevel | undefined): {
  outputConfig?: { effort: EffortLevel };
  thinking?: { type: 'adaptive' };
} {
  const effort = effectiveEffort(`anthropic:${name}`, requested);
  if (!effort) return {};
  return {
    outputConfig: { effort },
    ...(anthropicNeedsAdaptiveThinking(name) ? { thinking: { type: 'adaptive' as const } } : {}),
  };
}

/** Options for `ChatOpenAI` on a reasoning model. */
export function openAIEffortOptions(name: string, requested: EffortLevel | undefined): { reasoning?: { effort: 'low' | 'medium' | 'high' } } {
  const effort = effectiveEffort(`openai:${name}`, requested);
  return effort === 'low' || effort === 'medium' || effort === 'high' ? { reasoning: { effort } } : {};
}

/** Command-line arguments that set effort for a local CLI agent. */
export function cliEffortArgs(agentId: string, requested: EffortLevel | undefined): string[] {
  const effort = effectiveEffort(`${agentId}:default`, requested);
  return effort && agentId === 'claude-cli' ? ['--effort', effort] : [];
}

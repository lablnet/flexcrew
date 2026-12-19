/**
 * Which model plans for Flex Pilot and when it may not call one. Flex Pilot works on its own,
 * whatever chat is open (or none): it uses the "Model for Flex Pilot" setting, else the default
 * model from Settings. A named model is used only while it is one of the models Settings offers (so
 * a stale or mistyped name never reaches a provider), and never in private mode, where everything
 * stays with the private model. Pure.
 */
import { breachedLimit, findBudgetBreach, type UsageLimits, type UsageTotals } from '../../budget/usageBudget.js';

export interface PilotModelChoiceInput {
  /** The default model from Settings (the private model in private mode), `provider:model`. */
  defaultModel: string;
  /** The "Model for Flex Pilot" setting; empty for the default. */
  chosen?: string;
  /** The models Settings offers; when absent, only the default is used. */
  offered?: readonly string[];
  privateMode?: boolean;
}

export interface PilotModelChoice {
  /** The model to plan with; null when Settings has no usable model yet. */
  model: string | null;
  /** Why the setting was not followed, for the user. */
  note?: string;
}

/** The model id Settings gives when no provider is set up: no model at all for Flex Pilot. */
const SETUP_REQUIRED = /:setup-required$/;

function usable(model: string | undefined): string | null {
  const name = model?.trim();
  return name && name.includes(':') && !SETUP_REQUIRED.test(name) ? name : null;
}

export function choosePilotModel(input: PilotModelChoiceInput): PilotModelChoice {
  const fallback = usable(input.defaultModel);
  const chosen = input.chosen?.trim();
  if (!chosen || chosen === fallback) return { model: fallback };
  if (input.privateMode) return { model: fallback, note: 'private mode uses the private model' };
  if (!input.offered?.includes(chosen)) return { model: fallback, note: `${chosen} is not one of your enabled models, so the default model is used` };
  return { model: chosen };
}

/**
 * Why Flex Pilot may not call its model now, or null. Its calls count toward today's limits from
 * Settings (a run is not a chat, so the per-chat limits do not apply), and at a limit a run ends
 * with this reason instead of waiting: nobody is in a chat to resume it.
 */
export function pilotLimitProblem(limits: UsageLimits, today: UsageTotals): string | null {
  const breach = findBudgetBreach({ dayTokens: limits.dayTokens, dayUsd: limits.dayUsd }, { tokens: 0, usd: 0 }, today);
  if (!breach) return null;
  return `today's limit of ${breachedLimit(breach)} is reached; raise it in Settings to use Flex Pilot today`;
}

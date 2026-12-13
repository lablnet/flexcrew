/**
 * Which model plans for Flex Pilot: the open chat's own, unless the user named another in
 * Settings. A named model is used only while it is one of the models Settings offers (so a stale
 * or mistyped name never reaches a provider), and never in private mode, where everything stays
 * with the chat's model. Pure.
 */

export interface PilotModelChoiceInput {
  /** The open chat's model, `provider:model`. */
  chatModel: string;
  /** The "Model for Flex Pilot" setting; empty for the chat's own. */
  chosen?: string;
  /** The models Settings offers; when absent, only the chat's own is used. */
  offered?: readonly string[];
  privateMode?: boolean;
}

export interface PilotModelChoice {
  model: string;
  /** Why the setting was not followed, for the user. */
  note?: string;
}

export function choosePilotModel(input: PilotModelChoiceInput): PilotModelChoice {
  const chosen = input.chosen?.trim();
  if (!chosen || chosen === input.chatModel) return { model: input.chatModel };
  if (input.privateMode) return { model: input.chatModel, note: 'private mode uses the chat\'s own model' };
  if (!input.offered?.includes(chosen)) return { model: input.chatModel, note: `${chosen} is not one of your enabled models, so the chat's model is used` };
  return { model: chosen };
}

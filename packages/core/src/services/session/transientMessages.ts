import type { BaseMessage } from '@langchain/core/messages';

/** Older builds checkpointed these generated per-turn suggestions as system messages. */
export const LEGACY_SKILL_PROMPT_PREFIX = 'Task-relevant skill suggestions:\n## Available skills\n';

export function isLegacySkillPrompt(message: BaseMessage): boolean {
  return message.getType() === 'system' && typeof message.content === 'string' &&
    message.content.startsWith(LEGACY_SKILL_PROMPT_PREFIX);
}

/** Prefix of the per-turn project/attachment context that `invoke.ts` prepends to the model input. */
export const PROJECT_CONTEXT_PREFIX = 'Current project context:\n';

/**
 * That context is rebuilt every turn, so keeping a copy in saved history only bloats the prompt and
 * shows the attached files' full text in the chat. Also drops copies saved by earlier builds.
 */
export function isProjectContextPrompt(message: BaseMessage): boolean {
  return message.getType() === 'system' && typeof message.content === 'string' &&
    message.content.startsWith(PROJECT_CONTEXT_PREFIX);
}

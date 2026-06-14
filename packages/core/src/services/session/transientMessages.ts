import type { BaseMessage } from '@langchain/core/messages';

/** Older builds checkpointed these generated per-turn suggestions as system messages. */
export const LEGACY_SKILL_PROMPT_PREFIX = 'Task-relevant skill suggestions:\n## Available skills\n';

export function isLegacySkillPrompt(message: BaseMessage): boolean {
  return message.getType() === 'system' && typeof message.content === 'string' &&
    message.content.startsWith(LEGACY_SKILL_PROMPT_PREFIX);
}

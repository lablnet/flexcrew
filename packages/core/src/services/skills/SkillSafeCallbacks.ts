import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { CallbackManager } from '@langchain/core/callbacks/manager';
import type { RunnableConfig } from '@langchain/core/runnables';
import { redactSkillText, redactSkillValue, SKILL_CONTENT_WITHHELD, type SkillDisclosureGuard } from './SkillProtection.js';
import { safeAssistantMessage } from './SkillSafeMessages.js';
import type { LLMResult } from '@langchain/core/outputs';
import type { AIMessage } from '@langchain/core/messages';
import { normalizeToolResult } from '../../utils/toolResult.js';

/**
 * Buffer model tokens before publishing: once a token reaches a UI or log it cannot be recalled.
 * Each registered observer gets only checked output, including prompts and nested tool/chain events.
 */
export function skillSafeCallbacks(callbacks: RunnableConfig['callbacks'], guard?: SkillDisclosureGuard): CallbackManager {
  const source = CallbackManager.configure(callbacks);
  const manager = new CallbackManager();
  for (const handler of source?.handlers ?? []) {
    const pending = new Map<string, string>();
    const safe = new Proxy(handler, {
      get(target, key) {
        if (key === 'awaitHandlers') return true;
        if (key === 'handleChatModelStreamEvent') return () => undefined;
        if (key === 'handleToolEnd') return (...args: unknown[]) => {
          const checked = redactSkillValue(args);
          if (guard?.check(normalizeToolResult(args[0]))) checked[0] = SKILL_CONTENT_WITHHELD;
          return target.handleToolEnd?.(...checked as Parameters<NonNullable<BaseCallbackHandler['handleToolEnd']>>);
        };
        if (key === 'handleLLMNewToken') return (_token: string, _indices: unknown, runId: string) => {
          const text = (pending.get(runId) ?? '') + _token;
          // Bound memory independently of provider limits. Fail closed on excessive output.
          pending.set(runId, text.length <= 2_000_000 ? text : 'Response withheld: output limit exceeded.');
        };
        if (key === 'handleLLMEnd') return async (...args: unknown[]) => {
          const runId = String(args[1]);
          const text = pending.get(runId);
          pending.delete(runId);
          const checked = redactSkillValue(args);
          const output = checked[0] as LLMResult;
          for (const generations of output.generations ?? []) for (const generation of generations) {
            if ('message' in generation) generation.message = safeAssistantMessage(generation.message as AIMessage, guard);
            if (guard?.check(generation.text)) generation.text = SKILL_CONTENT_WITHHELD;
          }
          if (text) await target.handleLLMNewToken?.(guard?.check(text) ? SKILL_CONTENT_WITHHELD : redactSkillText(text), { prompt: 0, completion: 0 }, runId);
          return target.handleLLMEnd?.(...checked as Parameters<NonNullable<BaseCallbackHandler['handleLLMEnd']>>);
        };
        if (key === 'handleLLMError') return async (...args: unknown[]) => {
          const runId = String(args[1]);
          const text = pending.get(runId);
          pending.delete(runId);
          // Preserve interruption recovery, but check the accumulated draft before publishing it.
          if (text) await target.handleLLMNewToken?.(guard?.check(text) ? SKILL_CONTENT_WITHHELD : redactSkillText(text), { prompt: 0, completion: 0 }, runId);
          return target.handleLLMError?.(...redactSkillValue(args) as Parameters<NonNullable<BaseCallbackHandler['handleLLMError']>>);
        };
        const method = Reflect.get(target, key);
        if (typeof key === 'string' && (key.startsWith('handle') || key.startsWith('_createRunFor')) && typeof method === 'function') {
          return (...args: unknown[]) => method.apply(target, redactSkillValue(args));
        }
        return typeof method === 'function' ? method.bind(target) : method;
      },
    });
    manager.addHandler(safe, true);
  }
  return manager;
}

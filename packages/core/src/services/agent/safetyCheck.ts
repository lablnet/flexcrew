import { createChatModel } from '../../llm/factory.js';
import { extractTextContent } from '../../utils/messageContent.js';
import type { AgentConfig } from '../../types/core.js';

interface CheckingAgent {
  config: AgentConfig;
  askSideQuestion(prompt: string): Promise<string>;
  context: { state: { messages: Array<{ getType(): string; content: unknown }> } };
}

/** The user's most recent message in this chat, as plain text. */
export function lastUserRequest(agent: CheckingAgent): string {
  const message = [...agent.context.state.messages].reverse().find(entry => entry.getType() === 'human');
  return message ? extractTextContent(message.content as never) : '';
}

/**
 * Ask `chosen` (a `provider:model` id) a one-off question without tools. Empty, or the chat's own
 * model, means the chat's side question, so it works with every provider. A model that cannot be
 * created throws; callers decide what that means for them.
 */
export async function askWithModel(agent: CheckingAgent, chosen: string | undefined, prompt: string): Promise<string> {
  const id = chosen?.trim();
  if (!id || id === agent.config.model) return agent.askSideQuestion(prompt);
  const model = createChatModel({ ...agent.config, stream: false }, id);
  return extractTextContent((await model.invoke([{ role: 'user', content: prompt }])).content);
}

/**
 * Ask the Auto mode safety-check model. By default that is the chat's own model; the "Safety check
 * model" setting names another one. A setting that names a model which cannot be created throws,
 * and the caller treats that as "ask the user".
 */
export async function askSafetyCheck(agent: CheckingAgent, prompt: string): Promise<string> {
  return askWithModel(agent, agent.config.safetyCheckModel, prompt);
}

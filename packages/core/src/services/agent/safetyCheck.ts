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
 * Ask the Auto mode safety-check model. By default that is the chat's own model, so Auto mode
 * works with every provider; the "Safety check model" setting names another one. A setting that
 * names a model which cannot be created throws, and the caller treats that as "ask the user".
 */
export async function askSafetyCheck(agent: CheckingAgent, prompt: string): Promise<string> {
  const chosen = agent.config.safetyCheckModel?.trim();
  if (!chosen || chosen === agent.config.model) return agent.askSideQuestion(prompt);
  const model = createChatModel({ ...agent.config, stream: false }, chosen);
  return extractTextContent((await model.invoke([{ role: 'user', content: prompt }])).content);
}

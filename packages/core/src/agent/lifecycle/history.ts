import { HumanMessage } from '@langchain/core/messages';
import { AgentRuntime } from '../../types/agent_runtime.js';
import type { MessageAttachment } from '../../types/attachment.js';
import { sanitizeMessageHistory } from '../../services/session/sanitizeMessageHistory.js';
import { isImageAttachment, readAttachmentBase64 } from '../../services/attachment/attachmentStore.js';

/**
 * Save history.
 *
 * @param agent Agent runtime state
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function saveHistory(agent: AgentRuntime): void {
  if (!agent.config.persistHistory) return;
  const messages = sanitizeMessageHistory(agent.context.state.messages);
  agent.sessionStore.save(agent.sessionName, messages);
}

/**
 * Build message content for HumanMessage supporting text and multimodal image_url blocks.
 */
export function buildUserMessageContent(
  userInput: string,
  attachments?: MessageAttachment[]
): string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> {
  if (!attachments || attachments.length === 0) {
    return userInput;
  }

  const imageAttachments = attachments.filter(
    (att) => att.kind === 'image' || isImageAttachment(att.name, att.mimeType)
  );

  if (imageAttachments.length === 0) {
    return userInput;
  }

  const contentParts: Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> = [];

  if (userInput && userInput.trim()) {
    contentParts.push({ type: 'text', text: userInput });
  }

  for (const img of imageAttachments) {
    const b64 = readAttachmentBase64(img.storedPath);
    if (b64) {
      const mime = img.mimeType || 'image/png';
      contentParts.push({
        type: 'image_url',
        image_url: {
          url: `data:${mime};base64,${b64}`,
        },
      });
    }
  }

  return contentParts.length > 0 ? contentParts : userInput;
}

/**
 * Append the user's message and persist immediately (before the agent runs).
 * Ensures conversation history survives crashes, interrupts, and errors.
 */
export function persistUserTurn(
  agent: AgentRuntime,
  userInput: string,
  attachments?: MessageAttachment[]
): void {
  if (!agent.config.persistHistory) return;

  const content = buildUserMessageContent(userInput, attachments);
  const userMessage = attachments?.length
    ? new HumanMessage({ content: content as any, additional_kwargs: { attachments } })
    : new HumanMessage(userInput);

  agent.context.state.messages.push(userMessage);
  saveHistory(agent);
}

/**
 * Load history.
 *
 * @param agent Agent runtime state
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function loadHistory(agent: AgentRuntime): void {
  if (!agent.config.persistHistory) return;

  const messages = agent.sessionStore.load(agent.sessionName);
  if (messages) {
    agent.context.state.messages = sanitizeMessageHistory(messages);
  }
}

/**
 * List sessions.
 *
 * @param agent Agent runtime state
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Array of sessions
 */
export function listSessions(agent: AgentRuntime) {
  return agent.sessionStore.list();
}

/**
 * Load session.
 *
 * @param agent Agent runtime state
 * @param name Session name
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Boolean indicating success
 */
export function loadSession(agent: AgentRuntime, name: string): boolean {
  const messages = agent.sessionStore.load(name);
  if (!messages) return false;
  agent.context.state.messages = sanitizeMessageHistory(messages);
  agent.setSessionName(name);
  agent.config.sessionName = name;
  return true;
}

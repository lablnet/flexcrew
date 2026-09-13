import { randomUUID } from 'node:crypto';
import { HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { ensureMessageIds } from '../../services/session/conversationBranches.js';
import { AgentRuntime } from '../../types/agent_runtime.js';
import type { MessageAttachment } from '../../types/attachment.js';
import { sanitizeMessageHistory } from '../../services/session/sanitizeMessageHistory.js';
import { isImageAttachment, readAttachmentBase64 } from '../../services/attachment/attachmentStore.js';

/** Older chats may hold messages saved before ids were assigned; give them ids so they can be branched. */
function withMessageIds(messages: BaseMessage[]): BaseMessage[] {
  ensureMessageIds(messages);
  return messages;
}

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
  if (agent.storageProvider?.sessions) {
    agent.storageProvider.sessions.save(agent.sessionName, messages);
  } else {
    agent.sessionStore.save(agent.sessionName, messages);
  }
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
  attachments?: MessageAttachment[],
  messageId?: string
): void {
  const content = buildUserMessageContent(userInput, attachments);
  // Every user message gets a stable id so edited versions of it can be tracked (see conversationBranches).
  const id = messageId || randomUUID();
  // When the turn started: the timeline matches file snapshots to turns by this time.
  const timestamp = new Date().toISOString();
  const userMessage = attachments?.length
    ? new HumanMessage({ content: content as any, id, additional_kwargs: { attachments, timestamp } })
    : new HumanMessage({ content: userInput, id, additional_kwargs: { timestamp } });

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
export function loadHistory(agent: AgentRuntime): void | Promise<void> {
  if (!agent.config.persistHistory) return;

  const messages = agent.storageProvider?.sessions.load(agent.sessionName) ?? agent.sessionStore.load(agent.sessionName);
  if (!messages) return;

  if (Array.isArray(messages)) {
    agent.context.state.messages = withMessageIds(sanitizeMessageHistory(messages));
    return;
  }

  return (messages as Promise<BaseMessage[] | null>).then((resolved) => {
    if (resolved) {
      agent.context.state.messages = withMessageIds(sanitizeMessageHistory(resolved));
    }
  });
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
  if (agent.storageProvider?.sessions) {
    return agent.storageProvider.sessions.list();
  }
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
export function loadSession(agent: AgentRuntime, name: string): boolean | Promise<boolean> {
  const messages = agent.storageProvider?.sessions.load(name) ?? agent.sessionStore.load(name);
  if (!messages) return false;

  if (Array.isArray(messages)) {
    agent.context.state.messages = withMessageIds(sanitizeMessageHistory(messages));
    agent.setSessionName(name);
    agent.config.sessionName = name;
    return true;
  }

  return (messages as Promise<BaseMessage[] | null>).then((resolved) => {
    if (!resolved) return false;
    agent.context.state.messages = withMessageIds(sanitizeMessageHistory(resolved));
    agent.setSessionName(name);
    agent.config.sessionName = name;
    return true;
  });
}

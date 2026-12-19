/**
 * Steering: a message the user sends while the agent is working, handed to the agent at its next
 * step instead of waiting for the turn to end. The host adds it here; the agent graph takes it
 * right before its next model call and it becomes an ordinary user message of the conversation.
 *
 * A message that the turn never got to (the turn ended first, or was stopped) is still the
 * host's: it clears what is left when the turn ends and sends the message the normal way. So a
 * message is delivered exactly once, by one of the two routes.
 *
 * The waiting messages live on the agent itself (`pendingSteering`), so they belong to exactly one
 * chat's agent and go when it does. The list is empty outside a turn.
 *
 * A steered message may carry files the host already staged and checked for this chat. Images go
 * to the model as pictures, like in any other user message; other files are named with their
 * stored path so the agent reads them with its tools.
 */
import type { MessageAttachment } from '../../types/attachment.js';

export interface SteeringMessage {
  /** The host's id for the message; it becomes the id of the user message in the conversation. */
  id: string;
  text: string;
  /** Files staged for this chat (validated by the host before they get here). */
  attachments?: MessageAttachment[];
}

export const STEERING_LIMITS = {
  /** Messages that can wait for the agent's next step at once. */
  waiting: 5,
  textChars: 20_000,
  /** Files on one steered message. */
  attachments: 10,
} as const;

/** What steering needs of an agent: the place its waiting messages are kept. */
export interface SteeringTarget {
  pendingSteering?: SteeringMessage[];
}

/**
 * Hand a message to an agent's running turn.
 *
 * @param agent The chat's agent
 * @param message The message
 * @returns False when it cannot be taken (no text and no files, too long, too many files, too many waiting, or already waiting)
 */
export function addSteering(agent: SteeringTarget, message: SteeringMessage): boolean {
  const text = message.text.trim();
  const attachments = message.attachments ?? [];
  const current = agent.pendingSteering ?? [];
  if (!message.id || (!text && attachments.length === 0) || text.length > STEERING_LIMITS.textChars) return false;
  if (attachments.length > STEERING_LIMITS.attachments) return false;
  if (current.length >= STEERING_LIMITS.waiting || current.some((item) => item.id === message.id)) return false;
  agent.pendingSteering = [...current, { id: message.id, text, ...(attachments.length ? { attachments: [...attachments] } : {}) }];
  return true;
}

/** Take everything waiting for an agent, oldest first; nothing is left waiting afterwards. */
export function takeSteering(agent: SteeringTarget): SteeringMessage[] {
  const taken = agent.pendingSteering ?? [];
  agent.pendingSteering = undefined;
  return taken;
}

/** Withdraw one waiting message (the user removed it). True when it was still waiting. */
export function withdrawSteering(agent: SteeringTarget, id: string): boolean {
  const current = agent.pendingSteering ?? [];
  const left = current.filter((item) => item.id !== id);
  if (left.length === current.length) return false;
  agent.pendingSteering = left;
  return true;
}

/** Whether anything is waiting for the agent's next step. */
export function hasSteering(agent: SteeringTarget): boolean {
  return (agent.pendingSteering?.length ?? 0) > 0;
}

/**
 * The note the model gets with a steered message, so it reads it as part of the running task and
 * not as a new one. It must also make sure the user is not left unanswered: Claude-style, the next
 * thing the model writes says it saw the message, and a question is answered before the turn ends.
 */
export const STEERING_NOTE =
  'The user sent this while you were working. Do not start over. ' +
  'In the next text you write, briefly acknowledge it in one short sentence (for example, say that you will answer the question at the end, or that you are changing course). ' +
  'If it changes the task, adjust what you are doing from here on; otherwise finish what you were doing. ' +
  'If it asks a question or asks for something extra, answer it or do it before you finish, and address it explicitly in your final reply. Never ignore it.';

/**
 * Text that tells the model which non-image files came with a steered message, so it can read them
 * with its tools. Images need no note: they are part of the message as pictures. Empty without files.
 */
export function steeredFilesNote(attachments: readonly MessageAttachment[] | undefined, isImage: (attachment: MessageAttachment) => boolean): string {
  const files = (attachments ?? []).filter((attachment) => !isImage(attachment));
  if (files.length === 0) return '';
  const lines = files.map((file) => `- ${file.kind === 'directory' ? '[folder] ' : ''}${file.name} → ${file.storedPath}`);
  return ['Files attached to this message (read them with your tools):', ...lines].join('\n');
}

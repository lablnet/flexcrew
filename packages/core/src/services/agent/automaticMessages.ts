/**
 * Messages a host sends into a chat by itself (a wake for finished background work, a finish
 * check, the automatic design check). They are user-role messages in the history, because that is how the model is told, but
 * they are not something the user wrote: hosts show them as a one-line notice, do not offer them
 * for editing, and do not treat them as the user speaking.
 */
import { isWakeMessage, wakeMessageSummary } from './backgroundWork.js';
import { isAutoCheckMessage } from '../design/autoCheck.js';
import { finishCheckSummary, isFinishCheckMessage } from './finishCheck.js';

/** Whether a message was sent by the host, not typed by the user. */
export function isAutomaticMessage(text: string): boolean {
  return isWakeMessage(text) || isFinishCheckMessage(text) || isAutoCheckMessage(text);
}

/** The one line a host shows for an automatic message, or null for a message the user wrote. */
export function automaticMessageSummary(text: string): string | null {
  if (isWakeMessage(text)) return wakeMessageSummary(text);
  if (isFinishCheckMessage(text)) return finishCheckSummary(text);
  if (isAutoCheckMessage(text)) return 'Design check: asked the agent to compare the build with the design';
  return null;
}

import {
  useMessageQueueApi,
  useMessageQueueHost,
  type MessageQueueApi,
  type MessageQueueHost,
  type QueuedMessage,
} from '@flexcrew/ui';
import type { MessageAttachment } from '../../../shared/types.js';
import type { ActiveTab } from './navigation.js';

/**
 * The shared message queue (`@flexcrew/ui`) as the desktop app uses it: attachments are files
 * already staged for the chat, and each message remembers the agent tab it was written on so a
 * later send applies that tab's workspace rules.
 */
export type DesktopQueuedMessage = QueuedMessage<MessageAttachment, ActiveTab>;
export type DesktopQueueApi = MessageQueueApi<MessageAttachment, ActiveTab>;
export type DesktopQueueHost = MessageQueueHost<MessageAttachment, ActiveTab>;

export const useDesktopQueue = (): DesktopQueueApi => useMessageQueueApi<MessageAttachment, ActiveTab>();
export const useDesktopQueueHost = (host: DesktopQueueHost | null): void => useMessageQueueHost(host);

/** Slash commands can switch or clear the chat, so the queue never makes them wait. */
export function isSlashCommand(text: string): boolean {
  return text.trimStart().startsWith('/');
}

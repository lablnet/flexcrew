import { forgetChatViewChoice, pruneChatViewChoices } from './chatViewStore.js';
import { forgetDockLayout, pruneDockLayouts } from './dockStore.js';

/** A chat was deleted: what the dock remembered about it goes too. */
export function forgetChatState(sessionName: string): void {
  forgetDockLayout(sessionName);
  forgetChatViewChoice(sessionName);
}

/** Housekeeping with the list of chats that exist: entries for chats that are gone (deleted elsewhere, or before this cleanup existed) are removed. */
export function pruneChatState(existing: Iterable<string>): void {
  const names = [...existing];
  pruneDockLayouts(names);
  pruneChatViewChoices(names);
}

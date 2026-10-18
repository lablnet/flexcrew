import { forgetChatViewChoice, pruneChatViewChoices } from './chatViewStore.js';
import { forgetTurnTimer } from '@flexcrew/ui';
import { forgetSessionMemory } from '../sessionMemory.js';
import { chatTimerKey } from '../turnTimerKeys.js';
import { forgetDockLayout, pruneDockLayouts } from './dockStore.js';
import { forgetPanelOpen, prunePanelOpen } from './panelStore.js';
import { forgetOfferAnswer, pruneOfferAnswers } from '../autoFixOffer.js';
import { forgetChatPullRequest, pruneChatPullRequests } from '../chatPullRequests.js';

/** A chat was deleted: what the app remembered about it goes too (dock, cards answered, replies sent, its clock). */
export function forgetChatState(sessionName: string): void {
  forgetDockLayout(sessionName);
  forgetPanelOpen(sessionName);
  forgetChatViewChoice(sessionName);
  forgetOfferAnswer(sessionName);
  forgetChatPullRequest(sessionName);
  forgetSessionMemory(sessionName);
  forgetTurnTimer(chatTimerKey(sessionName));
}

/** Housekeeping with the list of chats that exist: entries for chats that are gone (deleted elsewhere, or before this cleanup existed) are removed. */
export function pruneChatState(existing: Iterable<string>): void {
  const names = [...existing];
  pruneDockLayouts(names);
  prunePanelOpen(names);
  pruneChatViewChoices(names);
  pruneOfferAnswers(names);
  pruneChatPullRequests(names);
}

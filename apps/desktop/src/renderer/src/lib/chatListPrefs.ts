/** What the chat list remembers between visits: its order, and per kind of chat whether every project is listed. */
import { CHAT_LIST_ORDERS, orderFromIndex, type ChatListOrder } from './chatList.js';
import { createPersistedFlag } from './persistedFlag.js';
import { readStoredNumber, writeStoredNumber } from './persistedNumber.js';

const ORDER_KEY = 'flexcrew.chatList.order.v1';

export const readChatListOrder = (): ChatListOrder => orderFromIndex(readStoredNumber(ORDER_KEY, 0, 0, CHAT_LIST_ORDERS.length - 1));
export const writeChatListOrder = (order: ChatListOrder): void => writeStoredNumber(ORDER_KEY, CHAT_LIST_ORDERS.indexOf(order));

type Flag = ReturnType<typeof createPersistedFlag>;
const flags = new Map<string, Flag>();

/** "List every project with its chats" for one kind of chat, which is the default (off: only the open chat's project). */
export function showAllProjectsFlag(tab: string): Flag {
  let flag = flags.get(tab);
  if (!flag) { flag = createPersistedFlag(`flexcrew.chatList.allProjects.v1.${tab}`, true); flags.set(tab, flag); }
  return flag;
}

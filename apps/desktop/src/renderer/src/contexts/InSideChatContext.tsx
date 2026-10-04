import { createContext } from 'react';

/**
 * True inside the Side Chat panel. Cards drawn there (a suggested task) hand their work to the
 * main chat instead of running it "here", since a side chat is only a temporary branch.
 */
export const InSideChatContext = createContext(false);

/**
 * The open chat: the conversation cards in its transcript act on, and the "main chat" a Side Chat
 * branches from. Empty where no chat is open (a chat in its own window keeps its own memory).
 */
export const MainChatSessionContext = createContext('');

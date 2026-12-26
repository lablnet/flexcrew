import { createContext, useContext } from 'react';
import type { IncognitoChat } from '../hooks/useIncognitoChat.js';

const NONE: IncognitoChat = { active: false, canStart: false, canLeave: false, busy: false, start: () => {}, leave: () => {} };

/** The open chat's incognito state, provided once by `AppProviders` for the chat header and empty state. */
export const IncognitoContext = createContext<IncognitoChat>(NONE);

export function useIncognito(): IncognitoChat {
  return useContext(IncognitoContext);
}

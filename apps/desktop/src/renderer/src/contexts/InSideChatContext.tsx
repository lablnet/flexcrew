import { createContext } from 'react';

/**
 * True inside the Side Chat panel. Cards drawn there (a suggested task) hand their work to the
 * main chat instead of running it "here", since a side chat is only a temporary branch.
 */
export const InSideChatContext = createContext(false);

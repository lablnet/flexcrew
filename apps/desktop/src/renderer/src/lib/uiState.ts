import { createPersistedFlag } from './persistedFlag.js';

/** Whether the chats panel is open. Remembered across launches. */
export const chatsPanelOpen = createPersistedFlag('flexcrew.chatsPanel.v1', true);

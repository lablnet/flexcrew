import { createPersistedFlag } from './persistedFlag.js';

/** Whether the chats panel is open. Remembered across launches. */
export const chatsPanelOpen = createPersistedFlag('flexcrew.chatsPanel.v1', true);

/** Whether live captions are shown during voice calls. Remembered across launches. */
export const callCaptionsEnabled = createPersistedFlag('flexcrew.callCaptions.v1', true);

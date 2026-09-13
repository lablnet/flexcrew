import { createKeyedStore } from '../persistedByKey.js';

/** Which chat each chat shows in its "Chat" pane, remembered across restarts. A bad value reads as none. */
const store = createKeyedStore<string>({
  prefix: 'flexcrew.chatview.v1.',
  parse: raw => (raw && raw.length <= 255 ? raw : null),
  serialize: value => value,
});

export const readChatViewChoice = (sessionName: string | undefined): string | null => store.read(sessionName);
export const writeChatViewChoice = (sessionName: string | undefined, target: string | null): void => store.write(sessionName, target);
export const forgetChatViewChoice = store.forget;
export const pruneChatViewChoices = store.prune;

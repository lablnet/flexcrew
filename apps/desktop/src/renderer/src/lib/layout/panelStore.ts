import { createKeyedStore } from '../persistedByKey.js';

/**
 * Whether a chat's right-hand panel is open, remembered per chat. The panel can be open with
 * nothing in it (it then lists what can be opened), so this is not implied by the dock layout.
 */
const store = createKeyedStore<boolean>({
  prefix: 'flexcrew.dock.open.v1.',
  parse: raw => (raw === 'true' ? true : raw === 'false' ? false : null),
  serialize: value => String(value),
});

/** Undefined when the user never chose: the panel then follows whether it holds anything. */
export function readPanelOpen(sessionName: string | undefined): boolean | undefined {
  return store.read(sessionName) ?? undefined;
}

export function writePanelOpen(sessionName: string | undefined, open: boolean): void {
  store.write(sessionName, open);
}

export const forgetPanelOpen = store.forget;
export const prunePanelOpen = store.prune;

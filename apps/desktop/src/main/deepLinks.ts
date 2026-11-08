/**
 * Host side of `flexcrew://` links. Parsing is `shared/deepLinks.ts`; this module decides what a
 * valid link may do. Rules:
 * - a prompt is only pre-filled in the composer, never sent;
 * - a folder must exist and the user confirms it before it becomes the Code workspace;
 * - nothing happens while a task is running (a new chat would interrupt it);
 * - every refusal is shown to the user, and a bad link never changes any state.
 */
import { parseDeepLink, type DeepLinkAction } from '../shared/deepLinks.js';

export interface DeepLinkDeps {
  /** Real path of `folder` when it is an existing directory, otherwise null. */
  resolveDirectory(folder: string): Promise<string | null>;
  /** Ask the user whether `folder` may become the Code workspace. */
  confirmFolder(folder: string): Promise<boolean>;
  /** Whether the agent is ready (false before the first chat is initialised). */
  isReady(): boolean;
  /** Whether a turn, side chat or scheduled run is in progress. */
  isBusy(): boolean;
  sessionExists(sessionName: string): Promise<boolean>;
  /** Open a new Code chat, in `folder` when given, otherwise with no folder change. */
  openCodeChat(folder: string | undefined): Promise<void>;
  /** Bring the app window forward. */
  focus(): void;
  /** Finish a browser sign-in. Resolves true when the code matched the sign-in this app started. */
  completeSignIn(code: string, state: string): Promise<boolean>;
  /** Hand the validated action to the renderer. */
  deliver(action: DeepLinkAction): void;
  /** Tell the user why a link was not opened. */
  refuse(message: string): void;
}

export type DeepLinkOutcome = 'opened' | 'cancelled' | 'refused';

export async function openDeepLink(raw: unknown, deps: DeepLinkDeps): Promise<DeepLinkOutcome> {
  deps.focus();
  const parsed = parseDeepLink(raw);
  if (!parsed.ok) {
    deps.refuse(`This FlexCrew link could not be opened. ${parsed.reason}`);
    return 'refused';
  }
  // Signing in is independent of chats: it needs neither a ready agent nor an idle one, and it changes no chat.
  if (parsed.ok && parsed.link.kind === 'auth-callback') {
    const accepted = await deps.completeSignIn(parsed.link.code, parsed.link.state);
    if (!accepted) deps.refuse('This sign-in link is no longer valid. Choose Continue in browser in FlexCrew again.');
    return accepted ? 'opened' : 'refused';
  }
  if (!deps.isReady()) {
    deps.refuse('Finish setting up FlexCrew, then open the link again.');
    return 'refused';
  }
  const { link } = parsed;
  if (link.kind === 'auth-callback') return 'refused'; // handled above; keeps the union narrow

  if (link.kind === 'open-chat') {
    if (!(await deps.sessionExists(link.sessionName))) {
      deps.refuse('This link points to a chat that does not exist on this computer.');
      return 'refused';
    }
    deps.deliver({ kind: 'open-chat', sessionName: link.sessionName });
    return 'opened';
  }

  if (deps.isBusy()) {
    deps.refuse('A task is still running. Wait for it to finish or stop it, then open the link again.');
    return 'refused';
  }

  const requestedFolder = link.folder;
  let folder: string | undefined;
  if (requestedFolder !== undefined) {
    const resolved = await deps.resolveDirectory(requestedFolder);
    if (!resolved) {
      deps.refuse('The folder in this link does not exist on this computer.');
      return 'refused';
    }
    if (!(await deps.confirmFolder(resolved))) return 'cancelled';
    // The user may have started a task while the confirmation was open.
    if (deps.isBusy()) {
      deps.refuse('A task is still running. Wait for it to finish or stop it, then open the link again.');
      return 'refused';
    }
    folder = resolved;
  }

  await deps.openCodeChat(folder);
  // An issue link is a new chat in the confirmed folder; the renderer then asks the host for the
  // issue and pre-fills it.
  if (link.kind === 'issue') deps.deliver({ kind: 'start-issue', number: link.number });
  else deps.deliver({ kind: 'prefill-code', prompt: link.prompt ?? '' });
  return 'opened';
}

/**
 * Serialises links and holds the ones that arrive before the app can act on them (a link that
 * launches the app is delivered before the window exists).
 */
export function createDeepLinkQueue(open: (raw: string) => Promise<unknown>) {
  let ready = false;
  let pending: string[] = [];
  let chain: Promise<unknown> = Promise.resolve();

  const run = (raw: string) => {
    chain = chain.then(() => open(raw)).catch(error => console.error('Deep link failed:', error));
  };

  return {
    push(raw: string): void {
      if (ready) run(raw);
      // Only the latest link matters before startup; a burst must not queue many chats.
      else pending = [raw];
    },
    markReady(): void {
      if (ready) return;
      ready = true;
      const waiting = pending;
      pending = [];
      waiting.forEach(run);
    },
    /** Resolves when every link pushed so far has been handled (for tests). */
    idle(): Promise<unknown> {
      return chain;
    },
  };
}

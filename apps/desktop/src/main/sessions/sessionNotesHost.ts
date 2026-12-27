/**
 * Desktop side of the cross-chat tools: which chats an agent may see, reading one, and the notes
 * chats leave for each other. Rules live in core (`services/sessions/sessionDirectory.ts`); this
 * supplies the chats. Dependencies are injected so it is tested without Electron.
 */
import {
  SessionInbox, recentTranscript, visibleSessions,
  type SendNoteResult, type SessionDirectory, type SessionNote,
} from '@flexcrew/core/services/sessions/sessionDirectory.js';
import { sessionModeForName } from '@flexcrew/core/utils/sessionNames.js';
import type { SessionMeta } from '@flexcrew/core/types/session.js';

export interface SessionNotesState {
  /** Notes from other chats waiting for this chat's user. */
  notes: SessionNote[];
  /** This chat refuses notes from other chats. */
  blocked: boolean;
}

export interface SessionNotesDeps {
  inbox: SessionInbox;
  listSessions(): Promise<SessionMeta[]>;
  loadMessages(name: string): Promise<ReadonlyArray<{ getType(): string; content: unknown }>>;
  /** Names of chats with a task running. */
  running(): readonly string[];
  /** A note arrived for this chat (the host refreshes it if it is open). */
  onDelivered(target: string): void;
  /** By chat name, the chat it is listed under (started, forked or nested by the user). */
  parents?(): Readonly<Record<string, string | undefined>>;
}

export function createSessionNotesHost(deps: SessionNotesDeps) {
  /** Chats of the same kind as the caller: a Code chat sees Code chats, Cowork sees Cowork. */
  async function visible(fromSession: string): Promise<SessionMeta[]> {
    const mode = sessionModeForName(fromSession);
    return visibleSessions(await deps.listSessions(), fromSession, name => sessionModeForName(name) === mode);
  }

  const directory: SessionDirectory = {
    async list(fromSession) {
      const running = new Set(deps.running());
      const parents = deps.parents?.() ?? {};
      return (await visible(fromSession)).map(session => ({
        name: session.name,
        title: session.title || session.name.replace(/-/g, ' '),
        updatedAt: session.updatedAt,
        messageCount: session.messageCount,
        working: running.has(session.name),
        ...(parents[session.name] === fromSession ? { underYou: true } : {}),
      }));
    },
    async read(fromSession, target, limit) {
      if (!(await visible(fromSession)).some(session => session.name === target)) return null;
      return recentTranscript(await deps.loadMessages(target), limit);
    },
    async send(fromSession, target, text): Promise<SendNoteResult> {
      const sessions = await deps.listSessions();
      // Out of scope and missing look the same to the sender.
      if (!(await visible(fromSession)).some(session => session.name === target)) return { status: 'refused', reason: 'That chat is not in list_sessions.' };
      const sender = sessions.find(session => session.name === fromSession);
      const result = deps.inbox.add(target, { fromSession, fromTitle: sender?.title || fromSession.replace(/-/g, ' '), text });
      if (result.status === 'delivered') deps.onDelivered(target);
      return result;
    },
    sendFromSideChat(parent, text): Promise<SendNoteResult> {
      // `parent` comes from the side agent's own branch, never from the renderer, and a new chat may not be saved yet, so it is not looked up.
      // The sender is the side chat, so the note is not "from itself" and the usual limits and block list still apply.
      const result = deps.inbox.add(parent, { fromSession: `${parent}#side`, fromTitle: 'Side chat', text });
      if (result.status === 'delivered') deps.onDelivered(parent);
      return Promise.resolve(result);
    },
  };

  return {
    directory,
    state(sessionName: string | undefined): SessionNotesState {
      return sessionName ? { notes: deps.inbox.notesFor(sessionName), blocked: deps.inbox.isBlocked(sessionName) } : { notes: [], blocked: false };
    },
    /** The user read a note of the open chat (or passed it on): take it out of the inbox. */
    dismiss(openSession: string | undefined, noteId: unknown): void {
      if (!openSession) throw new Error('Open a chat first.');
      if (typeof noteId !== 'string' || noteId.length > 100) throw new Error('Invalid message.');
      deps.inbox.remove(openSession, noteId);
    },
    setBlocked(openSession: string | undefined, blocked: unknown): void {
      if (!openSession) throw new Error('Open a chat first.');
      if (typeof blocked !== 'boolean') throw new Error('Invalid setting.');
      deps.inbox.setBlocked(openSession, blocked);
    },
    /**
     * A nested chat's first turn ended: its report goes to the chat that started it. Both names come from the host's
     * own record of who started whom, so they are not looked up; the usual limits and block list still apply.
     */
    deliverFromNested(parent: string, note: { fromSession: string; fromTitle: string; text: string }): SendNoteResult {
      const result = deps.inbox.add(parent, note);
      if (result.status === 'delivered') deps.onDelivered(parent);
      return result;
    },
    forget(sessionName: string): void {
      deps.inbox.forget(sessionName);
    },
  };
}

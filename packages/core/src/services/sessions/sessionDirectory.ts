/**
 * Other chats, as an agent may see them: a short list, recent messages of one, and a way to leave
 * a message for one. The host implements the port (it knows the chats); core owns the rules:
 * what is listed, how much is read, and that a message from another chat is a note for that
 * chat's user, never an instruction and never an answer to an approval.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { SessionNote } from './noteMessage.js';
import { writeFileAtomicSync } from '../../utils/atomicFile.js';

export { NOTE_CLOSE, NOTE_OPEN, forwardNoteMessage, type SessionNote } from './noteMessage.js';

export const SESSION_TOOL_LIMITS = {
  /** Most recent chats an agent may see. */
  sessions: 20,
  /** Messages returned by `read_session`. */
  messages: 20,
  messageChars: 2000,
  /** Length of a message sent to another chat. */
  sendChars: 4000,
  /** Notes waiting in one chat's inbox. */
  inbox: 20,
} as const;

export interface SessionSummary {
  name: string;
  title: string;
  updatedAt: string;
  messageCount: number;
  /** A task is running in this chat right now. */
  working: boolean;
  /** Listed under the asking chat: started by it, forked from it, or nested under it by the user. */
  underYou?: boolean;
}

export interface SessionTranscriptMessage {
  role: 'user' | 'assistant';
  text: string;
}

/** What the host provides. Every method is scoped by the host to chats the caller may see. */
export interface SessionDirectory {
  /** Chats visible from `fromSession`, most recent first (the host applies the scope). */
  list(fromSession: string): Promise<SessionSummary[]>;
  /** Recent user and assistant messages of a visible chat, oldest first; null when not visible. */
  read(fromSession: string, target: string, limit: number): Promise<SessionTranscriptMessage[] | null>;
  /** Leave a note for another chat's user. */
  send(fromSession: string, target: string, text: string): Promise<SendNoteResult>;
  /**
   * A side chat leaves a note for the conversation it branched from (`parent`, which `list` leaves out because it is the
   * caller's own chat). The same note as `send`: a card its user decides about, never delivered to the assistant by itself.
   */
  sendFromSideChat(parent: string, text: string): Promise<SendNoteResult>;
}

/** Words a side chat's agent may use for the conversation it branched from. */
export const SIDE_CHAT_PARENT_ALIASES = /^(main|the main|parent)( chat| conversation)?$/i;

export type SendNoteResult =
  | { status: 'delivered' }
  | { status: 'refused'; reason: string };

let directory: SessionDirectory | null = null;

export function setSessionDirectory(next: SessionDirectory | null): void {
  directory = next;
}

export function getSessionDirectory(): SessionDirectory | null {
  return directory;
}

/** Keep the most recent chats, leaving out the caller and archived ones. */
export function visibleSessions<T extends { name: string; updatedAt: string; archived?: boolean }>(all: readonly T[], fromSession: string, sameKind: (name: string) => boolean): T[] {
  return all
    .filter(session => session.name !== fromSession && !session.archived && sameKind(session.name))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, SESSION_TOOL_LIMITS.sessions);
}

export function clipMessage(text: string, max: number = SESSION_TOOL_LIMITS.messageChars): string {
  return text.length > max ? `${text.slice(0, max)}… [${text.length - max} more characters]` : text;
}

interface InboxFile {
  /** Chats whose user turned inbound notes off. */
  blocked: string[];
  notes: Record<string, SessionNote[]>;
}

/**
 * Notes waiting for each chat, and which chats refuse them. A note is shown to the receiving
 * chat's user as a card; only they can pass it to their assistant. Kept in one small file.
 */
export class SessionInbox {
  constructor(private readonly file: string, private readonly newId: () => string = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`) {}

  notesFor(sessionName: string): SessionNote[] {
    return [...(this.read().notes[sessionName] ?? [])];
  }

  isBlocked(sessionName: string): boolean {
    return this.read().blocked.includes(sessionName);
  }

  setBlocked(sessionName: string, blocked: boolean): void {
    const data = this.read();
    data.blocked = blocked ? [...new Set([...data.blocked, sessionName])] : data.blocked.filter(name => name !== sessionName);
    this.write(data);
  }

  /** Add a note for `target`. Refused when the chat blocks notes, the note is empty or the inbox is full. */
  add(target: string, note: { fromSession: string; fromTitle: string; text: string }, now: Date = new Date()): SendNoteResult {
    const text = note.text.trim();
    if (!text) return { status: 'refused', reason: 'The message is empty.' };
    if (text.length > SESSION_TOOL_LIMITS.sendChars) return { status: 'refused', reason: `Keep the message under ${SESSION_TOOL_LIMITS.sendChars} characters.` };
    if (target === note.fromSession) return { status: 'refused', reason: 'A chat cannot send a message to itself.' };
    const data = this.read();
    if (data.blocked.includes(target)) return { status: 'refused', reason: 'That chat does not accept messages from other chats.' };
    const waiting = data.notes[target] ?? [];
    if (waiting.length >= SESSION_TOOL_LIMITS.inbox) return { status: 'refused', reason: 'That chat already has many unread messages from other chats. Its user has to read them first.' };
    data.notes[target] = [...waiting, { id: this.newId(), fromSession: note.fromSession, fromTitle: note.fromTitle.slice(0, 120), text, at: now.toISOString() }];
    this.write(data);
    return { status: 'delivered' };
  }

  remove(sessionName: string, noteId: string): void {
    const data = this.read();
    const waiting = data.notes[sessionName];
    if (!waiting) return;
    data.notes[sessionName] = waiting.filter(note => note.id !== noteId);
    if (data.notes[sessionName]!.length === 0) delete data.notes[sessionName];
    this.write(data);
  }

  /** The chat was deleted: its notes and its setting go with it. */
  forget(sessionName: string): void {
    const data = this.read();
    delete data.notes[sessionName];
    data.blocked = data.blocked.filter(name => name !== sessionName);
    this.write(data);
  }

  private read(): InboxFile {
    const empty: InboxFile = { blocked: [], notes: Object.create(null) };
    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return empty;
    }
    if (!raw || typeof raw !== 'object') return empty;
    const data = raw as Partial<InboxFile>;
    const blocked = Array.isArray(data.blocked) ? data.blocked.filter((name): name is string => typeof name === 'string') : [];
    const notes: Record<string, SessionNote[]> = Object.create(null);
    for (const [name, list] of Object.entries(data.notes && typeof data.notes === 'object' ? data.notes : {})) {
      if (!Array.isArray(list)) continue;
      const clean = list.filter((note): note is SessionNote =>
        !!note && typeof note.id === 'string' && typeof note.fromSession === 'string' && typeof note.fromTitle === 'string' && typeof note.text === 'string' && typeof note.at === 'string');
      if (clean.length) notes[name] = clean.slice(-SESSION_TOOL_LIMITS.inbox);
    }
    return { blocked, notes };
  }

  private write(data: InboxFile): void {
    writeFileAtomicSync(this.file, JSON.stringify(data));
  }
}


interface StoredMessageLike {
  getType(): string;
  content: unknown;
}

function messageText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map(part => (part && typeof part === 'object' && (part as { type?: unknown }).type === 'text' && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : ''))
    .filter(Boolean)
    .join('\n');
}

/** The last `limit` user and assistant messages that have text; tool traffic is left out. */
export function recentTranscript(messages: readonly StoredMessageLike[], limit: number): SessionTranscriptMessage[] {
  const count = Math.max(1, Math.min(SESSION_TOOL_LIMITS.messages, Math.floor(limit) || 1));
  const transcript: SessionTranscriptMessage[] = [];
  for (const message of messages) {
    const type = message.getType();
    if (type !== 'human' && type !== 'ai') continue;
    const text = messageText(message.content).trim();
    if (text) transcript.push({ role: type === 'human' ? 'user' : 'assistant', text: clipMessage(text) });
  }
  return transcript.slice(-count);
}

/** A short label for a chat with no title: the start of its first user message, or null when there is none. */
export function labelFromFirstMessage(messages: readonly StoredMessageLike[], maxLength = 40): string | null {
  for (const message of messages) {
    if (message.getType() !== 'human') continue;
    const text = messageText(message.content).replace(/\s+/g, ' ').trim();
    // A slash command or an empty message says nothing about the task.
    if (!text || text.startsWith('/')) continue;
    return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1).trimEnd()}…`;
  }
  return null;
}

/**
 * The pull requests of every chat, in `$FLEXCREW_HOME/chat-pull-requests.json` (mode 0600). The
 * rules for one chat's list are in `chatPullRequests.ts`; this only reads and writes the file.
 *
 * A missing file reads as "nothing known", a damaged one is set aside and read as empty, and every
 * entry is checked again on read (the file can be edited), so a bad entry is dropped, never used.
 * Writes are read-change-write in one synchronous call, so two writers cannot interleave.
 */
import * as fs from 'node:fs';
import { setAsideCorruptFile } from '../workspace/jsonFileStore.js';
import { writeFileAtomicSync } from '../../utils/atomicFile.js';
import {
  CHAT_PR_LIMITS, mergeChatPullRequest, normalizeChatPullRequest,
  type ChatPullRequest,
} from './chatPullRequests.js';

const isName = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= CHAT_PR_LIMITS.nameChars;

type Data = Record<string, ChatPullRequest[]>;

export class ChatPullRequestStore {
  constructor(private readonly file: string) {}

  /** A chat's pull requests, oldest link first. */
  list(sessionName: string): ChatPullRequest[] {
    return this.read()[sessionName] ?? [];
  }

  /** Every chat with pull requests, by name. */
  all(): Data {
    return this.read();
  }

  /**
   * Add a pull request to a chat, or refresh the one with the same address.
   * @returns Whether anything changed
   */
  link(sessionName: string, entry: ChatPullRequest): boolean {
    if (!isName(sessionName)) throw new Error('Invalid chat.');
    const checked = normalizeChatPullRequest(entry);
    if (!checked) throw new Error('Invalid pull request.');
    const data = this.read();
    const before = data[sessionName] ?? [];
    const after = mergeChatPullRequest(before, checked);
    if (JSON.stringify(before) === JSON.stringify(after)) return false;
    // Re-inserted so the chat that changed last is the newest one in the file.
    delete data[sessionName];
    data[sessionName] = after;
    this.write(data);
    return true;
  }

  /** Forget one pull request of a chat. Returns whether it was there. */
  unlink(sessionName: string, url: string): boolean {
    const data = this.read();
    const list = data[sessionName];
    if (!list?.some(item => item.url === url)) return false;
    const left = list.filter(item => item.url !== url);
    if (left.length) data[sessionName] = left; else delete data[sessionName];
    this.write(data);
    return true;
  }

  /** A chat was deleted: its pull requests are forgotten (on the host they stay as they are). */
  remove(sessionName: string): void {
    const data = this.read();
    if (!(sessionName in data)) return;
    delete data[sessionName];
    this.write(data);
  }

  private read(): Data {
    const result: Data = Object.create(null);
    let text: string;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch {
      return result;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      // The next write would replace it: keep what was there.
      setAsideCorruptFile(this.file);
      return result;
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
    for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
      if (!isName(name) || !Array.isArray(value)) continue;
      let list: ChatPullRequest[] = [];
      for (const item of value.slice(-CHAT_PR_LIMITS.perChat * 2)) {
        const entry = normalizeChatPullRequest(item);
        if (entry) list = mergeChatPullRequest(list, entry);
      }
      if (list.length) result[name] = list;
    }
    return result;
  }

  private write(data: Data): void {
    // Insertion order is age: past the cap the chats that changed longest ago go.
    const names = Object.keys(data);
    for (const name of names.slice(0, Math.max(0, names.length - CHAT_PR_LIMITS.chats))) delete data[name];
    writeFileAtomicSync(this.file, JSON.stringify(data, null, 2), { mode: 0o600 });
  }
}

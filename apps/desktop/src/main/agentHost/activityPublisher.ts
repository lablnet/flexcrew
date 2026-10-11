/**
 * Publishes what every chat is doing (sidebar dots, inbox) and tells the Crew, which words its notices with chat
 * titles: the titles are read first, and a newer update wins over an older one still reading. Host pieces are injected.
 */
import { labelFromFirstMessage } from '@flexcrew/core/services/sessions/sessionDirectory.js';

export interface ActivityPublisherDeps<Activity, Approvals> {
  /** Send the activity to the window. */
  emitActivity(activity: Activity): void;
  getActivity(): Activity;
  waitingApprovals(): Approvals;
  openChatName(): string | undefined;
  listSessions(): Promise<Array<{ name: string; title?: string | null; messageCount?: number }>>;
  loadMessages(name: string): Promise<unknown[]>;
  /** The Crew's side. */
  crew: {
    setChatLabeler(labeler: (name: string) => string): void;
    setChatActivity(activity: Activity, approvals: Approvals, openChat: string | undefined): void;
  };
}

/** What the Crew calls a chat that has no title yet (names are timestamps, which say nothing). */
export function untitledChatLabel(name: string): string {
  if (name.startsWith('cowork')) return 'Cowork chat';
  if (name.startsWith('server-')) return 'Server chat';
  if (name.startsWith('chat')) return 'Chat';
  return 'Code chat';
}

export function createActivityPublisher<Activity, Approvals>(deps: ActivityPublisherDeps<Activity, Approvals>) {
  /** Titles for the Crew's notices; refreshed whenever activity is published. */
  const titles = new Map<string, string>();
  let sequence = 0;
  deps.crew.setChatLabeler(name => titles.get(name) || untitledChatLabel(name));

  function publish(): void {
    deps.emitActivity(deps.getActivity());
    const mine = ++sequence;
    void deps.listSessions()
      .then(async list => {
        for (const chat of list) {
          if (chat.title) { titles.set(chat.name, chat.title); continue; }
          // No title: the start of what the chat was asked, read once per chat.
          if (titles.get(chat.name) || chat.messageCount === 0) continue;
          const label = labelFromFirstMessage((await deps.loadMessages(chat.name).catch(() => [])) as never);
          titles.set(chat.name, label ?? '');
        }
      })
      .catch(() => undefined)
      .finally(() => {
        // Read when the titles are in, so an approval that arrived meanwhile is not lost.
        if (mine === sequence) deps.crew.setChatActivity(deps.getActivity(), deps.waitingApprovals(), deps.openChatName());
      });
  }

  return { publish, forget: (name: string) => { titles.delete(name); } };
}

import { Inbox } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { AppDialog } from '@flexcrew/ui';
import { waitKindLabel, waitingChats, type SessionActivity } from '../../../../shared/sessionActivity.js';

interface WaitingInboxProps {
  open: boolean;
  activity: SessionActivity;
  titleFor: (sessionName: string) => string;
  onOpenChat: (sessionName: string) => void;
  onClose: () => void;
}

/**
 * Chats working in the background that need the user. It is only a list: opening a chat shows its
 * own approval or question in the usual dialog, so nothing can be approved from here.
 */
export function WaitingInbox({ open, activity, titleFor, onOpenChat, onClose }: WaitingInboxProps) {
  if (!open) return null;
  const chats = waitingChats(activity);
  return (
    <AppDialog open onOpenChange={next => { if (!next) onClose(); }} icon={Inbox} title="Waiting for you"
      description="Chats that paused in the background until you answer. Open one to see and answer its request."
      footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      {chats.length === 0 ? (
        <p className="m-0 text-sm text-subtle">Nothing is waiting. Chats working in the background will appear here when they need you.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {chats.map(chat => (
            <li key={chat.sessionName}>
              <button type="button" onClick={() => { onOpenChat(chat.sessionName); onClose(); }}
                className="w-full cursor-pointer rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3 text-left transition hover:border-white/25 hover:bg-white/[0.06]">
                <span className="block truncate text-sm font-medium text-white">{titleFor(chat.sessionName)}</span>
                {chat.items.map((item, index) => (
                  <span key={index} className="mt-1 block truncate text-xs text-subtle">
                    <span className="mr-1.5 text-amber-300">{waitKindLabel(item.kind)}</span>{item.summary}
                  </span>
                ))}
              </button>
            </li>
          ))}
        </ul>
      )}
    </AppDialog>
  );
}

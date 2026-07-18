import { AppWindow } from 'lucide-react';
import { useChatWindow } from '../../hooks/useChatWindow.js';
import { LiveChat } from '../chat/LiveChat.js';

/**
 * The page of a window that shows one chat. The host decides which chat; this page only shows it,
 * lets you write to it and stop it, and can hand it back to the main window.
 */
export function ChatWindowApp() {
  const live = useChatWindow();
  const { chat } = live;
  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-sidebar text-white">
      <header className="flex h-12 shrink-0 items-center gap-2.5 border-b border-white/[0.08] bg-surface-elevated px-3">
        <div className="grid size-7 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300"><AppWindow size={15} /></div>
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-sm font-semibold">{chat.state?.sessionName.replace(/-/g, ' ') ?? 'Chat'}</h1>
          <p role="status" className="m-0 truncate text-[11px] text-subtle">{chat.error ?? (live.opening ? 'Loading…' : chat.processing ? chat.status || 'Working…' : 'Ready')}</p>
        </div>
        <button type="button" onClick={() => void window.chatWindowApi.openInApp()} title="Close this window and open the chat in the main window"
          className="inline-flex h-7 cursor-pointer items-center rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-white transition hover:bg-white/[0.08]">Open in app</button>
      </header>
      <LiveChat live={live} />
    </div>
  );
}

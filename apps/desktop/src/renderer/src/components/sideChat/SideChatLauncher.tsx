import { createContext, useContext } from 'react';
import { MessagesSquare } from 'lucide-react';

export const SideChatLauncherContext = createContext<{
  open: boolean;
  busy: boolean;
  anyBusy?: boolean;
  toggle(): void;
} | null>(null);

export function useSideChatBusy(): boolean {
  const chat = useContext(SideChatLauncherContext);
  return chat?.anyBusy ?? chat?.busy ?? false;
}

/** A consistent entry point in each workspace's own toolbar. */
export function SideChatLauncher() {
  const chat = useContext(SideChatLauncherContext);
  if (!chat) return null;
  return (
    <button
      type="button"
      title="Side Chat"
      aria-label="Side Chat"
      aria-expanded={chat.open}
      aria-controls={chat.open ? 'side-chat-panel' : undefined}
      onClick={chat.toggle}
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${chat.open ? 'bg-indigo-500/15 text-indigo-300' : 'text-subtle hover:bg-white/[0.07] hover:text-white'}`}
    >
      <span className="relative">
        <MessagesSquare size={16} />
        {chat.busy && <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-indigo-400 ring-2 ring-surface-sidebar" />}
      </span>
      <span className={`chat-header-wide ${chat.open ? 'hidden 2xl:inline' : 'hidden min-[1200px]:inline'}`}>Side Chat</span>
    </button>
  );
}

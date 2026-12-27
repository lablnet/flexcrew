import { ChevronDown, ListFilter, Plus } from 'lucide-react';

interface ChatListHeaderProps {
  /** The project whose chats are listed, or "All chats". */
  title: string;
  /** Tooltip: the project's folder. */
  detail: string;
  /** False where there is nothing to switch between: the name is then plain text. */
  hasSwitcher: boolean;
  switcherOpen: boolean;
  /** Each opens its menu at viewport coordinates (the button's lower left corner). */
  onOpenSwitcher: (x: number, y: number) => void;
  onOpenViewMenu: (x: number, y: number) => void;
  onNew: () => void;
}

const iconButton = 'flex shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-1.5 text-subtle transition hover:bg-white/[0.08] hover:text-white';
const below = (element: HTMLElement): [number, number] => {
  const rect = element.getBoundingClientRect();
  return [rect.left, rect.bottom + 4];
};

/** The bar above the chat list: the project (a button that opens the project switcher), the order menu and "New chat". */
export function ChatListHeader({ title, detail, hasSwitcher, switcherOpen, onOpenSwitcher, onOpenViewMenu, onNew }: ChatListHeaderProps) {
  return (
    <div data-chat-list-header className="mx-3 mb-2 flex items-center gap-0.5 rounded-xl bg-white/[0.06] p-1">
      {hasSwitcher ? (
        <button type="button" aria-haspopup="menu" aria-expanded={switcherOpen} aria-label={`Project: ${title}. Switch project`} title={detail}
          onClick={event => onOpenSwitcher(...below(event.currentTarget))}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-2 py-1 text-left text-[0.8125rem] font-medium text-white transition hover:bg-white/[0.08]">
          <span data-project-name className="min-w-0 truncate">{title}</span>
          <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-subtle transition ${switcherOpen ? 'rotate-180' : ''}`} />
        </button>
      ) : (
        <span data-project-name title={detail} className="min-w-0 flex-1 truncate px-2 py-1 text-[0.8125rem] font-medium text-white">{title}</span>
      )}
      <button type="button" aria-haspopup="menu" aria-label="Sort and filter chats" title="Sort and filter chats"
        onClick={event => onOpenViewMenu(...below(event.currentTarget))} className={iconButton}>
        <ListFilter className="h-4 w-4" />
      </button>
      <button type="button" aria-label="New chat" title="New chat" onClick={onNew} className={iconButton}>
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

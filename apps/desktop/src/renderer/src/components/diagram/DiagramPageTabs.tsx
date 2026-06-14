import { Copy, Plus, Trash2 } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { DiagramPage } from '@flexcrew/core/types/diagram.js';

interface DiagramPageTabsProps {
  pages: DiagramPage[];
  activePage: DiagramPage | null;
  renamingPageId: string | null;
  renameValue: string;
  onRenameValueChange: (value: string) => void;
  onSelectPage: (pageId: string) => void;
  onStartRename: (page: DiagramPage) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onRemovePage: (pageId: string) => void;
  onAddPage: () => void;
  onDuplicatePage: () => void;
}

export function DiagramPageTabs({
  pages,
  activePage,
  renamingPageId,
  renameValue,
  onRenameValueChange,
  onSelectPage,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onRemovePage,
  onAddPage,
  onDuplicatePage,
}: DiagramPageTabsProps) {
  return (
    <div className="relative z-10 shrink-0 flex items-center gap-1 px-3 py-1.5 border-b border-white/[0.06] bg-surface-sidebar/60 overflow-x-auto">
      {pages.map((page) => {
        const active = page.id === activePage?.id;
        const renaming = renamingPageId === page.id;
        return (
          <div
            key={page.id}
            className={cn(
              'group flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-2xs font-medium transition shrink-0',
              active
                ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/30'
                : 'text-muted-foreground hover:text-white hover:bg-white/[0.04]',
            )}
          >
            {renaming ? (
              <input
                type="text"
                autoFocus
                value={renameValue}
                onChange={(e) => onRenameValueChange(e.target.value)}
                onBlur={onCommitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onCommitRename();
                  if (e.key === 'Escape') onCancelRename();
                }}
                className="w-28 bg-surface-input border border-indigo-400/50 rounded px-1.5 py-0.5 text-2xs text-white outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => onSelectPage(page.id)}
                onDoubleClick={() => onStartRename(page)}
                title="Click to switch, double-click to rename"
                className="bg-transparent border-0 p-0 text-inherit font-inherit cursor-pointer truncate max-w-[150px]"
              >
                {page.name}
              </button>
            )}
            {pages.length > 1 && (
              <button
                type="button"
                onClick={() => onRemovePage(page.id)}
                title="Delete page"
                className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white/[0.1] text-subtle hover:text-rose-300 bg-transparent border-0 cursor-pointer transition"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        );
      })}

      <button
        type="button"
        onClick={onAddPage}
        title="Add diagram page"
        className="flex items-center gap-1 rounded-lg px-2 py-1 text-2xs text-muted-foreground hover:text-white hover:bg-white/[0.05] bg-transparent border-0 cursor-pointer shrink-0"
      >
        <Plus className="h-3.5 w-3.5" />
        <span>Page</span>
      </button>

      {activePage && (
        <button
          type="button"
          onClick={onDuplicatePage}
          title="Duplicate active page"
          className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-2xs text-subtle hover:text-white hover:bg-white/[0.05] bg-transparent border-0 cursor-pointer shrink-0"
        >
          <Copy className="h-3 w-3" />
          <span>Duplicate</span>
        </button>
      )}
    </div>
  );
}

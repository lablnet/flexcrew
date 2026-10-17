import { PanelRightOpen } from 'lucide-react';

/** What is left at the window's edge while the panel beside the chat is closed: one button to open it. */
export function PanelRail({ onOpen }: { onOpen: () => void }) {
  return (
    <aside aria-label="Side panel closed" className="flex h-full w-11 shrink-0 flex-col items-center py-3">
      <button type="button" onClick={onOpen} aria-label="Open side panel" title="Open the side panel: files, plan, browser, terminal and more"
        className="cursor-pointer rounded-lg border-0 bg-transparent p-1.5 text-subtle transition hover:bg-white/[0.06] hover:text-white">
        <PanelRightOpen className="h-4 w-4" />
      </button>
    </aside>
  );
}

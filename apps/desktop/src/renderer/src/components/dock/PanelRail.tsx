import { PanelRightOpen } from 'lucide-react';

/** What is left of the panel beside the chat while it is closed: one button at the end of the chat's header to open it. */
export function PanelRail({ onOpen }: { onOpen: () => void }) {
  return (
    <aside aria-label="Side panel closed" className="flex shrink-0">
      <button type="button" onClick={onOpen} aria-label="Open side panel" title="Open the side panel: files, plan, browser, terminal and more"
        className="flex cursor-pointer rounded-lg border-0 bg-transparent p-1.5 text-subtle transition hover:bg-white/[0.06] hover:text-white">
        <PanelRightOpen className="h-4 w-4" />
      </button>
    </aside>
  );
}

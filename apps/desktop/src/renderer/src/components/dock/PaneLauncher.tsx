import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useDismissOnOutsideClick } from '@flexcrew/ui';
import { cn } from '@lablnet/ui';
import { launcherGroups, launchablePanes } from '../../lib/layout/paneCatalog.js';
import type { PaneId } from '../../lib/layout/paneLayout.js';
import { paneIcon } from './paneIcons.js';

interface PaneListProps {
  kind: 'code' | 'cowork';
  /** Panes already open as tabs: they are marked, and choosing one brings it forward. */
  open: readonly PaneId[];
  onPick: (pane: PaneId) => void;
}

/** What can be opened in the panel, grouped, one row each with a line saying what it is. */
export function PaneList({ kind, open, onPick }: PaneListProps) {
  return (
    <div className="space-y-4">
      {launcherGroups(launchablePanes(kind)).map(group => (
        <section key={group.id} aria-label={group.label}>
          <h3 className="m-0 px-2 pb-1 text-2xs font-medium uppercase tracking-wide text-muted-foreground">{group.label}</h3>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {group.entries.map(entry => (
              <li key={entry.id}>
                <button type="button" onClick={() => onPick(entry.id)} title={entry.description}
                  className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg border-0 bg-transparent px-2 py-2 text-left text-white transition hover:bg-white/[0.07]">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-subtle" aria-hidden>{paneIcon(entry.id)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{entry.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{entry.description}</span>
                  </span>
                  {open.includes(entry.id) && <span className="shrink-0 rounded-full bg-brand/20 px-2 text-3xs leading-4 text-brand-lighter">Open</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** What the panel shows while nothing is open in it: the list of things to open. */
export function EmptyPanel({ kind, open, onPick }: PaneListProps) {
  return (
    <div role="region" aria-label="Open something" className="h-full overflow-y-auto px-3 py-4">
      <h2 className="m-0 px-2 text-sm font-semibold text-white">Open in this panel</h2>
      <p className="m-0 mb-4 px-2 pt-1 text-xs text-muted-foreground">Pick what to keep beside the chat. Each one opens as a tab.</p>
      <PaneList kind={kind} open={open} onPick={onPick} />
    </div>
  );
}

/** The "+" at the end of the panel's tabs: the same list, in a menu. */
export function AddPaneMenu({ kind, open, onPick }: PaneListProps) {
  const [shown, setShown] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useDismissOnOutsideClick(root, shown, () => setShown(false));
  return (
    <div ref={root} className="relative">
      <button type="button" aria-label="Open something in this panel" aria-haspopup="menu" aria-expanded={shown} title="Open something in this panel" onClick={() => setShown(value => !value)}
        className={cn('grid size-7 cursor-pointer place-items-center rounded-md border-0 text-subtle transition hover:bg-white/[0.08] hover:text-white', shown ? 'bg-white/[0.10] text-white' : 'bg-transparent')}>
        <Plus size={16} />
      </button>
      {shown && (
        <div role="menu" aria-label="Open in this panel" className="absolute right-0 top-full z-50 mt-1 max-h-[70vh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-white/10 bg-surface-menu p-2 shadow-xl">
          <PaneList kind={kind} open={open} onPick={pane => { setShown(false); onPick(pane); }} />
        </div>
      )}
    </div>
  );
}

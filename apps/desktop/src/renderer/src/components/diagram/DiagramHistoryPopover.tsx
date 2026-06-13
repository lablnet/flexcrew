import { History, RotateCcw } from 'lucide-react';
import { formatRelativeTime } from '@flexcrew/core/utils/dateTime.js';
import type { DiagramRevision } from '@flexcrew/core/types/diagram.js';

interface DiagramHistoryPopoverProps {
  open: boolean;
  revisions: DiagramRevision[];
  onClose: () => void;
  onRestore: (revisionId: string) => void;
}

export function DiagramHistoryPopover({
  open,
  revisions,
  onClose,
  onRestore,
}: DiagramHistoryPopoverProps) {
  if (!open) return null;

  const items = [...revisions].reverse();

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute right-0 top-full mt-1.5 z-50 w-72 rounded-xl bg-surface-input border border-white/[0.08] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.06] bg-white/[0.02]">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <History className="h-3.5 w-3.5 text-indigo-400" />
            <span>Revision History</span>
          </div>
          <span className="text-3xs text-subtle tabular-nums">{items.length} saved</span>
        </div>

        <div className="max-h-72 overflow-y-auto p-1.5 space-y-1">
          {items.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-subtle m-0">
              No saved revisions on this page yet.
            </p>
          ) : (
            items.map((rev, idx) => (
              <div
                key={rev.id}
                className="flex items-start justify-between gap-2 rounded-lg px-2.5 py-2 hover:bg-white/[0.04] transition"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-3xs font-semibold uppercase ${
                        rev.author === 'agent'
                          ? 'bg-indigo-500/15 text-indigo-300'
                          : 'bg-white/[0.08] text-subtle-light'
                      }`}
                    >
                      {rev.author === 'agent' ? 'Agent' : 'You'}
                    </span>
                    <span className="text-2xs text-subtle tabular-nums">
                      {formatRelativeTime(rev.timestamp)}
                    </span>
                    {idx === 0 && (
                      <span className="text-3xs text-emerald-400 font-medium">Current</span>
                    )}
                  </div>
                  <p className="mt-1 mb-0 text-xs text-white/85 truncate">
                    {rev.summary || 'Diagram update'}
                  </p>
                </div>

                {idx > 0 && (
                  <button
                    type="button"
                    onClick={() => onRestore(rev.id)}
                    title="Restore this revision"
                    className="shrink-0 flex items-center gap-1 rounded-md bg-white/[0.06] hover:bg-indigo-500/20 px-2 py-1 text-3xs font-medium text-white border-0 cursor-pointer transition"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restore
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}

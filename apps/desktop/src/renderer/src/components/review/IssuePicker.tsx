import { CircleDot } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@lablnet/ui';
import type { IssuePickerController } from '../../hooks/useIssuePicker.js';

interface IssuePickerProps {
  open: boolean;
  picker: IssuePickerController;
  onClose: () => void;
}

/** Choose an open issue to start a Code chat from. Markup only; state is in `useIssuePicker`. */
export function IssuePicker({ open, picker, onClose }: IssuePickerProps) {
  if (!open) return null;
  return (
    <Dialog open onOpenChange={next => !next && onClose()}>
      <DialogContent aria-label="Start from an issue" className="!max-w-[min(92vw,640px)] w-[92vw] !p-0 overflow-hidden flex max-h-[70vh] flex-col gap-0 bg-surface-sidebar border-white/10 text-white shadow-2xl">
        <div className="shrink-0 border-b border-white/[0.08] px-4 py-3">
          <DialogTitle className="m-0 text-sm font-semibold text-white">Start from an issue</DialogTitle>
          <DialogDescription className="m-0 mt-0.5 text-[11px] text-subtle">
            Opens a new Code chat with the issue in the message box. You press Send.
          </DialogDescription>
          <input autoFocus aria-label="Filter issues" value={picker.query} onChange={event => picker.setQuery(event.target.value)} placeholder="Filter by number or title"
            className="mt-2 w-full rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand/50" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {picker.error && <p role="alert" className="m-0 px-2 py-3 text-xs text-amber-300">{picker.error}</p>}
          {picker.loading && <p className="m-0 px-2 py-3 text-xs text-subtle">Loading issues…</p>}
          {!picker.loading && !picker.error && picker.issues.length === 0 && (
            <p className="m-0 px-2 py-3 text-xs text-subtle">{picker.total === 0 ? 'This repository has no open issues.' : 'No issue matches.'}</p>
          )}
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {picker.issues.map(issue => (
              <li key={issue.number}>
                <button type="button" onClick={() => void picker.choose(issue)} disabled={picker.starting !== null}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent px-2 py-2 text-left text-xs text-white transition hover:bg-white/[0.06] disabled:cursor-default disabled:opacity-50">
                  <CircleDot size={13} className="shrink-0 text-emerald-400" />
                  <span className="shrink-0 font-mono text-2xs text-subtle">#{issue.number}</span>
                  <span className="min-w-0 flex-1 truncate">{issue.title}</span>
                  {picker.starting === issue.number && <span className="shrink-0 text-2xs text-subtle">Opening…</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}

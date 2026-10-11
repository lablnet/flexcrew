import { Activity } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@lablnet/ui';
import { useLogWatches } from '../../hooks/useLogWatches.js';
import { watchStatus, timeAgo } from '../../lib/logWatches.js';

const button = 'inline-flex h-7 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-white transition hover:bg-white/[0.08] disabled:cursor-default disabled:opacity-40';

interface LogWatchesDialogProps {
  open: boolean;
  onClose: () => void;
  startServerChat: (machineId: string) => Promise<void>;
}

/** Log watches on the user's machines and the alerts they raised. Markup only; rules in `useLogWatches` and `lib/logWatches.ts`. */
export function LogWatchesDialog({ open, onClose, startServerChat }: LogWatchesDialogProps) {
  const watches = useLogWatches(open, onClose, startServerChat);
  if (!open) return null;
  return (
    <Dialog open onOpenChange={next => !next && onClose()}>
      <DialogContent aria-label="Log watches" className="!max-w-[min(94vw,680px)] w-[94vw] !p-0 overflow-hidden flex max-h-[80vh] flex-col gap-0 bg-surface-sidebar border-white/10 text-white shadow-2xl">
        <div className="flex shrink-0 items-center gap-2.5 border-b border-white/[0.08] px-4 py-3">
          <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300"><Activity size={16} /></div>
          <div className="min-w-0 flex-1">
            <DialogTitle className="m-0 text-sm font-semibold text-white">Log watches</DialogTitle>
            <DialogDescription className="m-0 mt-0.5 text-[11px] text-subtle">FlexCrew reads new log lines on your machines while the app is open and tells you when one matches. Ask the assistant in a Server chat to add a watch.</DialogDescription>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {watches.error && <p role="alert" className="m-0 mb-3 text-xs text-amber-300">{watches.error}</p>}

          <h3 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-subtle">Alerts</h3>
          {watches.alerts.length === 0 ? (
            <p className="m-0 mb-4 text-xs text-subtle">No alerts.</p>
          ) : (
            <ul aria-label="Alerts" className="m-0 mb-4 flex list-none flex-col gap-2 p-0">
              {watches.alerts.map(alert => (
                <li key={alert.id} className="rounded-lg border border-amber-400/20 bg-amber-400/[0.04] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="m-0 truncate text-sm font-medium text-white" title={`${alert.machine} · ${alert.source}`}>{alert.machine} · {alert.source}</p>
                      <p className="m-0 text-2xs text-subtle">{alert.matches} matching line{alert.matches === 1 ? '' : 's'} · {timeAgo(alert.at, watches.now)}{alert.skipped ? ' · more was written than one check reads' : ''}</p>
                    </div>
                    <button type="button" onClick={() => watches.lookInto(alert)} disabled={!watches.canLookInto(alert) || watches.busy === alert.id} title={watches.canLookInto(alert) ? 'Start a Server chat on this machine with the alert in the message box' : 'The watch was removed'} className={`${button} !border-brand/40 !bg-brand/20`}>Look into it</button>
                    <button type="button" onClick={() => watches.dismiss(alert.id)} disabled={watches.busy === alert.id} className={button}>Dismiss</button>
                  </div>
                  <pre className="m-0 mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-md bg-surface-code p-2 font-mono text-2xs text-white/80">{alert.lines.join('\n')}</pre>
                </li>
              ))}
            </ul>
          )}

          <h3 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-subtle">Watches</h3>
          {watches.watches.length === 0 ? (
            <p className="m-0 text-xs text-subtle">No log watches yet. In a Server chat, ask for example &ldquo;tell me when nginx logs an error&rdquo;.</p>
          ) : (
            <ul aria-label="Watches" className="m-0 flex list-none flex-col gap-2 p-0">
              {watches.watches.map(watch => {
                const status = watchStatus(watch, watches.now);
                return (
                  <li key={watch.id} className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="m-0 truncate text-sm font-medium text-white" title={`${watch.machine} · ${watch.source}`}>{watch.machine} · {watch.source}</p>
                        <p className="m-0 truncate text-2xs text-subtle" title={watch.phrases.join(', ')}>Looks for {watch.phrases.map(phrase => `“${phrase}”`).join(', ')}</p>
                        <p className={`m-0 mt-0.5 text-2xs ${status.tone === 'warning' ? 'text-amber-300' : 'text-subtle'}`}>{status.text}</p>
                      </div>
                      <button type="button" onClick={() => watches.setEnabled(watch.id, !watch.enabled)} disabled={watches.busy === watch.id} className={button}>{watch.enabled ? 'Pause' : 'Resume'}</button>
                      <button type="button" onClick={() => watches.remove(watch.id)} disabled={watches.busy === watch.id} aria-label={`Remove the watch on ${watch.source}`} className={button}>Remove</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

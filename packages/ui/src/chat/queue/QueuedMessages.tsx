import { ArrowUp, CornerDownRight, Paperclip, Pencil, Play, X, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import type { QueuedMessage } from './messageQueue.js';
import type { MessageQueueApi } from './useMessageQueue.js';

/** The part of the queue this list shows and acts on. */
type QueueView<A, C> = Pick<
  MessageQueueApi<A, C>,
  'items' | 'paused' | 'notice' | 'sendQueuedNow' | 'canSteer' | 'steerQueued' | 'moveUp' | 'remove' | 'resume' | 'clear' | 'dismissNotice'
>;

interface QueuedMessagesProps<A, C> {
  queue: QueueView<A, C>;
  /** Put a waiting message back into the composer. Omit to hide the action. */
  onEdit?: (message: QueuedMessage<A, C>) => void;
  className?: string;
}

function RowAction({ label, onClick, children, danger }: { label: string; onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-subtle transition ${danger ? 'hover:bg-red-500/20 hover:text-red-400' : 'hover:bg-white/[0.08] hover:text-white'}`}
    >
      {children}
    </button>
  );
}

/** Messages waiting for the agent, shown above a composer with per-message actions. */
export function QueuedMessages<A = unknown, C = unknown>({ queue, onEdit, className = '' }: QueuedMessagesProps<A, C>) {
  const { items, paused, notice } = queue;
  if (items.length === 0 && !notice) return null;

  return (
    <div className={`rounded-xl border border-white/[0.08] bg-white/[0.03] ${className}`} aria-label="Queued messages">
      {notice && (
        <p role="status" className="m-0 flex items-start justify-between gap-2 px-3 py-2 text-xs text-subtle-light">
          <span>{notice}</span>
          <RowAction label="Dismiss" onClick={queue.dismissNotice}><X className="h-3.5 w-3.5" /></RowAction>
        </p>
      )}

      {items.length > 0 && (
        <>
          <div className="flex items-center justify-between gap-2 px-3 pt-2 text-2xs font-semibold uppercase tracking-wide text-subtle">
            <span>
              {items.length} queued{paused ? ' · paused' : ''}
            </span>
            <span className="flex items-center gap-1 normal-case tracking-normal">
              {paused && (
                <button type="button" onClick={queue.resume}
                  className="flex items-center gap-1 rounded-md border-0 bg-brand/15 px-2 py-1 text-2xs font-semibold text-brand-lighter transition hover:bg-brand/25 cursor-pointer">
                  <Play className="h-3 w-3" /> Resume
                </button>
              )}
              <button type="button" onClick={queue.clear}
                className="rounded-md border-0 bg-transparent px-2 py-1 text-2xs font-semibold text-subtle transition hover:bg-white/[0.08] hover:text-white cursor-pointer">
                Clear all
              </button>
            </span>
          </div>

          <ol className="m-0 max-h-40 list-none overflow-y-auto p-1.5">
            {items.map((message, index) => (
              <li key={message.id} className="group flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-white/[0.04]">
                <span className="w-4 shrink-0 text-center text-2xs text-subtle">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-subtle-light" title={message.text}>
                  {message.text || 'Attachments only'}
                </span>
                {message.steering && (
                  <span className="shrink-0 whitespace-nowrap rounded-md bg-brand/15 px-1.5 py-0.5 text-2xs font-medium text-brand-lighter" title="The agent takes this at its next step. If the reply ends first, it is sent as usual.">
                    Joining this turn
                  </span>
                )}
                {message.attachments.length > 0 && (
                  <span className="flex shrink-0 items-center gap-0.5 text-2xs text-subtle" title={`${message.attachments.length} attached`}>
                    <Paperclip className="h-3 w-3" />{message.attachments.length}
                  </span>
                )}
                <span className="flex shrink-0 items-center opacity-60 transition group-hover:opacity-100 group-focus-within:opacity-100">
                  {queue.canSteer(message) && (
                    <RowAction label="Add to this turn (does not stop the reply)" onClick={() => queue.steerQueued(message.id)}><CornerDownRight className="h-3.5 w-3.5" /></RowAction>
                  )}
                  <RowAction label="Send now (stops the current reply)" onClick={() => queue.sendQueuedNow(message.id)}><Zap className="h-3.5 w-3.5" /></RowAction>
                  {index > 0 && <RowAction label="Move up" onClick={() => queue.moveUp(message.id)}><ArrowUp className="h-3.5 w-3.5" /></RowAction>}
                  {onEdit && message.attachments.length === 0 && (
                    <RowAction label="Edit" onClick={() => onEdit(message)}><Pencil className="h-3.5 w-3.5" /></RowAction>
                  )}
                  <RowAction label="Remove" danger onClick={() => queue.remove(message.id)}><X className="h-3.5 w-3.5" /></RowAction>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

import { Check, Copy, Pencil, RotateCcw, Undo2 } from 'lucide-react';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard.js';
import { useChatHost } from '../contexts/ChatHostContext.js';

/** Shared look for small message toolbar buttons (hosts reuse it for their own slot buttons). */
export const messageActionButtonClass = 'inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border-0 bg-transparent px-1.5 py-1 text-2xs text-subtle transition hover:bg-white/[0.08] hover:text-white';

interface MessageActionsProps {
  text: string;
  /** Which edge of the message the floating toolbar hugs. */
  align?: 'left' | 'right';
  /** Floating overlay (default) takes no layout space; inline sits in a row the caller provides. */
  floating?: boolean;
  /** User messages: edit the message (starts a new version). */
  onEdit?: () => void;
  /** Last assistant reply: ask again with the previous prompt. */
  onRetry?: () => void;
  /** An earlier assistant reply: go back to just after it by editing the next message (the rest is kept as a version). */
  onRewind?: () => void;
  /** The id of your first message after this reply, passed to the host's reply actions. */
  nextUserMessageId?: string;
  /** Agent replies: show the host's "Read aloud" button, when the host provides one. */
  readAloud?: boolean;
}

/** Floating toolbar under a message (overlays, takes no layout space). Revealed on hover or keyboard focus. */
export function MessageActions({ text, align = 'left', floating = true, onEdit, onRetry, onRewind, nextUserMessageId, readAloud }: MessageActionsProps) {
  const { copied, copy } = useCopyToClipboard();
  const { ReadAloudButton, ReplyAction } = useChatHost();
  return (
    <div
      className={floating
        ? `pointer-events-none absolute top-full z-10 -mt-1 flex max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-white/10 bg-surface-menu px-0.5 py-0.5 opacity-0 shadow-md transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 group-hover/message:pointer-events-auto group-hover/message:opacity-100 ${align === 'right' ? 'right-2' : 'left-0'}`
        : 'flex flex-wrap items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover/message:opacity-100'}
    >
      <button type="button" onClick={() => void copy(text)} className={messageActionButtonClass} aria-label="Copy message">
        {copied ? <><Check className="h-3 w-3 text-emerald-400" />Copied</> : <><Copy className="h-3 w-3" />Copy</>}
      </button>
      {readAloud && ReadAloudButton && <ReadAloudButton text={text} />}
      {readAloud && ReplyAction && <ReplyAction text={text} nextUserMessageId={nextUserMessageId} />}
      {onEdit && <button type="button" onClick={onEdit} className={messageActionButtonClass} aria-label="Edit message"><Pencil className="h-3 w-3" />Edit</button>}
      {onRetry && <button type="button" onClick={onRetry} className={messageActionButtonClass} aria-label="Retry reply"><RotateCcw className="h-3 w-3" />Retry</button>}
      {onRewind && (
        <button type="button" onClick={onRewind} className={messageActionButtonClass} aria-label="Rewind to here"
          title="Go back to this point: edit the message that came next. What followed is kept as another version.">
          <Undo2 className="h-3 w-3" />Rewind
        </button>
      )}
    </div>
  );
}

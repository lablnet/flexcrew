import { Check, Copy, Pencil, RotateCcw } from 'lucide-react';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';

const button = 'inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-1 text-2xs text-subtle transition hover:bg-white/[0.08] hover:text-white';

interface MessageActionsProps {
  text: string;
  /** Which edge of the message the floating toolbar hugs. */
  align?: 'left' | 'right';
  /** User messages: put the text back in the composer to edit and resend. */
  onEdit?: () => void;
  /** Last assistant reply: ask again with the previous prompt. */
  onRetry?: () => void;
}

/** Floating toolbar under a message (overlays, takes no layout space). Revealed on hover or keyboard focus. */
export function MessageActions({ text, align = 'left', onEdit, onRetry }: MessageActionsProps) {
  const { copied, copy } = useCopyToClipboard();
  return (
    <div
      className={`pointer-events-none absolute top-full z-10 -mt-1 flex items-center gap-0.5 rounded-lg border border-white/10 bg-surface-menu px-0.5 py-0.5 opacity-0 shadow-md transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 group-hover/message:pointer-events-auto group-hover/message:opacity-100 ${align === 'right' ? 'right-2' : 'left-0'}`}
    >
      <button type="button" onClick={() => void copy(text)} className={button} aria-label="Copy message">
        {copied ? <><Check className="h-3 w-3 text-emerald-400" />Copied</> : <><Copy className="h-3 w-3" />Copy</>}
      </button>
      {onEdit && <button type="button" onClick={onEdit} className={button} aria-label="Edit and resend"><Pencil className="h-3 w-3" />Edit</button>}
      {onRetry && <button type="button" onClick={onRetry} className={button} aria-label="Retry reply"><RotateCcw className="h-3 w-3" />Retry</button>}
    </div>
  );
}

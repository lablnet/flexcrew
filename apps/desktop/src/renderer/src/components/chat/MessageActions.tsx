import { Check, Copy, Loader2, Pencil, RotateCcw, Square, Volume2, VolumeX } from 'lucide-react';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';
import { useReadAloud } from '../../hooks/useReadAloud.js';

const button = 'inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-1 text-2xs text-subtle transition hover:bg-white/[0.08] hover:text-white';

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
  /** Agent replies: show "Read aloud", spoken with the voice chosen in Settings → Voice. */
  readAloud?: boolean;
}

/** Speaker button: reads the message aloud, or stops it while it's playing. */
function ReadAloudButton({ text }: { text: string }) {
  const { status, error, disabled, title, toggle } = useReadAloud(text);
  return (
    <button type="button" onClick={toggle} disabled={disabled} title={title} aria-label={title}
      className={`${button} disabled:cursor-not-allowed disabled:opacity-50`}>
      {status === 'loading' ? <><Loader2 className="h-3 w-3 animate-spin" />Stop</>
        : status === 'playing' ? <><Square className="h-3 w-3 fill-current" />Stop</>
          : error ? <><VolumeX className="h-3 w-3 text-amber-300" />Read aloud</>
            : <><Volume2 className="h-3 w-3" />Read aloud</>}
    </button>
  );
}

/** Floating toolbar under a message (overlays, takes no layout space). Revealed on hover or keyboard focus. */
export function MessageActions({ text, align = 'left', floating = true, onEdit, onRetry, readAloud }: MessageActionsProps) {
  const { copied, copy } = useCopyToClipboard();
  return (
    <div
      className={floating
        ? `pointer-events-none absolute top-full z-10 -mt-1 flex items-center gap-0.5 rounded-lg border border-white/10 bg-surface-menu px-0.5 py-0.5 opacity-0 shadow-md transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 group-hover/message:pointer-events-auto group-hover/message:opacity-100 ${align === 'right' ? 'right-2' : 'left-0'}`
        : 'flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover/message:opacity-100'}
    >
      <button type="button" onClick={() => void copy(text)} className={button} aria-label="Copy message">
        {copied ? <><Check className="h-3 w-3 text-emerald-400" />Copied</> : <><Copy className="h-3 w-3" />Copy</>}
      </button>
      {readAloud && <ReadAloudButton text={text} />}
      {onEdit && <button type="button" onClick={onEdit} className={button} aria-label="Edit message"><Pencil className="h-3 w-3" />Edit</button>}
      {onRetry && <button type="button" onClick={onRetry} className={button} aria-label="Retry reply"><RotateCcw className="h-3 w-3" />Retry</button>}
    </div>
  );
}

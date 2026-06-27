import { useRef } from 'react';
import { Button } from '@lablnet/ui';
import { useAutosizeTextarea } from '../../hooks/useAutosizeTextarea.js';

interface UserMessageEditorProps {
  draft: string;
  onDraftChange: (value: string) => void;
  canSend: boolean;
  sending: boolean;
  error: string | null;
  onSend: () => void;
  onCancel: () => void;
}

/** Inline editor for one of your messages. ⌘/Ctrl+Enter sends, Esc cancels. */
export function UserMessageEditor({ draft, onDraftChange, canSend, sending, error, onSend, onCancel }: UserMessageEditorProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useAutosizeTextarea(ref, draft);

  return (
    <div className="w-full max-w-[85%] self-end rounded-2xl border border-white/10 bg-surface-input p-3">
      <textarea
        ref={ref}
        autoFocus
        value={draft}
        aria-label="Edit message"
        rows={1}
        onFocus={(event) => event.currentTarget.setSelectionRange(event.currentTarget.value.length, event.currentTarget.value.length)}
        onChange={(event) => onDraftChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!sending) onCancel(); }
          else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); onSend(); }
        }}
        className="block max-h-80 w-full resize-none border-0 bg-transparent p-0 text-sm leading-relaxed text-white outline-none"
      />
      {error && <p role="alert" className="mb-0 mt-2 text-xs text-red-400">{error}</p>}
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="m-0 text-2xs text-subtle-dim">Your earlier version stays available.</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={sending} onClick={onCancel}>Cancel</Button>
          <Button variant="primary" size="sm" disabled={!canSend} onClick={onSend}>{sending ? 'Sending…' : 'Send'}</Button>
        </div>
      </div>
    </div>
  );
}

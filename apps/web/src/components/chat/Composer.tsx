import { ArrowUp, Square } from 'lucide-react';
import { useAutosizeTextarea } from '@flexcrew/ui';
import { useComposer } from '../../hooks/useComposer.js';

interface ComposerProps {
  processing: boolean;
  /** Why sending is unavailable (e.g. no model configured), shown as the placeholder. */
  blockedReason: string | null;
  onSend: (text: string) => void;
  onStop: () => void;
}

/** The message box. All input behaviour lives in `useComposer`. */
export function Composer({ processing, blockedReason, onSend, onStop }: ComposerProps) {
  const composer = useComposer(onSend, processing || blockedReason !== null);
  useAutosizeTextarea(composer.ref, composer.text, 240);

  return (
    <form
      onSubmit={(event) => { event.preventDefault(); composer.submit(); }}
      className="mx-auto flex w-full max-w-4xl items-end gap-2 px-4 pb-4"
    >
      <div className="flex min-w-0 flex-1 items-end gap-2 rounded-2xl border border-white/10 bg-surface-input px-3 py-2 focus-within:border-brand">
        <textarea
          ref={composer.ref}
          rows={1}
          value={composer.text}
          onChange={(event) => composer.setText(event.target.value)}
          onKeyDown={composer.onKeyDown}
          disabled={blockedReason !== null}
          placeholder={blockedReason ?? 'Message FlexCrew…  (Enter to send, Shift+Enter for a new line)'}
          aria-label="Message"
          className="max-h-60 min-h-6 flex-1 resize-none border-0 bg-transparent text-sm text-white outline-none placeholder:text-subtle-dim"
        />
        {processing ? (
          <button type="button" onClick={onStop} aria-label="Stop" className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-white/15 text-white hover:bg-white/25">
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        ) : (
          <button type="submit" disabled={!composer.canSend} aria-label="Send" className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-brand text-brand-on transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-40">
            <ArrowUp className="h-4 w-4" />
          </button>
        )}
      </div>
    </form>
  );
}

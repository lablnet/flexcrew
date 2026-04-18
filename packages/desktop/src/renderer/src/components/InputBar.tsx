import { useState, useRef, useEffect, type KeyboardEvent } from 'react';
import { Send, Square } from 'lucide-react';
import { cn } from '@lablnet/ui';

interface InputBarProps {
  processing: boolean;
  onSend: (text: string) => void;
  onInterrupt: () => void;
}

export function InputBar({ processing, onSend, onInterrupt }: InputBarProps) {
  const [text, setText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!processing) textareaRef.current?.focus();
  }, [processing]);

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed || processing) return;
    onSend(trimmed);
    setText('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const onInput = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  return (
    <div className="shrink-0 border-t border-white/[0.06] bg-[#12121a]/80 px-6 py-4 backdrop-blur-sm">
      <div
        className={cn(
          'mx-auto flex max-w-3xl items-end gap-3 rounded-2xl border border-white/[0.08] bg-[#1a1a24] px-4 py-3',
          'shadow-xl shadow-black/20 ring-1 ring-white/[0.04]',
          'transition-shadow focus-within:border-[#6366f1]/40 focus-within:ring-[#6366f1]/20'
        )}
      >
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onInput={onInput}
          placeholder="Message AgentBuild… (Shift+Enter for new line)"
          rows={1}
          disabled={processing}
          className="max-h-40 min-h-[24px] flex-1 resize-none bg-transparent text-sm leading-relaxed text-white placeholder:text-[#8b8b9a]/60 focus:outline-none disabled:opacity-50"
        />
        {processing ? (
          <button
            type="button"
            onClick={onInterrupt}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/20 text-red-400 transition hover:bg-red-500/30"
            title="Stop"
          >
            <Square className="h-4 w-4 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={!text.trim()}
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition active:scale-95',
              text.trim()
                ? 'bg-[#6366f1] text-white hover:bg-[#818cf8]'
                : 'bg-white/[0.06] text-[#8b8b9a]'
            )}
            title="Send"
          >
            <Send className="h-4 w-4" />
          </button>
        )}
      </div>
      <p className="mx-auto mt-2 max-w-3xl text-center text-[10px] text-[#8b8b9a]/50">
        AgentBuild can make mistakes. Review generated code before applying.
      </p>
    </div>
  );
}
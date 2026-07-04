import { Loader2, Mic, Square } from 'lucide-react';
import { cn } from '@lablnet/ui';

interface VoiceInputButtonProps {
  listening: boolean;
  transcribing?: boolean;
  level?: number;
  supported: boolean;
  disabled?: boolean;
  onToggle: () => void;
  className?: string;
}

/** Purely presentational dictation toggle button with live audio-level glow & transcribing indicator. */
export function VoiceInputButton({
  listening,
  transcribing = false,
  level = 0,
  supported,
  disabled = false,
  onToggle,
  className,
}: VoiceInputButtonProps) {
  if (!supported) return null;

  const scale = listening ? 1 + Math.min(0.22, level * 0.28) : 1;

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      style={listening ? { transform: `scale(${scale.toFixed(3)})` } : undefined}
      className={cn(
        'relative h-8 w-8 rounded-full flex items-center justify-center border-0 cursor-pointer transition disabled:opacity-40',
        listening
          ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30 ring-2 ring-red-400/30'
          : transcribing
            ? 'bg-brand/15 text-brand-lighter'
            : 'bg-white/[0.03] hover:bg-white/[0.08] text-subtle hover:text-white',
        className
      )}
      aria-label={listening ? 'Stop dictation' : 'Type while speaking'}
      title={listening ? 'Stop dictation (keep typing anytime)' : 'Type while speaking (dictate)'}
    >
      {listening ? (
        <Square className="h-3.5 w-3.5 fill-current" />
      ) : transcribing ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <Mic className="h-4 w-4" />
      )}
    </button>
  );
}

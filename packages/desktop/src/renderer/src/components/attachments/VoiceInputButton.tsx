import { Mic, Square } from 'lucide-react';
import { cn } from '@lablnet/ui';

interface VoiceInputButtonProps {
  listening: boolean;
  supported: boolean;
  onToggle: () => void;
  className?: string;
}

export function VoiceInputButton({ listening, supported, onToggle, className }: VoiceInputButtonProps) {
  if (!supported) return null;

  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(
        'h-8 w-8 rounded-full flex items-center justify-center border-0 cursor-pointer transition',
        listening
          ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30 animate-pulse'
          : 'bg-white/[0.03] hover:bg-white/[0.08] text-[#8b8b9a] hover:text-white',
        className,
      )}
      title={listening ? 'Stop dictation' : 'Speak to type'}
    >
      {listening ? <Square className="h-3.5 w-3.5 fill-current" /> : <Mic className="h-4 w-4" />}
    </button>
  );
}
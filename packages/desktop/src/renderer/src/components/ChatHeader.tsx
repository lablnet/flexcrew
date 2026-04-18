import { Cpu } from 'lucide-react';

interface ChatHeaderProps {
  sessionName: string;
  model: string;
}

export function ChatHeader({ sessionName, model }: ChatHeaderProps) {
  const shortModel = model.includes(':') ? model.split(':').slice(1).join(':') : model;

  return (
    <header className="flex shrink-0 items-center justify-between border-b border-white/[0.06] bg-surface-900/50 px-6 py-3.5 backdrop-blur-sm">
      <div>
        <h2 className="text-sm font-semibold text-white">
          {sessionName.replace(/-/g, ' ')}
        </h2>
      </div>
      <div className="flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 ring-1 ring-white/[0.06]">
        <Cpu className="h-3.5 w-3.5 text-accent-400" />
        <span className="max-w-[200px] truncate text-xs text-muted">{shortModel}</span>
      </div>
    </header>
  );
}
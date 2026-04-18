import { Cpu } from 'lucide-react';
import { TopBar } from '@lablnet/ui';

interface ChatHeaderProps {
  sessionName: string;
  model: string;
}

export function ChatHeader({ sessionName, model }: ChatHeaderProps) {
  const shortModel = model.includes(':') ? model.split(':').slice(1).join(':') : model;

  return (
    <TopBar
      className="h-auto shrink-0 border-b border-white/[0.06] bg-[#12121a]/50 px-6 py-3.5 backdrop-blur-sm"
      leftContent={(
        <h2 className="text-sm font-semibold text-white">
          {sessionName.replace(/-/g, ' ')}
        </h2>
      )}
      rightContent={(
        <div className="flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 ring-1 ring-white/[0.06]">
          <Cpu className="h-3.5 w-3.5 text-[#818cf8]" />
          <span className="max-w-[200px] truncate text-xs text-[#8b8b9a]">{shortModel}</span>
        </div>
      )}
    />
  );
}
import { Cpu } from 'lucide-react';
import { TopBar } from '@lablnet/ui';
import type { ContextUsage } from '@agentbuild/core/types/core.js';

interface ChatHeaderProps {
  sessionName: string;
  model: string;
  contextUsage: ContextUsage;
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1)}M`.replace('.0M', 'M');
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(1)}K`.replace('.0K', 'K');
  }
  return String(n);
}

function usageColor(percent: number): string {
  if (percent >= 85) return 'text-[#f87171]';
  if (percent >= 55) return 'text-[#fbbf24]';
  return 'text-[#4ade80]';
}

export function ChatHeader({ sessionName, model, contextUsage }: ChatHeaderProps) {
  const shortModel = model.includes(':') ? model.split(':').slice(1).join(':') : model;
  const { used, total, remaining, percent } = contextUsage;

  return (
    <TopBar
      className="h-auto shrink-0 border-b border-white/[0.06] bg-[#12121a]/50 px-6 py-3.5 backdrop-blur-sm"
      leftContent={(
        <h2 className="text-sm font-semibold text-white">
          {sessionName.replace(/-/g, ' ')}
        </h2>
      )}
      rightContent={(
        <div className="flex items-center gap-3">
          <div
            className="flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 ring-1 ring-white/[0.06]"
            title={`${used.toLocaleString()} used · ${remaining.toLocaleString()} remaining · ${total.toLocaleString()} total`}
          >
            <span className={`text-xs font-medium tabular-nums ${usageColor(percent)}`}>
              {formatTokens(used)} / {formatTokens(total)}
            </span>
            <span className="text-[10px] text-[#6b6b7b]">({percent.toFixed(0)}%)</span>
          </div>
          <div className="flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 ring-1 ring-white/[0.06]">
            <Cpu className="h-3.5 w-3.5 text-[#818cf8]" />
            <span className="max-w-[200px] truncate text-xs text-[#8b8b9a]">{shortModel}</span>
          </div>
        </div>
      )}
    />
  );
}
import { Bot, Circle, Hand, Hourglass } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { AgentBarModel } from '../../../lib/browserChrome.js';

const TONE = {
  ready: { icon: Bot, bar: 'bg-brand/10 text-brand-lightest', button: 'bg-white/[0.08] text-white hover:bg-white/[0.14]' },
  manual: { icon: Hand, bar: 'bg-white/[0.04] text-subtle-light', button: 'bg-brand text-brand-on hover:bg-brand-hover' },
  waiting: { icon: Hourglass, bar: 'bg-amber-500/15 text-amber-300', button: 'bg-amber-500/25 text-amber-300 hover:bg-amber-500/35' },
  recording: { icon: Circle, bar: 'bg-red-500/15 text-red-300', button: 'bg-red-500/25 text-red-300 hover:bg-red-500/35' },
} as const;

/** Infobar under the toolbar saying who controls the page, with one action. */
export function BrowserAgentBar({ model, narrow }: { model: AgentBarModel; narrow: boolean }) {
  const tone = TONE[model.tone];
  const Icon = tone.icon;
  return (
    <div role="status" className={cn('flex min-h-8 shrink-0 items-center gap-2 border-b border-white/[0.06] px-3 py-1', tone.bar)}>
      <Icon className={cn('h-3.5 w-3.5 shrink-0', model.tone === 'recording' && 'animate-pulse fill-current')} />
      <span className="min-w-0 flex-1 truncate text-micro" title={model.message}>
        {narrow ? model.message.split('.')[0] : model.message}
      </span>
      {model.actionLabel && (
        <button
          type="button"
          onClick={model.onAction}
          // Plain concatenation: tailwind-merge would drop the custom `text-micro` size next to a text colour.
          className={`shrink-0 cursor-pointer rounded-md border-0 px-2.5 py-1 text-micro font-medium transition ${tone.button}`}
        >
          {model.actionLabel}
        </button>
      )}
    </div>
  );
}

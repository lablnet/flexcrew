import { Globe } from 'lucide-react';
import { useBackgroundBrowser } from '../../hooks/useBackgroundBrowser.js';

/** Header chip shown while the agent uses the in-app browser out of view; Show opens the browser pane on that page. */
export function BackgroundBrowserChip({ sessionName }: { sessionName: string }) {
  const { chip, show } = useBackgroundBrowser(sessionName);
  if (!chip) return null;
  return (
    <div
      role="status"
      aria-label={chip.label}
      title={chip.detail}
      className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-2 py-1 text-xs font-medium ${
        chip.needsAttention ? 'bg-amber-500/15 text-amber-300' : 'bg-brand/10 text-brand-lightest'
      }`}
    >
      <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="chat-header-wide truncate whitespace-nowrap">{chip.label}</span>
      <button
        type="button"
        onClick={show}
        className="cursor-pointer rounded-md border-0 bg-white/[0.08] px-2 py-0.5 text-xs font-medium text-white transition hover:bg-white/[0.16]"
      >
        Show
      </button>
    </div>
  );
}

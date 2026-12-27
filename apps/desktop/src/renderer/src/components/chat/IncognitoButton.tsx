import { Ghost } from 'lucide-react';
import { useIncognito } from '../../contexts/IncognitoContext.js';
import { INCOGNITO_COPY } from '../../lib/incognito.js';

/**
 * The ghost in the chat header. On an empty chat it swaps to an incognito one (and back); once an
 * incognito chat has started it stays as a label, so it is always clear the chat is not saved.
 */
export function IncognitoButton() {
  const incognito = useIncognito();
  if (incognito.active && !incognito.canLeave) {
    return (
      <span title={INCOGNITO_COPY.pillTitle} className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-2 py-1 text-xs font-medium text-white">
        <Ghost className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="chat-header-wide whitespace-nowrap">{INCOGNITO_COPY.pill}</span>
      </span>
    );
  }
  if (!incognito.active && !incognito.canStart) return null;
  const label = incognito.active ? INCOGNITO_COPY.leave : INCOGNITO_COPY.start;
  return (
    <button type="button" onClick={incognito.active ? incognito.leave : incognito.start} disabled={incognito.busy}
      aria-pressed={incognito.active} aria-label={label} title={label}
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-0 px-2 py-1 text-xs font-medium transition disabled:cursor-default disabled:opacity-50 ${incognito.active ? 'bg-white/[0.08] text-white ring-1 ring-white/20' : 'bg-transparent text-subtle hover:bg-white/[0.06] hover:text-white'}`}>
      <Ghost className="h-4 w-4 shrink-0" aria-hidden="true" />
      {incognito.active && <span className="chat-header-wide whitespace-nowrap">{INCOGNITO_COPY.pill}</span>}
    </button>
  );
}

import { GitPullRequest } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { useAutoFixOffer } from '../../hooks/useAutoFixOffer.js';

interface AutoFixOfferCardProps {
  sessionName: string;
  /** The chat can have a pull request (a Code chat). */
  enabled: boolean;
  processing: boolean;
}

/**
 * Asks once, at the end of the conversation, whether to turn Auto-fix on for the chat's open pull
 * request. It is a question for the user only: nothing here is sent to the assistant.
 */
export function AutoFixOfferCard({ sessionName, enabled, processing }: AutoFixOfferCardProps) {
  const { offer, busy, error, accept, dismiss } = useAutoFixOffer({ sessionName, enabled, processing });
  if (!offer) return null;
  return (
    <div role="group" aria-labelledby="auto-fix-offer" data-testid="auto-fix-offer" className="my-3 rounded-xl border border-brand/30 bg-brand/[0.06] p-3.5 text-left">
      <div className="flex items-start gap-2.5">
        <GitPullRequest className="mt-0.5 h-4 w-4 shrink-0 text-brand-lighter" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p id="auto-fix-offer" className="m-0 text-sm font-medium text-white">Turn on Auto-fix for this pull request?</p>
          <p className="m-0 mt-0.5 truncate text-xs text-subtle" title={`${offer.label} ${offer.title}`}>{offer.label} · {offer.title}</p>
          <p className="m-0 mt-1.5 text-xs leading-relaxed text-subtle">
            When a check fails or a collaborator comments, FlexCrew asks the assistant in this chat to fix it. It never merges, and you can switch it off in Changes.
          </p>
          {error && <p role="alert" className="m-0 mt-1.5 text-xs text-red-300">{error}</p>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" size="sm" onClick={dismiss} disabled={busy} data-testid="auto-fix-offer-dismiss">Not now</Button>
        <Button variant="primary" size="sm" onClick={accept} disabled={busy} data-testid="auto-fix-offer-accept">Yes, turn it on</Button>
      </div>
    </div>
  );
}

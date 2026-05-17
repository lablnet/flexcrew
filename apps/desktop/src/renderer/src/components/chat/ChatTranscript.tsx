import { useMemo,useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { FinanceProposal } from '@flexcrew/core/types/finance.js';
import type { ChatMessage } from '../../../../shared/types.js';
import { groupToolMessages,isToolOutputItem } from '../../utils/groupToolMessages.js';
import { FinanceProposalCard } from '../finance/FinanceProposalCard.js';
import { MessageBubble } from './MessageBubble.js';
import { ToolOutputBlock } from './ToolOutputBlock.js';

interface ChatTranscriptProps {
  model?: string;
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
  onApplyFinanceProposal?: (proposal: FinanceProposal) => void;
  financeCurrency?: string;
}

function tryParseFinanceProposal(content: string): FinanceProposal | null {
  if (!content || !content.includes('requiresApproval')) return null;
  try {
    const data = JSON.parse(content);
    if (data?.requiresApproval && data?.proposal) {
      return data.proposal as FinanceProposal;
    }
  } catch {}
  return null;
}

export function ChatTranscript({
  model, messages, streamText, processing, status, error, onApplyFinanceProposal, financeCurrency,
}: ChatTranscriptProps) {
  const [proposalStatuses, setProposalStatuses] = useState<Record<string, 'approved' | 'rejected'>>(() => {
    try {
      const stored = localStorage.getItem('flexcrew_finance_proposals');
      return stored ? JSON.parse(stored) : {};
    } catch {
      return {};
    }
  });

  const displayItems = useMemo(
    () => groupToolMessages(messages, { processing }),
    [messages, processing],
  );

  const recordDecision = (id: string, decision: 'approved' | 'rejected') => {
    setProposalStatuses(previous => {
      const next = { ...previous, [id]: decision };
      try { localStorage.setItem('flexcrew_finance_proposals', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  return (
    <div className="flex-1 flex flex-col">
      <div className="mx-auto w-full max-w-3xl flex-1 px-4">
        {displayItems.map((item) => {
          if (isToolOutputItem(item)) {
            const proposal = tryParseFinanceProposal(item.content);
            if (proposal) {
              return (
                <FinanceProposalCard
                  key={item.id}
                  proposal={proposal}
                  currency={financeCurrency}
                  disabled={processing}
                  statusOverride={proposalStatuses[proposal.id]}
                  onApprove={(p) => {
                    recordDecision(p.id, 'approved');
                    onApplyFinanceProposal?.(p);
                  }}
                  onReject={(p) => {
                    recordDecision(p.id, 'rejected');
                  }}
                />
              );
            }
            return (
              <ToolOutputBlock
                key={item.id}
                label={item.label}
                content={item.content}
                pending={item.pending}
                attachments={item.attachments}
              />
            );
          }
          return <MessageBubble key={item.id} message={item} />;
        })}

        {streamText && (
          <MessageBubble
            streaming
            message={{
              id: 'streaming',
              model,
              role: 'assistant',
              content: streamText,
              kind: 'markdown',
              timestamp: new Date().toISOString(),
            }}
          />
        )}

        {processing && !streamText && (
          <div className="flex items-center gap-2 px-2 py-3 text-xs text-subtle">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-light" />
            <span>{status || 'Working...'}</span>
          </div>
        )}

        {error && (
          <div className="my-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300 text-left">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}

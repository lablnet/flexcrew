import { CHAT_COLUMN_WIDTH } from '../lib/chatLayout.js';
import { Fragment, useContext, useMemo } from 'react';
import { MessageBranchingContext } from '../contexts/MessageBranchingContext.js';
import { findRetryTarget, runRetry, type RetryTarget } from '../lib/messageEditing.js';
import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ChatMessage } from '@flexcrew/client/types/chat.js';
import { groupToolMessages, isToolOutputItem, type ToolOutputItem } from '../utils/groupToolMessages.js';
import { MessageBubble } from './MessageBubble.js';
import { ToolOutputBlock } from './ToolOutputBlock.js';

interface ChatTranscriptProps {
  model?: string;
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
  compact?: boolean;
  /** Lets a workspace draw a tool result its own way (return null to use the standard output block). */
  renderToolOutput?: (item: ToolOutputItem) => ReactNode | null;
  /** Re-sends a previous prompt; enables Retry on the latest assistant reply. */
  onRetry?: (prompt: string) => void;
  /** Drawn after the last message, such as the host's approval or question waiting for an answer. */
  footer?: ReactNode;
}

export function ChatTranscript({
  model, messages, streamText, processing, status, error, compact = false, renderToolOutput, onRetry, footer,
}: ChatTranscriptProps) {
  const displayItems = useMemo(
    () => groupToolMessages(messages, { processing }),
    [messages, processing],
  );

  // Retry applies to the last assistant reply; it runs as a new version of the prompt when possible.
  const branching = useContext(MessageBranchingContext);
  const retryTarget = useMemo(() => (!onRetry || processing ? null : findRetryTarget(messages)), [messages, onRetry, processing]);
  const retry = (target: RetryTarget) =>
    void runRetry(target, { edit: compact ? undefined : branching?.edit, resend: onRetry });

  return (
    <div className="flex-1 flex flex-col">
      <div className={`mx-auto w-full ${CHAT_COLUMN_WIDTH} flex-1 px-4 ${compact ? 'space-y-2' : ''}`}>
        {displayItems.map((item) => {
          if (isToolOutputItem(item)) {
            const custom = renderToolOutput?.(item);
            if (custom) return <Fragment key={item.id}>{custom}</Fragment>;
            return (
              <ToolOutputBlock
                key={item.id}
                label={item.label}
                content={item.content}
                pending={item.pending}
                attachments={item.attachments}
                compact={compact}
              />
            );
          }
          return <MessageBubble key={item.sourceId ?? item.id} message={item} compact={compact} onRetry={retryTarget && retryTarget.reply === item.id ? () => retry(retryTarget) : undefined} />;
        })}

        {streamText && (
          <MessageBubble
            streaming
            compact={compact}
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

        {footer}

        {error && (
          <div className="my-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300 text-left">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}

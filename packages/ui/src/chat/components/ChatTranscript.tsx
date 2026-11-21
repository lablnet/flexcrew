import { CHAT_COLUMN_WIDTH } from '../lib/chatLayout.js';
import { Fragment, useCallback, useContext, useMemo, useState } from 'react';
import { MessageBranchingContext } from '../contexts/MessageBranchingContext.js';
import { useChatHost } from '../contexts/ChatHostContext.js';
import { findRetryTarget, runRetry, userMessageAfterReplies, type RetryTarget } from '../lib/messageEditing.js';
import type { ReactNode } from 'react';
import type { ChatMessage } from '@flexcrew/client/types/chat.js';
import { groupToolMessages, isToolOutputItem, type ToolOutputItem } from '../utils/groupToolMessages.js';
import { MessageBubble } from './MessageBubble.js';
import { ToolOutputBlock } from './ToolOutputBlock.js';
import { ToolRunGroup } from './ToolRunGroup.js';
import { foldToolRuns, isToolRunItem } from '../lib/toolRuns.js';
import { TurnStatus } from './TurnStatusLine.js';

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
  /** Identifies the chat so its turn timer survives switching chats. Defaults to one shared clock. */
  timerKey?: string;
  /** Drawn after the last message, such as the host's approval or question waiting for an answer. */
  footer?: ReactNode;
}

export function ChatTranscript({
  model, messages, streamText, processing, status, error, compact = false, renderToolOutput, onRetry, timerKey, footer,
}: ChatTranscriptProps) {
  // Steps a host draws as cards stay on their own; runs of plain steps fold into one line.
  const displayItems = useMemo(
    () => foldToolRuns(groupToolMessages(messages, { processing }), (item) => renderToolOutput?.(item) != null),
    [messages, processing, renderToolOutput],
  );

  // Retry applies to the last assistant reply; it runs as a new version of the prompt when possible.
  const branching = useContext(MessageBranchingContext);
  const { ErrorAction } = useChatHost();
  const retryTarget = useMemo(() => (!onRetry || processing ? null : findRetryTarget(messages)), [messages, onRetry, processing]);
  const retry = (target: RetryTarget) =>
    void runRetry(target, { edit: compact ? undefined : branching?.edit, resend: onRetry });

  // For each reply, your next message: the host's Fork stops before it, and Rewind edits it.
  const nextUserMessage = useMemo(() => userMessageAfterReplies(messages), [messages]);
  const canRewind = !compact && !!branching && !branching.busy && !processing;
  const [editRequest, setEditRequest] = useState<string | null>(null);
  const clearEditRequest = useCallback(() => setEditRequest(null), []);

  return (
    <div className="flex-1 flex flex-col">
      <div className={`mx-auto w-full ${CHAT_COLUMN_WIDTH} flex-1 px-4 ${compact ? 'space-y-2' : ''}`}>
        {displayItems.map((item) => {
          if (isToolRunItem(item)) return <ToolRunGroup key={item.id} steps={item.steps} compact={compact} />;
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
          const next = nextUserMessage.get(item.id);
          return (
            <MessageBubble
              key={item.sourceId ?? item.id}
              message={item}
              compact={compact}
              onRetry={retryTarget && retryTarget.reply === item.id ? () => retry(retryTarget) : undefined}
              nextUserMessageId={next}
              onRewind={canRewind && next ? () => setEditRequest(next) : undefined}
              editRequested={!!item.sourceId && editRequest === item.sourceId}
              onEditRequestHandled={clearEditRequest}
            />
          );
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

        {/* Status text only before the reply starts streaming; the elapsed time stays for the whole turn. */}
        <TurnStatus processing={processing} timerKey={timerKey} status={streamText ? undefined : status} />

        {footer}

        {error && (
          <div role="alert" className="my-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300 text-left">
            <p className="m-0 whitespace-pre-wrap break-words">{error}</p>
            {ErrorAction && <ErrorAction error={error} />}
          </div>
        )}
      </div>
    </div>
  );
}

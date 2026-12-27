import type { ReactNode } from 'react';
import { ArrowDown } from 'lucide-react';
import { useStickToBottom } from '../../hooks/useStickToBottom.js';
import type { AgentMode, PermissionMode } from '@flexcrew/core/types/agent.js';
import type { ChatMessage, MessageAttachment, SkillInfo, SlashCommandInfo } from '../../../../shared/types.js';
import { ChatTranscript, type ToolOutputItem } from '@flexcrew/ui';
import { ChatEmptyState } from './ChatEmptyState.js';
import { InlinePrompts } from './InlinePrompts.js';
import { AutoFixOfferCard } from './AutoFixOfferCard.js';
import { WithReplyActions } from './ReplyActions.js';
import { chatTimerKey } from '../../lib/turnTimerKeys.js';

interface ChatViewProps {
  model?: string;
  agentMode?: AgentMode;
  activeTab: 'chat' | 'cowork' | 'code' | 'design' | 'diagram' | 'datahub';
  sessionName: string;
  coworkWorkspaceFolder?: string;
  coworkConnectedDirs?: string[];
  codeWorkspaceFolder?: string;
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
  commands?: SlashCommandInfo[];
  skills?: SkillInfo[];
  permissionMode?: PermissionMode;
  onSetPermissionMode?: (mode: PermissionMode) => void;
  onSend: (text: string, attachments?: MessageAttachment[]) => void;
  onInterrupt?: () => void;
  onPickCoworkFolder?: () => void;
  onRemoveCoworkFolder?: (path: string) => void;
  onSetCoworkPrimaryFolder?: (path: string) => void;
  onCreateCoworkProject?: () => void;
  renderToolOutput?: (item: ToolOutputItem) => ReactNode | null;
  /** Show the open chat's approvals and questions here. Off for a view that may be hidden (Finance's page stays mounted). */
  showPrompts?: boolean;
}

/**
 * Conversation area: the empty start screen or the transcript. The composer lives in InputBar,
 * so every workspace shares one input implementation.
 */
export function ChatView({
  model,
  activeTab,
  sessionName,
  codeWorkspaceFolder,
  messages,
  streamText,
  processing,
  status,
  error,
  renderToolOutput,
  onSend,
  showPrompts = true,
}: ChatViewProps) {
  const showEmpty = messages.length === 0 && !processing && !streamText;
  const scroll = useStickToBottom([messages, streamText, processing], processing ? messages.findLast((message) => message.role === 'user')?.id : undefined, !showEmpty);

  return (
    <div data-prompt-surface="chat" className="relative flex min-h-0 flex-1 flex-col">
      <div ref={scroll.ref} onScroll={scroll.onScroll} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto bg-background text-white">
        {showEmpty ? (
          <ChatEmptyState activeTab={activeTab} error={error} />
        ) : (
          <WithReplyActions>
          <ChatTranscript
            model={model}
            messages={messages}
            streamText={streamText}
            processing={processing}
            status={status}
            error={error}
            renderToolOutput={renderToolOutput}
            onRetry={onSend ? (prompt) => onSend(prompt) : undefined}
            timerKey={chatTimerKey(sessionName)}
            footer={showPrompts ? (
              <>
                <InlinePrompts surface="chat" />
                <AutoFixOfferCard sessionName={sessionName} enabled={activeTab === 'code' && !!codeWorkspaceFolder} processing={processing} />
              </>
            ) : undefined}
          />
          </WithReplyActions>
        )}
      </div>
      {scroll.showJump && !showEmpty && (
        <button
          type="button"
          onClick={scroll.jumpToBottom}
          className="absolute bottom-3 left-1/2 flex -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-surface-menu px-3 py-1.5 text-xs text-white shadow-lg transition hover:bg-surface-hover"
        >
          <ArrowDown className="h-3.5 w-3.5" />
          {processing ? 'Jump to latest' : 'Scroll to bottom'}
        </button>
      )}
    </div>
  );
}

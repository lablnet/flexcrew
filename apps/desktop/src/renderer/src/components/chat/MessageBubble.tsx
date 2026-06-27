import { localAgentCatalog } from '@flexcrew/core/services/settings/types.js';
import type { ChatMessage } from '../../../../shared/types.js';
import { MessageActions } from './MessageActions.js';
import { dispatchAppCommand } from '../../lib/appCommands.js';
import { cn } from '@lablnet/ui';
import { Bot, User, Wrench, Sparkles } from 'lucide-react';
import { MarkdownContent } from './MarkdownContent.js';
import { MessageAttachments } from './attachments/MessageAttachments.js';
import { DiffBlock } from './DiffBlock.js';
import { parseFileChange } from '@flexcrew/client/utils/formatFileChange.js';
import { isFileChangeResult } from '@flexcrew/core/utils/toolResult.js';
import { parseSupervisorDelegation } from '../../utils/supervisorMessage.js';

interface MessageBubbleProps {
  message: ChatMessage;
  /** Re-ask the previous prompt (only passed for the latest assistant reply). */
  onRetry?: () => void;
  streaming?: boolean;
  compact?: boolean;
}

function roleLabel(message: ChatMessage): string {
  if (message.role === 'user') return 'You';
  if (message.role === 'activity') return 'FlexCrew';
  if (message.role === 'tool') return 'Change';
  if (message.role === 'system') return 'System';
  return 'FlexCrew';
}

function RoleIcon({ message }: { message: ChatMessage }) {
  if (message.role === 'user') return <User className="h-4 w-4" />;
  if (message.role === 'activity') return <Wrench className="h-4 w-4" />;
  if (message.role === 'tool') return <Sparkles className="h-4 w-4" />;
  if (message.role === 'system') return <Sparkles className="h-4 w-4 text-brand-lighter" />;
  return <Bot className="h-4 w-4" />;
}

export function MessageBubble({ message, streaming, compact = false, onRetry }: MessageBubbleProps) {
  const isUser = message.role === 'user';
  const isActivity = message.role === 'activity';
  const supervisor = !isUser && !isActivity ? parseSupervisorDelegation(message.content) : null;
  const displayContent = supervisor ? supervisor.body : message.content;

  const body = (() => {
    if (message.kind === 'diff' || (message.role === 'tool' && isFileChangeResult(message.content))) {
      const parsed = parseFileChange(message.content);
      return (
        <DiffBlock
          filePath={message.meta || parsed.filePath}
          action={parsed.action}
          diffBody={parsed.diffBody}
        />
      );
    }

    if (isUser) {
      return (
        <>
          {message.content && message.content !== '(attachments only)' && (
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-white/95">{message.content}</p>
          )}
          {message.attachments?.length ? (
            <MessageAttachments attachments={message.attachments} />
          ) : null}
        </>
      );
    }

    if (isActivity) {
      return (
        <p className="text-sm text-white/70">
          <span className="font-medium text-brand-lighter">◆ </span>
          {message.content}
        </p>
      );
    }

    return (
      <>
        <MarkdownContent content={displayContent} />
        {message.attachments?.length ? (
          <MessageAttachments attachments={message.attachments} />
        ) : null}
      </>
    );
  })();

  return (
    <div
      className={cn(
        'group/message relative flex gap-3',
        compact ? 'rounded-xl px-2 py-2' : 'py-2.5',
        // User turns are a soft right-aligned bubble; assistant turns read as plain text.
        isUser && compact && 'ml-auto w-fit max-w-[90%] bg-white/[0.08] px-3',
        isUser && !compact && 'ml-auto w-fit max-w-[85%] rounded-2xl bg-white/[0.07] px-4',
        !isUser && !compact && message.role === 'system' && 'rounded-xl bg-brand/5 px-3 ring-1 ring-brand/15',
        streaming && 'animate-pulse-subtle'
      )}
    >
      {!compact && (isActivity || message.role === 'system' || message.role === 'tool') && <div
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
          isUser
            ? 'bg-brand/25 text-brand-lighter'
            : isActivity
              ? 'bg-white/[0.04] text-subtle'
              : message.role === 'system'
                ? 'bg-brand/15 text-brand-lighter'
                : 'bg-white/[0.06] text-white/70'
        )}
      >
        <RoleIcon message={message} />
      </div>}
      <div className="min-w-0 flex-1 pt-0.5">
        <p className={isUser ? 'sr-only' : 'mb-1 text-xs font-medium text-subtle-dim'}>
          {roleLabel(message)}
          {message.role === 'assistant' && message.model && (
            <span aria-label="Reply model" className="ml-2 font-normal text-subtle-dim" title={message.model}>
              · {localAgentCatalog.find(agent => message.model?.startsWith(agent.id + ':'))?.name ?? message.model.slice(message.model.indexOf(':') + 1)}
            </span>
          )}
          {supervisor && (
            <span className="ml-2 inline-flex items-center rounded-md bg-brand/15 px-1.5 py-0.5 text-[10px] font-medium text-brand-lighter ring-1 ring-brand/25">
              Supervisor → {supervisor.role}
            </span>
          )}
          {streaming && <span className="ml-2 text-brand-light">typing…</span>}
        </p>
        {body}
        {!compact && !streaming && (isUser || message.role === 'assistant') && displayContent.trim() && (
          <MessageActions
            text={displayContent}
            align={isUser ? 'right' : 'left'}
            onEdit={isUser ? () => dispatchAppCommand({ type: 'prefill-composer', text: displayContent }) : undefined}
            onRetry={onRetry}
          />
        )}
      </div>
    </div>
  );
}

import { localAgentCatalog } from '@flexcrew/core/services/settings/types.js';
import type { ChatMessage } from '../../../../shared/types.js';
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

export function MessageBubble({ message, streaming, compact = false }: MessageBubbleProps) {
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
        'flex gap-3 rounded-xl',
        compact ? 'px-2 py-2' : 'px-3 py-3',
        isUser && compact && 'ml-auto w-fit max-w-[90%] bg-white/[0.08] px-3',
        isUser && !compact && 'bg-brand/10 ring-1 ring-brand/15',
        !isUser && !compact && (message.role === 'system' ? 'bg-brand/5 ring-1 ring-brand/15' : 'bg-white/[0.02]'),
        streaming && 'animate-pulse-subtle'
      )}
    >
      {!compact && <div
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
        <p className={compact && isUser ? 'sr-only' : 'mb-1 text-xs font-medium text-subtle'}>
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
      </div>
    </div>
  );
}

import type { ChatMessage } from '../../../../shared/types.js';
import { cn } from '@lablnet/ui';
import { Bot, User, Wrench, Sparkles } from 'lucide-react';
import { MarkdownContent } from './MarkdownContent.js';
import { MessageAttachments } from './attachments/MessageAttachments.js';
import { DiffBlock } from './DiffBlock.js';
import { parseFileChange } from '@agentbuild/client/utils/formatFileChange.js';
import { isFileChangeResult } from '@agentbuild/core/utils/toolResult.js';

interface MessageBubbleProps {
  message: ChatMessage;
  streaming?: boolean;
}

function roleLabel(message: ChatMessage): string {
  if (message.role === 'user') return 'You';
  if (message.role === 'activity') return 'AgentBuild';
  if (message.role === 'tool') return 'Change';
  return 'AgentBuild';
}

function RoleIcon({ message }: { message: ChatMessage }) {
  if (message.role === 'user') return <User className="h-4 w-4" />;
  if (message.role === 'activity') return <Wrench className="h-4 w-4" />;
  if (message.role === 'tool') return <Sparkles className="h-4 w-4" />;
  return <Bot className="h-4 w-4" />;
}

export function MessageBubble({ message, streaming }: MessageBubbleProps) {
  const isUser = message.role === 'user';
  const isActivity = message.role === 'activity';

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
          <span className="font-medium text-[#a5b4fc]">◆ </span>
          {message.content}
        </p>
      );
    }

    return <MarkdownContent content={message.content} />;
  })();

  return (
    <div
      className={cn(
        'flex gap-3 rounded-xl px-3 py-3',
        isUser
          ? 'bg-[rgba(99,102,241,0.08)] ring-1 ring-[rgba(99,102,241,0.14)]'
          : 'bg-white/[0.02]',
        streaming && 'animate-pulse-subtle'
      )}
    >
      <div
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
          isUser
            ? 'bg-[#6366f1]/25 text-[#a5b4fc]'
            : isActivity
              ? 'bg-white/[0.04] text-[#8b8b9a]'
              : 'bg-white/[0.06] text-white/70'
        )}
      >
        <RoleIcon message={message} />
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="mb-1 text-xs font-medium text-[#8b8b9a]">
          {roleLabel(message)}
          {streaming && <span className="ml-2 text-[#818cf8]">typing…</span>}
        </p>
        {body}
      </div>
    </div>
  );
}
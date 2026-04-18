import type { ChatMessage } from '../../../shared/types.js';
import { cn } from '../lib/cn.js';
import { Bot, User, Wrench, Sparkles } from 'lucide-react';
import { MarkdownContent } from './MarkdownContent.js';
import { DiffBlock } from './DiffBlock.js';
import { parseFileChange } from '@agentbuild/client/utils/formatFileChange.js';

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
    if (message.kind === 'diff' || message.role === 'tool') {
      const parsed = parseFileChange(message.content);
      if (parsed.hasDiffStructure || parsed.diffBody.includes('[OK]') || parsed.diffBody.includes('```')) {
        return (
          <DiffBlock
            filePath={message.meta || parsed.filePath}
            action={parsed.action}
            diffBody={parsed.diffBody}
          />
        );
      }
    }

    if (isUser) {
      return (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-white/95">{message.content}</p>
      );
    }

    if (isActivity) {
      return (
        <p className="text-sm text-white/70">
          <span className="font-medium text-accent-300">◆ </span>
          {message.content}
        </p>
      );
    }

    return <MarkdownContent content={message.content} />;
  })();

  return (
    <div
      className={cn(
        'flex gap-3 px-6 py-3',
        isUser ? 'bg-transparent' : 'bg-white/[0.02]',
        streaming && 'animate-pulse-subtle'
      )}
    >
      <div
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
          isUser
            ? 'bg-accent-500/20 text-accent-300'
            : isActivity
              ? 'bg-white/[0.04] text-muted'
              : 'bg-white/[0.06] text-white/70'
        )}
      >
        <RoleIcon message={message} />
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="mb-1 text-xs font-medium text-muted">
          {roleLabel(message)}
          {streaming && <span className="ml-2 text-accent-400">typing…</span>}
        </p>
        {body}
      </div>
    </div>
  );
}
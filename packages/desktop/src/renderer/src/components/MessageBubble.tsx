import type { ChatMessage } from '../../../shared/types.js';
import { cn } from '../lib/cn.js';
import { Bot, User } from 'lucide-react';

interface MessageBubbleProps {
  message: ChatMessage;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === 'user';

  return (
    <div className={cn('flex gap-3 px-6 py-3', isUser ? 'bg-transparent' : 'bg-white/[0.02]')}>
      <div
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
          isUser ? 'bg-accent-500/20 text-accent-300' : 'bg-white/[0.06] text-white/70'
        )}
      >
        {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="mb-1 text-xs font-medium text-muted">
          {isUser ? 'You' : 'AgentBuild'}
        </p>
        <div className="whitespace-pre-wrap text-sm leading-relaxed text-white/90">
          {message.content}
        </div>
      </div>
    </div>
  );
}
import { useEffect, useMemo, useRef } from 'react';
import type { ChatMessage } from '../../../shared/types.js';
import { MessageBubble } from './MessageBubble.js';
import { ToolOutputBlock } from './ToolOutputBlock.js';
import { groupToolMessages, isToolOutputItem } from '../utils/groupToolMessages.js';
import { Loader2 } from 'lucide-react';

interface ChatViewProps {
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
}

export function ChatView({
  messages,
  streamText,
  processing,
  status,
  error,
}: ChatViewProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const displayItems = useMemo(
    () => groupToolMessages(messages, { processing }),
    [messages, processing],
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamText, processing]);

  const showEmpty = messages.length === 0 && !processing && !streamText;

  return (
    <div className="flex-1 overflow-y-auto text-white">
      {showEmpty && (
        <div className="flex h-full flex-col items-center justify-center px-8 text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6366f1]/20 to-violet-600/20 ring-1 ring-white/[0.08]">
            <span className="text-2xl text-[#a5b4fc]">✦</span>
          </div>
          <h2 className="text-lg font-semibold text-white">What can I help you build?</h2>
          <p className="mt-2 max-w-md text-sm text-[#8b8b9a]">
            Ask me to write code, debug issues, refactor files, or explore your project.
            Sessions are saved automatically.
          </p>
        </div>
      )}

      <div className="mx-auto w-full max-w-3xl">
        {displayItems.map((item) =>
          isToolOutputItem(item) ? (
            <ToolOutputBlock
              key={item.id}
              label={item.label}
              content={item.content}
              pending={item.pending}
            />
          ) : (
            <MessageBubble key={item.id} message={item} />
          )
        )}

        {streamText && (
          <MessageBubble
            streaming
            message={{
              id: 'streaming',
              role: 'assistant',
              content: streamText,
              kind: 'markdown',
              timestamp: new Date().toISOString(),
            }}
          />
        )}

        {processing && !streamText && (
          <div className="flex items-center gap-2 px-2 py-3 text-xs text-[#8b8b9a]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#818cf8]" />
            <span>{status || 'Working...'}</span>
          </div>
        )}

        {error && (
          <div className="my-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}
      </div>

      <div ref={bottomRef} />
    </div>
  );
}
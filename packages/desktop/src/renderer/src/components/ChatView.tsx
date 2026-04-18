import { useEffect, useRef } from 'react';
import type { ChatMessage } from '../../../shared/types.js';
import { MessageBubble } from './MessageBubble.js';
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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamText, processing]);

  const showEmpty = messages.length === 0 && !processing && !streamText;

  return (
    <div className="flex-1 overflow-y-auto">
      {showEmpty && (
        <div className="flex h-full flex-col items-center justify-center px-8 text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-accent-500/20 to-violet-600/20 ring-1 ring-white/[0.08]">
            <span className="text-2xl">✦</span>
          </div>
          <h2 className="text-lg font-semibold text-white">What can I help you build?</h2>
          <p className="mt-2 max-w-md text-sm text-muted">
            Ask me to write code, debug issues, refactor files, or explore your project.
            Sessions are saved automatically.
          </p>
        </div>
      )}

      {messages.map((msg) => (
        <MessageBubble key={msg.id} message={msg} />
      ))}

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
        <div className="flex items-center gap-2 px-6 py-3 text-xs text-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>{status || 'Working...'}</span>
        </div>
      )}

      {error && (
        <div className="mx-6 my-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
import { useEffect, useMemo, useRef } from 'react';
import { Briefcase, Hammer, Loader2 } from 'lucide-react';
import type { AgentMode } from '@agentbuild/core/types/agent.js';
import type { ChatMessage } from '../../../shared/types.js';
import { MessageBubble } from './MessageBubble.js';
import { ToolOutputBlock } from './ToolOutputBlock.js';
import { groupToolMessages, isToolOutputItem } from '../utils/groupToolMessages.js';

const EMPTY_STATE: Record<
  AgentMode,
  { title: string; description: string; examples: string[] }
> = {
  build: {
    title: 'What can I help you build?',
    description:
      'Ask me to write code, debug issues, refactor files, run tests, or explore your project. Sessions are saved automatically.',
    examples: [
      'Fix the failing test in packages/core',
      'Add a unit test for subagentRegistry',
      'Explain how agentHost.ts wires IPC',
    ],
  },
  cowork: {
    title: 'What knowledge work can I tackle?',
    description:
      'Ask for reports, spreadsheets, slide outlines, file organization, or research synthesis. Deliverables land in outputs/.',
    examples: [
      'Create a quarterly summary spreadsheet from my notes',
      'Organize my Downloads folder by file type',
      'Draft a project status report in outputs/',
    ],
  },
};

interface ChatViewProps {
  agentMode: AgentMode;
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
}

export function ChatView({
  agentMode,
  messages,
  streamText,
  processing,
  status,
  error,
}: ChatViewProps) {
  const empty = EMPTY_STATE[agentMode];
  const ModeIcon = agentMode === 'cowork' ? Briefcase : Hammer;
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
            <ModeIcon className="h-7 w-7 text-[#a5b4fc]" />
          </div>
          <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-[#818cf8]">
            {agentMode === 'cowork' ? 'Cowork mode' : 'Build mode'}
          </p>
          <h2 className="text-lg font-semibold text-white">{empty.title}</h2>
          <p className="mt-2 max-w-md text-sm text-[#8b8b9a]">{empty.description}</p>
          <ul className="mt-5 max-w-md space-y-2 text-left text-xs text-[#8b8b9a]">
            {empty.examples.map((example) => (
              <li key={example} className="rounded-lg bg-white/[0.03] px-3 py-2 ring-1 ring-white/[0.06]">
                “{example}”
              </li>
            ))}
          </ul>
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
import { useMemo, type ReactNode } from 'react';
import { GitFork, Loader2, MessageSquareQuote } from 'lucide-react';
import { ChatHostProvider, messageActionButtonClass, useChatHost } from '@flexcrew/ui';
import { useReplyActions } from '../../hooks/useReplyActions.js';

/**
 * Adds Fork and Ask in side chat under the replies of the main chat's transcript. Other transcripts
 * (Side Chat, a chat beside the open one) keep their own buttons, since these act on the open chat.
 */
export function WithReplyActions({ children }: { children: ReactNode }) {
  const host = useChatHost();
  const value = useMemo(() => ({ ...host, ReplyAction: ReplyActions }), [host]);
  return <ChatHostProvider value={value}>{children}</ChatHostProvider>;
}

/** "Fork" and "Ask in side chat" under a reply in the main chat. */
export function ReplyActions({ text, nextUserMessageId }: { text: string; nextUserMessageId?: string }) {
  const actions = useReplyActions(text, nextUserMessageId);
  return (
    <>
      {actions.canFork && (
        <button type="button" onClick={() => void actions.fork()} disabled={actions.forking} className={`${messageActionButtonClass} disabled:opacity-60`}
          aria-label="Fork from this reply"
          title={actions.error ?? 'Start a new chat with this conversation up to here. This chat stays as it is.'}>
          {actions.forking ? <Loader2 className="h-3 w-3 animate-spin" /> : <GitFork className={`h-3 w-3 ${actions.error ? 'text-amber-300' : ''}`} />}Fork
        </button>
      )}
      {actions.canAsk && (
        <button type="button" onClick={actions.askInSideChat} className={messageActionButtonClass} aria-label="Ask in side chat"
          title="Ask about this reply in Side Chat, without adding to this chat">
          <MessageSquareQuote className="h-3 w-3" />Ask in side chat
        </button>
      )}
    </>
  );
}

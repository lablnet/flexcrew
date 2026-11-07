import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ChatTranscript, InlineError, Skeleton } from '@flexcrew/ui';
import { errorMessage } from '../hooks/useAsync.js';
import { fetchSharedChat, type SharedChat } from '../lib/api.js';

/** Public, read-only view of a shared chat. No sign-in, no composer. */
export function SharedChatPage() {
  const { token = '' } = useParams();
  const [chat, setChat] = useState<SharedChat | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetchSharedChat(token).then((c) => { if (live) setChat(c); }).catch((e) => { if (live) setError(errorMessage(e)); });
    return () => { live = false; };
  }, [token]);

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col p-4 text-white">
      <header className="border-b border-white/10 pb-3">
        <h1 className="m-0 text-lg font-semibold">{chat?.title ?? 'Shared chat'}</h1>
        <p className="m-0 text-xs text-subtle-dim">Shared read-only conversation</p>
      </header>
      {error ? <InlineError message={error} /> : !chat ? <Skeleton /> : (
        <ChatTranscript messages={chat.messages} streamText="" processing={false} status="" error={null} timerKey={`shared-${token}`} />
      )}
    </div>
  );
}

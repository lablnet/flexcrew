import { MessageSquare } from 'lucide-react';
import { EmptyState, PageHeader } from '@flexcrew/ui';
import type { AuthState } from '../hooks/useAuth.js';

/** Placeholder home. The chat UI arrives once the server's chats and runs APIs exist. */
export function ChatPage({ auth }: { auth: AuthState }) {
  return (
    <div className="flex h-full flex-col bg-surface-canvas">
      <PageHeader
        title="Chat"
        subtitle={auth.session?.user.email}
        actions={<button type="button" onClick={auth.signOut} className="cursor-pointer rounded-md border-0 bg-transparent px-2 py-1 text-xs text-subtle hover:bg-white/[0.06]">Sign out</button>}
      />
      <EmptyState icon={MessageSquare} title="No chats yet" hint="Conversations will appear here once the server is connected." />
    </div>
  );
}

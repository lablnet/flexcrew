import { Check, Send } from 'lucide-react';
import { messageActionButtonClass } from '@flexcrew/ui';
import { useSendToMainChat } from '../../hooks/useSendToMainChat.js';

/** Hands a Side Chat reply to the main chat, which starts on it (queued while it is busy). */
export function SendToMainChatButton({ text }: { text: string }) {
  const handoff = useSendToMainChat(text);
  if (!handoff.available) return null;
  return (
    <button type="button" onClick={handoff.send} disabled={handoff.sent} className={messageActionButtonClass}
      title="Send this reply to the main chat as a new message. It starts on it, or waits until it is free.">
      {handoff.sent ? <Check className="h-3 w-3" aria-hidden="true" /> : <Send className="h-3 w-3" aria-hidden="true" />}
      {handoff.sent ? 'Sent to main chat' : 'Send to main chat'}
    </button>
  );
}

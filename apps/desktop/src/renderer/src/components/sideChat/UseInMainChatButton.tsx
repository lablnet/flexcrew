import { ArrowUpRight } from 'lucide-react';
import { messageActionButtonClass } from '@flexcrew/ui';
import { dispatchAppCommand } from '../../lib/appCommands.js';
import { textForMainComposer } from '../../lib/sideChat.js';

/** Puts a side-chat reply in the main chat's box. It is never sent: the user reads it and presses send. */
export function UseInMainChatButton({ text }: { text: string }) {
  const prefill = textForMainComposer(text);
  if (!prefill) return null;
  return (
    <button type="button" onClick={() => dispatchAppCommand({ type: 'prefill-composer', text: prefill })}
      className={messageActionButtonClass} aria-label="Use in main chat" title="Put this in the main chat's message box (not sent)">
      <ArrowUpRight className="h-3 w-3" />Use in main chat
    </button>
  );
}

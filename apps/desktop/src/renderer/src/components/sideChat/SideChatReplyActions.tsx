import { SendToMainChatButton } from './SendToMainChatButton.js';
import { UseInMainChatButton } from './UseInMainChatButton.js';

/** The buttons under each Side Chat reply: put it in the main chat's box, or send it there now. */
export function SideChatReplyActions({ text }: { text: string }) {
  return (
    <>
      <UseInMainChatButton text={text} />
      <SendToMainChatButton text={text} />
    </>
  );
}

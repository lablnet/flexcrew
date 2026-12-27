import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';

interface ModelOutput { generations?: Array<Array<{ message?: { content: unknown; additional_kwargs?: { attachments?: MessageAttachment[] } } }>> }

/** Apply the streaming preference at the host boundary, while always publishing completed answers. */
export function createDesktopModelCallbacks(
  streaming: boolean,
  emit: (channel: string, payload: unknown) => void,
  complete: (content: unknown, attachments?: MessageAttachment[]) => void,
) {
  let text = '';
  return {
    /**
     * The text streamed since the last call, and a fresh start for what follows. A local CLI
     * writes notes between its tool calls; the host keeps each one where it was written instead of
     * letting it run into the next.
     */
    takeStreamed(): string {
      const taken = text;
      text = '';
      return taken;
    },
    handleLLMStart() {
      text = '';
      if (streaming) emit('agent:stream-start', {});
    },
    handleLLMNewToken(token: string) {
      if (!streaming) return;
      text += token;
      emit('agent:stream-token', { token, full: text });
    },
    handleLLMEnd(output: ModelOutput) {
      const message = output.generations?.[0]?.[0]?.message;
      const attachments = message?.additional_kwargs?.attachments;
      if (message && attachments?.length) complete(message.content, attachments);
      else if (message) complete(message.content);
      if (streaming) emit('agent:stream-end', { text });
      text = '';
    },
  };
}

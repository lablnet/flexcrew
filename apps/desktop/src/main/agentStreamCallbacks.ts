interface ModelOutput { generations?: Array<Array<{ message?: { content: unknown } }>> }

/** Apply the streaming preference at the host boundary, while always publishing completed answers. */
export function createDesktopModelCallbacks(
  streaming: boolean,
  emit: (channel: string, payload: unknown) => void,
  complete: (content: unknown) => void,
) {
  let text = '';
  return {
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
      if (message) complete(message.content);
      if (streaming) emit('agent:stream-end', { text });
      text = '';
    },
  };
}

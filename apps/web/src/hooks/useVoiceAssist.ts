import { useCallback } from 'react';
import type { CallTranscriptLine } from './useVoiceCall.js';
import { useApi } from './useApi.js';

const POLL_MS = 2500;
const MAX_WAIT_MS = 15 * 60_000;
const MIN_LINES_FOR_SUMMARY = 4;
const RESULT_CHARS = 1500;

/** What a voice call can do besides talk: start tasks in new chats, and leave a summary in the chat it began in. */
export function useVoiceAssist(model: string | null, chatId: string | undefined, onSummaryAdded: () => void) {
  const api = useApi();

  const onStartTask = useCallback(async (task: string) => {
    if (!model) throw new Error('Choose a model first');
    const chat = await api.createChat({ title: task.slice(0, 60), model });
    await api.startRun(chat.id, { message: task, model, mode: 'chat' });
    const finished = (async () => {
      const deadline = Date.now() + MAX_WAIT_MS;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        if (!(await api.activeRun(chat.id))) break;
      }
      const { messages } = await api.getChat(chat.id);
      const last = [...messages].reverse().find((m) => m.role === 'assistant' && m.content.trim());
      return (last?.content ?? 'The task ended without a reply.').slice(0, RESULT_CHARS);
    })();
    return { title: chat.title || task.slice(0, 60), finished };
  }, [api, model]);

  const onCallEnded = useCallback((lines: CallTranscriptLine[]) => {
    if (!chatId || lines.length < MIN_LINES_FOR_SUMMARY) return;
    void api.summarizeCall(chatId, lines.map(({ role, text }) => ({ role, text })), model ?? undefined)
      .then(onSummaryAdded)
      .catch(() => undefined);
  }, [api, chatId, model, onSummaryAdded]);

  return { onStartTask, onCallEnded };
}

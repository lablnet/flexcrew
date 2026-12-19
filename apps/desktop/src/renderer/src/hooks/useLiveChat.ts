import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { DesktopAgentState } from '../../../shared/types/index.js';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import type { PendingApproval } from '../../../shared/types/approval.js';
import { messageQueueRules as queueRules, QUEUE_REJECTION_TEXT, type MessageQueueState, type QueuedMessage } from '@flexcrew/ui';
import { BESIDE_IDLE, besideCanDispatch, besideMessages, isBesideCommand, reduceBeside, type BesideChatState } from '../lib/besideChat.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { chatTimerKey } from '../lib/turnTimerKeys.js';

/**
 * How one chat is reached from a view that shows it (the pane beside the open chat, or a window of
 * its own). Both go through the host with the chat fixed, so a view can only ever act on its chat.
 */
export interface LiveChatApi {
  open(): Promise<DesktopAgentState | null>;
  /** The view stops showing the chat (the host releases it, or keeps a working one going). */
  close(): void;
  send(text: string, attachments?: MessageAttachment[]): Promise<{ started: boolean; state: DesktopAgentState | null }>;
  /** Stage files for this chat (when the view takes attachments); the result is sent with the next message. */
  stage?(files: File[]): Promise<MessageAttachment[]>;
  /** Add a waiting message to the chat's running turn; resolves false when the turn cannot take it. Omit where the view cannot do this. */
  steer?(id: string, text: string, attachments?: MessageAttachment[]): Promise<boolean>;
  /** Take back a message added to the running turn. */
  unsteer?(id: string): void;
  interrupt(): void;
  approve(id: string, choice: 'once' | 'always' | 'deny'): void;
  onEvent(cb: (event: { channel: string; payload: unknown }) => void): () => void;
}

/** A view shows one chat, so its queue has one id; the rules are the shared ones of `@flexcrew/ui`. */
const QUEUE_CHAT = 'shown-chat';
type LiveQueue = MessageQueueState<QueuedMessage<MessageAttachment>>;

type Action = { type: 'event'; channel: string; payload: unknown } | { type: 'reset' } | { type: 'error'; message: string } | { type: 'sending' } | { type: 'answered' };

function reducer(current: BesideChatState, action: Action): BesideChatState {
  if (action.type === 'reset') return BESIDE_IDLE;
  if (action.type === 'error') return { ...current, error: action.message, processing: false };
  if (action.type === 'answered') return { ...current, approval: null };
  if (action.type === 'sending') return { ...current, error: null, processing: true };
  return reduceBeside(current, action.channel, action.payload);
}

/**
 * A chat shown with its own composer: its state and live turn, sending, stopping and answering an
 * approval. `api` is null while no chat is shown; it must be stable for as long as the same chat is
 * shown (the effect restarts when it changes).
 */
export interface LiveChatOptions {
  /** A message sent while the chat works joins its running turn when it can (Settings → General); otherwise it waits. Default on. */
  addToTurnOnSend?: boolean;
}

export function useLiveChat(api: LiveChatApi | null, options: LiveChatOptions = {}) {
  const addToTurnOnSend = options.addToTurnOnSend ?? true;
  const [chat, dispatch] = useReducer(reducer, BESIDE_IDLE);
  const [opening, setOpening] = useState(false);
  const [text, setText] = useState('');
  // Messages written while the chat works; they go out one at a time, only to this chat, and wait after Stop or an error.
  const [queue, setQueue] = useState<LiveQueue>(queueRules.EMPTY_QUEUE);
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  // The chat that is shown now. An answer that arrives after another chat was shown belongs to the old one and is dropped.
  const shown = useRef(api);
  shown.current = api;

  useEffect(() => {
    dispatch({ type: 'reset' });
    // What was waiting belongs to the chat that was shown; it is never sent to another.
    setQueue(queueRules.EMPTY_QUEUE);
    setAttachments([]);
    setAttachError(null);
    if (!api) return;
    let cancelled = false;
    const unsubscribe = api.onEvent(event => {
      // The running turn took messages the user added to it: they are in the conversation now, not waiting.
      if (event.channel === 'agent:steered') {
        const ids = (event.payload as { ids?: unknown } | null)?.ids;
        if (Array.isArray(ids)) setQueue(current => ids.reduce<LiveQueue>((queue, id) => (typeof id === 'string' ? queueRules.remove(queue, id) : queue), current));
        return;
      }
      dispatch({ type: 'event', channel: event.channel, payload: event.payload });
    });
    setOpening(true);
    api.open().then(
      state => { if (!cancelled && state) dispatch({ type: 'event', channel: 'agent:state', payload: state }); },
      error => { if (!cancelled) dispatch({ type: 'error', message: ipcErrorMessage(error, 'That chat could not be opened here.') }); },
    ).finally(() => { if (!cancelled) setOpening(false); });
    return () => {
      cancelled = true;
      unsubscribe();
      api.close();
    };
  }, [api]);

  const deliver = useCallback(async (message: string, files: readonly MessageAttachment[] = []): Promise<boolean> => {
    if (!api) return false;
    dispatch({ type: 'sending' });
    try {
      const result = await api.send(message, files.length ? [...files] : undefined);
      if (shown.current !== api) return true;
      if (result.state) dispatch({ type: 'event', channel: 'agent:state', payload: result.state });
      if (!result.started) {
        dispatch({ type: 'error', message: 'The message was not sent. Try again in a moment.' });
        return false;
      }
      return true;
    } catch (error) {
      if (shown.current !== api) return true;
      dispatch({ type: 'error', message: ipcErrorMessage(error, 'The message could not be sent.') });
      return false;
    }
  }, [api]);

  /** Whether a waiting message can join the running turn now (text or files, never a command). */
  const canSteer = useCallback(
    (message: QueuedMessage<MessageAttachment>) => !!api?.steer && chat.processing && queueRules.canSteer(message, isBesideCommand(message.text)),
    [api, chat.processing],
  );

  /** Hand one waiting message to the running turn; refused (the turn just ended), it keeps waiting and goes out the normal way. */
  const steerMessage = useCallback((message: QueuedMessage<MessageAttachment>) => {
    if (!api?.steer) return;
    setQueue(current => queueRules.setSteering(current, message.id, true));
    void api.steer(message.id, message.text, message.attachments.length ? [...message.attachments] : undefined).then(accepted => accepted, () => false).then(accepted => {
      if (!accepted && shown.current === api) setQueue(current => queueRules.setSteering(current, message.id, false));
    });
  }, [api]);

  const send = useCallback(async () => {
    if (!api || !chat.state || chat.approval || chat.qa || (!text.trim() && attachments.length === 0)) return;
    const message = text;
    const files = attachments;
    // Busy: wait in line (commands cannot wait). Idle: go now, ahead of anything held.
    if (chat.processing) {
      const submission = { chatId: QUEUE_CHAT, text: message, attachmentCount: files.length, mustWait: true, isCommand: isBesideCommand(message) };
      const rejection = queueRules.rejectionFor(queue, submission);
      if (rejection) { dispatch({ type: 'error', message: QUEUE_REJECTION_TEXT[rejection] }); return; }
      // The id becomes the message's id in the conversation when it is added to the running turn, so it must be unique for good.
      const queued: QueuedMessage<MessageAttachment> = { id: crypto.randomUUID(), chatId: QUEUE_CHAT, text: message, attachments: files };
      setQueue(queueRules.enqueue(queue, queued));
      setText('');
      setAttachments([]);
      // Like the main chat: the message joins the running turn, and waits only when it cannot.
      if (addToTurnOnSend && canSteer(queued)) steerMessage(queued);
      return;
    }
    setText('');
    setAttachments([]);
    setQueue(current => queueRules.resume(current, QUEUE_CHAT));
    // Put the text back only if it is still the same chat's box.
    if (!(await deliver(message, files)) && shown.current === api) { setText(message); setAttachments([...files]); }
  }, [api, chat, text, attachments, queue, deliver, addToTurnOnSend, canSteer, steerMessage]);

  /** Stage chosen files for this chat; they go out with the next message. */
  const attach = useCallback(async (files: File[]) => {
    if (!api?.stage || files.length === 0) return;
    setAttachError(null);
    try {
      const staged = await api.stage(files);
      // Files staged for the chat that was shown before must not be attached to this one.
      if (shown.current !== api) return;
      setAttachments(current => [...current, ...staged].slice(0, 10));
    } catch (error) {
      if (shown.current === api) setAttachError(ipcErrorMessage(error, 'The files could not be attached.'));
    }
  }, [api]);

  // The next waiting message goes out when the chat is idle again (never while the queue is held after Stop or an error).
  useEffect(() => {
    if (!besideCanDispatch(chat)) return;
    const next = queueRules.nextFor(queue, QUEUE_CHAT);
    if (!next) return;
    setQueue(current => queueRules.remove(current, next.id));
    void deliver(next.text, next.attachments).then(ok => {
      // A failure puts it back at the front and holds the rest, as the main queue does.
      if (!ok && shown.current === api) setQueue(current => queueRules.pause(queueRules.restore(current, next), QUEUE_CHAT));
    });
  }, [queue, chat, deliver, api]);

  // The turn is over: what it did not take waits like any other message and goes out the normal way.
  useEffect(() => {
    if (!chat.processing) setQueue(current => queueRules.clearSteering(current, QUEUE_CHAT));
  }, [chat.processing]);

  /** "Add to this turn": hand a waiting message to the running turn without stopping it. */
  const steerQueued = useCallback((id: string) => {
    const message = queueRules.queuedFor(queue, QUEUE_CHAT).find(item => item.id === id);
    if (!message || !canSteer(message)) return;
    steerMessage(message);
  }, [queue, canSteer, steerMessage]);

  /** Remove a waiting message; one already handed to the turn is taken back first. */
  const removeQueued = useCallback((id: string) => {
    if (queueRules.queuedFor(queue, QUEUE_CHAT).find(item => item.id === id)?.steering) api?.unsteer?.(id);
    setQueue(current => queueRules.remove(current, id));
  }, [api, queue]);

  // Stop ends the turn and holds what is waiting until the user sends again or resumes.
  const stop = useCallback(() => { setQueue(current => queueRules.pause(current, QUEUE_CHAT)); api?.interrupt(); }, [api]);
  const answer = useCallback((approval: PendingApproval, choice: 'once' | 'always' | 'deny') => {
    api?.approve(approval.id, choice);
    dispatch({ type: 'answered' });
  }, [api]);

  return {
    chat, messages: besideMessages(chat), opening, text, setText,
    // Same key as the main chat view, so a chat moved beside the open one keeps its running clock.
    timerKey: chatTimerKey(chat.state?.sessionName),
    // While the chat works a message may still be written: it waits in line.
    canSend: !!chat.state && !chat.approval && !chat.qa && (text.trim().length > 0 || attachments.length > 0) && (!chat.processing || !isBesideCommand(text)),
    send, stop, answer,
    queue: queueRules.queuedFor(queue, QUEUE_CHAT), held: queueRules.isPaused(queue, QUEUE_CHAT),
    attachments, attachError, attach, canAttach: !!api?.stage,
    removeAttachment: (id: string) => setAttachments(current => current.filter(item => item.id !== id)),
    removeQueued, canSteer, steerQueued,
    resume: () => setQueue(current => queueRules.resume(current, QUEUE_CHAT)),
  };
}

export type LiveChatController = ReturnType<typeof useLiveChat>;

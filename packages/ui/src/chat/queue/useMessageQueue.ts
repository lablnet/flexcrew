import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EMPTY_QUEUE,
  QUEUE_REJECTION_TEXT,
  canSteer as canSteerMessage,
  clearChat,
  clearSteering,
  enqueue,
  isPaused,
  moveUp as moveUpInQueue,
  nextFor,
  pause,
  promote,
  queuedFor,
  rejectionFor,
  rekeyChat,
  remove as removeFromQueue,
  restore,
  resume as resumeQueue,
  setSteering,
  type MessageQueueState,
  type QueuedMessage,
  type SendOutcome,
} from './messageQueue.js';

/** Wait before offering a message again after the agent reported it was still busy. */
const BUSY_RETRY_MS = 600;

const NOT_STARTED_NOTICE = 'FlexCrew couldn’t start this message. It is kept here; resume when you’re ready.';

/**
 * A view that needs its own rules for the chat it shows (for example restoring a browser
 * first, or sending through a different channel). Applies only to `chatId`.
 */
export interface MessageQueueHost<A = unknown, C = unknown> {
  chatId: string;
  /** View-level work (a running job, an unsaved draft) that messages must wait for. */
  busy?: boolean;
  /** Awaited right before each message is handed to the agent. */
  prepare?(): Promise<void>;
  /** Replaces the default send for this chat. */
  send?(message: QueuedMessage<A, C>): Promise<SendOutcome>;
}

export interface MessageQueueApi<A = unknown, C = unknown> {
  /** Messages waiting in the open chat, in the order they will be sent. */
  items: QueuedMessage<A, C>[];
  /** The open chat's queue is held until the user resumes it. */
  paused: boolean;
  /** A new message would wait rather than go out immediately. */
  waiting: boolean;
  /** Why the last action did not go through, in plain language. */
  notice: string | null;
  /**
   * Send a message the way Enter does. While a turn runs it waits behind it, or, with
   * `submitAddsToTurn`, joins the running turn when it can. False when it was not accepted.
   */
  submit(text: string, attachments?: readonly A[]): boolean;
  /** Send a message, or queue it behind the current turn, whatever `submitAddsToTurn` says. False when it was not accepted. */
  queueMessage(text: string, attachments?: readonly A[]): boolean;
  /** Enter adds a message to the running turn (the host supports it and the user wants it). */
  submitAddsToTurn: boolean;
  /** Stop the current turn and send this message next, ahead of the queue. */
  sendNow(text: string, attachments?: readonly A[]): boolean;
  /** Stop the current turn and send an already queued message next. */
  sendQueuedNow(id: string): void;
  /** The host can add messages to a running turn at all (it supplied `steer`). */
  steerAvailable: boolean;
  /**
   * Send a draft to the turn that is running: it is queued and handed to the turn in one step.
   * When that is not possible (no turn is running, it has files, it is a command) it is sent or
   * queued like any other message. False when it was not accepted.
   */
  addToTurn(text: string, attachments?: readonly A[]): boolean;
  /** Whether this waiting message can be added to the running turn right now (the host supports it and a turn is running). */
  canSteer(message: QueuedMessage<A, C>): boolean;
  /** Add a waiting message to the running turn without stopping it. */
  steerQueued(id: string): void;
  /** The host reports that the running turn took this message: it is no longer waiting. */
  steered(id: string): void;
  remove(id: string): void;
  moveUp(id: string): void;
  resume(): void;
  clear(): void;
  /** Stop the current turn. Waiting messages are held so Stop really stops. */
  stop(): void;
  dismissNotice(): void;
  /** Give a chat's waiting messages a new id (a new chat receiving its real id). */
  rekey(from: string, to: string): void;
  /** Register a view's rules for its chat. Returns the function that removes them again. */
  registerHost(host: MessageQueueHost<A, C>): () => void;
}

export interface MessageQueueOptions<A = unknown, C = unknown> {
  /** The open chat; nothing is accepted or sent without one. */
  chatId: string | undefined;
  /** Stored with each message as its `context`. */
  context?: C;
  /** The agent is running a turn. */
  processing: boolean;
  /** Something else must finish before the next message (an approval, an upload, a side chat). */
  blocked: boolean;
  /** The current turn's error; a failed turn holds the queue so follow-ups are not sent blindly. */
  error: string | null;
  /** Hand one message to the agent. Reject (throw) for a failure worth showing to the user. */
  send(message: QueuedMessage<A, C>): Promise<SendOutcome>;
  /** Stop the running turn. */
  interrupt(): unknown;
  /**
   * Hand a message to the running turn without stopping it. Resolves false when the turn cannot
   * take it (it just ended, or the host does not allow it now). Omit where the host cannot do this.
   */
  steer?(message: QueuedMessage<A, C>): Promise<boolean>;
  /** Take back a message handed to the running turn (the user removed it). */
  unsteer?(message: QueuedMessage<A, C>): void;
  /**
   * `submit` (Enter) adds a message to the running turn instead of queueing it behind the turn.
   * Has no effect without `steer`. A message that cannot join (files the host refuses, a command,
   * no turn running) is still sent or queued as usual.
   */
  submitAddsToTurn?: boolean;
  /** Whether the host treats this text as a command; commands are never made to wait. */
  isCommand?(text: string): boolean;
  /** Readable text for a thrown send failure. */
  describeFailure?(failure: unknown): string;
}

function defaultFailureText(failure: unknown): string {
  return (failure instanceof Error ? failure.message : String(failure)) || 'The message could not be sent.';
}

/**
 * One message queue for a whole app. Every composer submits here: a message goes out
 * immediately when the agent is free and otherwise waits its turn, one chat's messages never
 * reach another chat, and nothing is dropped when the agent refuses a turn. The rules are in
 * `messageQueue.ts`; this hook only decides when to dispatch.
 */
export function useMessageQueue<A = unknown, C = unknown>(options: MessageQueueOptions<A, C>): MessageQueueApi<A, C> {
  type Message = QueuedMessage<A, C>;
  const [queue, setQueue] = useState<MessageQueueState<Message>>(EMPTY_QUEUE);
  const [notice, setNotice] = useState<string | null>(null);
  const [host, setHost] = useState<MessageQueueHost<A, C> | null>(null);
  // Bumped to re-run the dispatcher when nothing it reads from React state has changed.
  const [tick, setTick] = useState(0);
  const dispatching = useRef(false);
  const holdUntil = useRef(0);
  const latest = useRef(options);
  latest.current = options;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  // Ids replaced by `rekey`: a message taken out for sending under the old id returns under the new one.
  const rekeyed = useRef(new Map<string, string>());
  const inCurrentChat = (message: Message): Message => ({ ...message, chatId: rekeyed.current.get(message.chatId) ?? message.chatId });

  const { chatId, processing, blocked, error } = options;
  const activeHost = host && host.chatId === chatId ? host : null;
  const cannotSend = processing || blocked || !!activeHost?.busy;
  const items = useMemo(() => (chatId ? queuedFor(queue, chatId) : []), [queue, chatId]);
  const paused = !!chatId && isPaused(queue, chatId);

  // Dispatcher: hand the next message of the open chat to the agent whenever it is free.
  useEffect(() => {
    if (!chatId || cannotSend || dispatching.current) return undefined;
    const wait = holdUntil.current - Date.now();
    if (wait > 0) {
      const timer = setTimeout(() => setTick(value => value + 1), wait);
      return () => clearTimeout(timer);
    }
    const message = nextFor(queue, chatId);
    if (!message) return undefined;

    dispatching.current = true;
    setQueue(current => removeFromQueue(current, message.id));
    // A message that could not go out returns to the front. When the user has to act first it
    // is also held, as an ordinary message, so it is not retried on its own.
    const hold = (current: MessageQueueState<Message>) => {
      const held = { ...inCurrentChat(message), urgent: false };
      return pause(restore(current, held), held.chatId);
    };
    void (async () => {
      try {
        await activeHost?.prepare?.();
        const outcome = await (activeHost?.send ?? latest.current.send)(message);
        if (outcome === 'busy') {
          holdUntil.current = Date.now() + BUSY_RETRY_MS;
          setQueue(current => restore(current, inCurrentChat(message)));
        } else if (outcome === 'not-started') {
          setQueue(hold);
          setNotice(NOT_STARTED_NOTICE);
        }
      } catch (failure) {
        setQueue(hold);
        setNotice((latest.current.describeFailure ?? defaultFailureText)(failure));
      } finally {
        dispatching.current = false;
        setTick(value => value + 1);
      }
    })();
    return undefined;
  }, [queue, chatId, cannotSend, activeHost, tick]);

  // A turn that failed holds the rest: the follow-ups were written assuming it would work.
  // Only a newly reported error on the same chat counts, so switching to a chat with an old error does not hold it.
  const seenErrorByChat = useRef<{ chatId: string | null | undefined; error: string | null }>({ chatId: null, error: null });
  useEffect(() => {
    const sameChat = seenErrorByChat.current.chatId === chatId;
    const isNew = sameChat && !!error && error !== seenErrorByChat.current.error;
    seenErrorByChat.current = { chatId, error };
    if (!isNew || !chatId) return;
    setQueue(current => (queuedFor(current, chatId).length > 0 ? pause(current, chatId) : current));
  }, [error, chatId]);

  // The turn is over: what it did not take waits like any other message (and is sent by the dispatcher).
  useEffect(() => {
    if (!processing && chatId) setQueue(current => clearSteering(current, chatId));
  }, [processing, chatId]);

  const accept = useCallback(
    (text: string, attachments: readonly A[], urgent: boolean): string | null => {
      const { chatId: chat, context, isCommand } = latest.current;
      if (!chat) return null;
      const current = queueRef.current;
      const mustWait = !urgent && (cannotSend || queuedFor(current, chat).length > 0);
      const rejection = rejectionFor(current, {
        chatId: chat, text, attachmentCount: attachments.length, mustWait, isCommand: isCommand?.(text) ?? false,
      });
      if (rejection) {
        if (rejection !== 'empty') setNotice(QUEUE_REJECTION_TEXT[rejection]);
        return null;
      }
      // With the queue held and the agent free, a new message is a fresh instruction: it goes
      // out now and the held messages stay held.
      const skipsHeldQueue = urgent || (isPaused(current, chat) && !cannotSend);
      const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const message: Message = {
        id, chatId: chat, text: text.trim(), attachments, context, urgent: skipsHeldQueue || undefined,
      };
      const next = enqueue(current, message);
      queueRef.current = next;
      setQueue(next);
      setNotice(null);
      return message.id;
    },
    [cannotSend],
  );

  const interruptIfRunning = useCallback(() => {
    if (latest.current.processing) void latest.current.interrupt();
  }, []);

  const queueMessage = useCallback((text: string, attachments: readonly A[] = []) => accept(text, attachments, false) !== null, [accept]);

  const sendNow = useCallback(
    (text: string, attachments: readonly A[] = []) => {
      if (accept(text, attachments, true) === null) return false;
      interruptIfRunning();
      return true;
    },
    [accept, interruptIfRunning],
  );

  const sendQueuedNow = useCallback((id: string) => {
    setQueue(current => promote(current, id));
    setNotice(null);
    interruptIfRunning();
  }, [interruptIfRunning]);

  const canSteer = useCallback(
    (message: Message) => !!latest.current.steer && processing && canSteerMessage(message, latest.current.isCommand?.(message.text) ?? false),
    [processing],
  );

  const steerQueued = useCallback((id: string) => {
    const message = queueRef.current.items.find(item => item.id === id);
    const { steer } = latest.current;
    if (!message || !steer || !canSteer(message)) return;
    setQueue(current => setSteering(current, id, true));
    setNotice(null);
    // Refused (the turn just ended): the message simply keeps waiting and goes out the normal way.
    void steer(message).then(accepted => accepted, () => false).then(accepted => {
      if (!accepted) setQueue(current => setSteering(current, id, false));
    });
  }, [canSteer]);

  const steered = useCallback((id: string) => setQueue(current => removeFromQueue(current, id)), []);

  const addToTurn = useCallback((text: string, attachments: readonly A[] = []) => {
    const id = accept(text, attachments, false);
    if (id === null) return false;
    // `steerQueued` does nothing for a message that cannot join the turn; it then simply waits its turn.
    steerQueued(id);
    return true;
  }, [accept, steerQueued]);

  const submitAddsToTurn = !!options.submitAddsToTurn && !!options.steer;
  const submit = useCallback(
    (text: string, attachments: readonly A[] = []) => (submitAddsToTurn ? addToTurn(text, attachments) : queueMessage(text, attachments)),
    [submitAddsToTurn, addToTurn, queueMessage],
  );

  const remove = useCallback((id: string) => {
    const message = queueRef.current.items.find(item => item.id === id);
    // A message already handed to the turn is taken back first, so it cannot still be delivered.
    if (message?.steering) latest.current.unsteer?.(message);
    setQueue(current => removeFromQueue(current, id));
  }, []);
  const moveUp = useCallback((id: string) => setQueue(current => moveUpInQueue(current, id)), []);

  const resume = useCallback(() => {
    const chat = latest.current.chatId;
    if (!chat) return;
    setQueue(current => resumeQueue(current, chat));
    setNotice(null);
  }, []);

  const clear = useCallback(() => {
    const chat = latest.current.chatId;
    if (!chat) return;
    // Messages already handed to the running turn are taken back first, so none of them is still delivered.
    for (const message of queuedFor(queueRef.current, chat)) if (message.steering) latest.current.unsteer?.(message);
    setQueue(current => clearChat(current, chat));
    setNotice(null);
  }, []);

  const stop = useCallback(() => {
    const chat = latest.current.chatId;
    if (chat) setQueue(current => (queuedFor(current, chat).length > 0 ? pause(current, chat) : current));
    void latest.current.interrupt();
  }, []);

  const dismissNotice = useCallback(() => setNotice(null), []);

  const rekey = useCallback((from: string, to: string) => {
    rekeyed.current.set(from, to);
    setQueue(current => rekeyChat(current, from, to));
  }, []);

  const registerHost = useCallback((next: MessageQueueHost<A, C>) => {
    setHost(next);
    // Only remove our own registration: another view may have registered since.
    return () => setHost(current => (current === next ? null : current));
  }, []);

  return useMemo(
    () => ({
      items, paused, waiting: cannotSend || items.length > 0, notice,
      steerAvailable: !!options.steer,
      submitAddsToTurn,
      submit, queueMessage, sendNow, sendQueuedNow, addToTurn, canSteer, steerQueued, steered, remove, moveUp, resume, clear, stop, dismissNotice, rekey, registerHost,
    }),
    [items, paused, cannotSend, notice, options.steer, submitAddsToTurn, submit, queueMessage, sendNow, sendQueuedNow, addToTurn, canSteer, steerQueued, steered, remove, moveUp, resume, clear, stop, dismissNotice, rekey, registerHost],
  );
}

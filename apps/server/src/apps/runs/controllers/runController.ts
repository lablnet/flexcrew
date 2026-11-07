import type { RequestHandler, Response } from 'express';
import { ApiError } from '../../../core/errors/ApiError.js';
import { toWire } from '../../chats/model/chatModel.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated } from '../../../core/middleware/validateZod.js';
import type { ChatService } from '../../chats/service/chatService.js';
import type { RunManager, RunEvent } from '../service/runManager.js';
import type { RunService } from '../service/runService.js';
import type { ChatParams, EventsQuery, RunParams, SelectVersionBody, StartRunBody } from '../validations/index.js';

const HEARTBEAT_MS = 15_000;
/** How often a stream follows a run owned by another instance (events are read back from Postgres). */
const FOLLOW_POLL_MS = 250;

const isTerminal = (event: RunEvent): boolean => event.type === 'done' || event.type === 'error';

function openStream(res: Response): void {
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    // Stops reverse proxies (nginx, ALB) from buffering the stream.
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
}

const write = (res: Response, event: RunEvent): void => {
  res.write(`id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`);
};

export function createRunController(
  service: RunService, manager: RunManager, chats: ChatService,
): Record<'start' | 'active' | 'events' | 'cancel' | 'selectVersion' | 'compact' | 'answer' | 'wakeUp' | 'cancelWakeUp' | 'callSummary' | 'steer', RequestHandler> {
  return {
    start: async (req, res) => {
      const { params, body } = getValidated<ChatParams, unknown, StartRunBody>(req);
      const { runId, userMessage } = await service.start(currentUser(req), params.chatId, body);
      res.status(202).json({ runId, userMessage });
    },

    answer: async (req, res) => {
      const { params, body } = getValidated<{ runId: string; interactionId: string }, unknown, { answer: string }>(req);
      await service.answerInteraction(currentUser(req), params.runId, params.interactionId, body.answer);
      res.status(204).end();
    },

    steer: async (req, res) => {
      const { params, body } = getValidated<{ runId: string }, unknown, { text: string }>(req);
      await service.steer(currentUser(req), params.runId, body.text);
      res.status(202).end();
    },

    callSummary: async (req, res) => {
      const { params, body } = getValidated<ChatParams, unknown, { transcript: Array<{ role: 'user' | 'assistant'; text: string }>; model?: string }>(req);
      const message = await service.summarizeCall(currentUser(req), params.chatId, body.transcript, body.model);
      res.status(201).json({ message: toWire(message) });
    },

    wakeUp: async (req, res) => {
      const { params } = getValidated<ChatParams>(req);
      res.json({ wakeUp: await service.pendingWakeUp(currentUser(req), params.chatId) });
    },

    cancelWakeUp: async (req, res) => {
      const { params } = getValidated<ChatParams>(req);
      await service.cancelWakeUp(currentUser(req), params.chatId);
      res.status(204).end();
    },

    compact: async (req, res) => {
      const { params, body } = getValidated<ChatParams, unknown, { model?: string }>(req);
      const message = await service.compact(currentUser(req), params.chatId, body.model);
      res.status(201).json({ message: toWire(message) });
    },

    active: async (req, res) => {
      const { params } = getValidated<ChatParams>(req);
      res.json({ runId: await service.activeRunId(currentUser(req), params.chatId) });
    },

    /**
     * Server-sent events. Reconnecting clients send `Last-Event-ID` (or `?after=`) and receive only what they missed.
     * A run on this instance streams from memory; a run owned by another instance is followed through Postgres.
     */
    events: async (req, res) => {
      const { params, query } = getValidated<RunParams, EventsQuery>(req);
      const user = currentUser(req);
      const header = Number(req.get('last-event-id'));
      const after = query.after ?? (Number.isFinite(header) ? header : 0);

      const local = manager.find(params.runId, user.id);
      if (!local && !(await service.findRun(user, params.runId))) throw ApiError.notFound('Run not found');

      openStream(res);
      const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
      let closed = false;
      let unsubscribe = (): void => {};
      const cleanup = (): void => { closed = true; clearInterval(heartbeat); unsubscribe(); };
      // A closed tab only detaches; the run itself keeps going.
      req.on('close', cleanup);

      if (local) {
        // Declared before subscribing: replaying an already-finished run ends the stream synchronously.
        unsubscribe = local.subscribe(after, (event) => {
          write(res, event);
          if (isTerminal(event)) { cleanup(); res.end(); }
        });
        return;
      }

      let cursor = after;
      let drained = false;
      try {
        while (!closed) {
          const events = await service.readStoredEvents(params.runId, cursor);
          for (const event of events) {
            write(res, event);
            cursor = event.id;
            if (isTerminal(event)) { res.end(); return; }
          }
          if (events.length) { drained = false; continue; }

          const row = await service.findRun(user, params.runId);
          if (row?.status === 'running') { drained = false; await new Promise((resolve) => setTimeout(resolve, FOLLOW_POLL_MS)); continue; }
          // The run is over. Events written just before it finished may have arrived after our last read: look once more.
          if (!drained) { drained = true; continue; }
          // Still nothing (or the closing event was purged): end the stream truthfully from the stored status.
          const final: RunEvent = row?.status === 'failed'
            ? { id: cursor + 1, type: 'error', data: { message: row.error ?? 'The run failed' } }
            : { id: cursor + 1, type: 'done', data: { status: row?.status ?? 'completed' } };
          write(res, final);
          res.end();
          return;
        }
      } finally {
        // Always release the heartbeat timer, including when a database error ends the loop.
        cleanup();
      }
    },

    /** Switching versions rewrites which messages are shown, so it is refused while a reply is being written. */
    selectVersion: async (req, res) => {
      const { params, body } = getValidated<ChatParams, unknown, SelectVersionBody>(req);
      const user = currentUser(req);
      if (await service.activeRunId(user, params.chatId)) throw ApiError.conflict('Wait for the current reply to finish');
      const messages = await chats.selectVersion(user.id, params.chatId, body.forkId, body.index);
      res.json({ messages: messages.map(({ modelText: _internal, ...wire }) => wire) });
    },

    cancel: async (req, res) => {
      const { params } = getValidated<RunParams>(req);
      await service.cancel(currentUser(req), params.runId);
      res.status(202).json({ status: 'cancelling' });
    },
  };
}

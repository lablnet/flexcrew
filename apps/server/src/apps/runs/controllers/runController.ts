import type { RequestHandler } from 'express';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated } from '../../../core/middleware/validateZod.js';
import type { RunManager } from '../service/runManager.js';
import type { RunService } from '../service/runService.js';
import type { ChatParams, EventsQuery, RunParams, StartRunBody } from '../validations/index.js';

const HEARTBEAT_MS = 15_000;

export function createRunController(service: RunService, manager: RunManager): Record<'start' | 'active' | 'events' | 'cancel', RequestHandler> {
  return {
    start: async (req, res) => {
      const { params, body } = getValidated<ChatParams, unknown, StartRunBody>(req);
      const { runId, userMessage } = await service.start(currentUser(req), params.chatId, body);
      res.status(202).json({ runId, userMessage });
    },

    active: (req, res) => {
      const { params } = getValidated<ChatParams>(req);
      res.json({ runId: manager.activeForChat(params.chatId, currentUser(req).id)?.id ?? null });
    },

    /** Server-sent events. Reconnecting clients send `Last-Event-ID` (or `?after=`) and receive only what they missed. */
    events: (req, res) => {
      const { params, query } = getValidated<RunParams, EventsQuery>(req);
      const run = manager.get(params.runId, currentUser(req).id);
      const header = Number(req.get('last-event-id'));
      const after = query.after ?? (Number.isFinite(header) ? header : 0);

      res.status(200).set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        // Stops reverse proxies (nginx, ALB) from buffering the stream.
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();

      const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
      // Declared before subscribing: replaying an already-finished run ends the stream synchronously.
      let unsubscribe = (): void => {};
      const cleanup = (): void => { clearInterval(heartbeat); unsubscribe(); };
      unsubscribe = run.subscribe(after, (event) => {
        res.write(`id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`);
        if (event.type === 'done' || event.type === 'error') { cleanup(); res.end(); }
      });
      // A closed tab only detaches the listener; the run itself keeps going.
      req.on('close', cleanup);
    },

    cancel: (req, res) => {
      const { params } = getValidated<RunParams>(req);
      manager.cancel(params.runId, currentUser(req).id);
      res.status(202).json({ status: 'cancelling' });
    },
  };
}

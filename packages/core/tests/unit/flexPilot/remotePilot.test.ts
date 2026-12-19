import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import * as net from 'node:net';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseRemoteRequest, remoteStatusOf, REMOTE_LIMITS, type RemoteStatus } from '../../../src/services/flexPilot/remote/remoteProtocol.js';
import { endpointFile, readEndpoint, socketPath } from '../../../src/services/flexPilot/remote/remoteEndpoint.js';
import { RemotePilotServer, type RemotePilotPort } from '../../../src/services/flexPilot/remote/remoteServer.js';
import { callRemotePilot, RemotePilotUnavailableError, UNAVAILABLE_MESSAGE } from '../../../src/services/flexPilot/remote/remoteClient.js';
import { externalPilotRequest } from '../../../src/services/flexPilot/session/externalRequest.js';

describe('requests from outside the bar', () => {
  it('never ask for Take over, default to Background and check every field', () => {
    expect(externalPilotRequest({ task: ' open Notes ' })).toEqual({ ok: true, task: 'open Notes', mode: 'background', app: null });
    expect(externalPilotRequest({ task: 'x', mode: 'drive', app: 'Notes' })).toEqual({ ok: false, error: 'mode must be one of background, guide, dry-run' });
    expect(externalPilotRequest({ task: '' })).toEqual({ ok: false, error: 'empty task' });
    expect(externalPilotRequest({ task: 'x'.repeat(4001) }).ok).toBe(false);
    expect(externalPilotRequest({ task: 'x', app: 'a'.repeat(201) }).ok).toBe(false);
  });
});

describe('the remote protocol', () => {
  it('reads only the known fields of each operation', () => {
    expect(parseRemoteRequest({ op: 'run', task: 'open Notes', mode: 'guide', app: 'Notes', driveConsent: true, routine: {} })).toEqual({ ok: true, request: { op: 'run', task: 'open Notes', mode: 'guide', app: 'Notes' } });
    expect(parseRemoteRequest({ op: 'status' })).toEqual({ ok: true, request: { op: 'status', id: null } });
    expect(parseRemoteRequest({ op: 'status', id: 'id-1' })).toEqual({ ok: true, request: { op: 'status', id: 'id-1' } });
    expect(parseRemoteRequest({ op: 'wait', id: 'id-1', timeoutMs: 99_999_999 })).toEqual({ ok: true, request: { op: 'wait', id: 'id-1', timeoutMs: REMOTE_LIMITS.waitMs } });
    expect(parseRemoteRequest({ op: 'stop', anything: 1 })).toEqual({ ok: true, request: { op: 'stop' } });
  });

  it('refuses unknown operations, bad ids and Take over', () => {
    expect(parseRemoteRequest(null)).toEqual({ ok: false, error: 'invalid request' });
    expect(parseRemoteRequest({ op: 'answer', id: 'q', approved: true })).toEqual({ ok: false, error: 'unknown operation' });
    expect(parseRemoteRequest({ op: 'status', id: '../x' })).toEqual({ ok: false, error: 'invalid task id' });
    expect(parseRemoteRequest({ op: 'wait' })).toEqual({ ok: false, error: 'invalid task id' });
    expect(parseRemoteRequest({ op: 'run', task: 'x', mode: 'drive' }).ok).toBe(false);
  });

  it('describes the running task, a finished one, or none', () => {
    const view = { id: 'id-1', task: 'open Notes', mode: 'background', app: 'Notes', phase: 'confirming' as const, steps: 2 };
    expect(remoteStatusOf(null, view, null)).toMatchObject({ state: 'running', id: 'id-1', waitingForYou: true });
    expect(remoteStatusOf('id-2', view, null)).toEqual({ state: 'unknown', id: 'id-2' });
    expect(remoteStatusOf(null, { ...view, phase: 'done' }, null)).toEqual({ state: 'idle' });
    const record = { id: 'id-2', task: 'open Mail', status: 'done', summary: 'opened', actions: 1 };
    expect(remoteStatusOf('id-2', view, record)).toEqual({ state: 'finished', id: 'id-2', task: 'open Mail', status: 'done', summary: 'opened', steps: 1 });
  });
});

describe('the local connection', () => {
  let home = '';
  let server: RemotePilotServer | null = null;
  afterEach(async () => {
    await server?.stop();
    server = null;
    if (home) rmSync(home, { recursive: true, force: true });
  });

  function fakePort() {
    const calls: unknown[][] = [];
    const port: RemotePilotPort = {
      async run(task, mode, app) {
        calls.push(['run', task, mode, app]);
        return { started: true, id: 'id-1' };
      },
      status: (id) => (calls.push(['status', id]), { state: 'idle' } as RemoteStatus),
      async wait(id, timeoutMs) {
        calls.push(['wait', id, timeoutMs]);
        return { state: 'finished', id, task: 't', status: 'done', summary: 'ok', steps: 1 };
      },
      async stop() {
        calls.push(['stop']);
      },
    };
    return { port, calls };
  }

  async function listen() {
    // A short path: a Unix socket path must stay under about 100 characters.
    home = mkdtempSync(path.join(tmpdir(), 'fp-'));
    const fake = fakePort();
    server = new RemotePilotServer(fake.port, home);
    await server.start();
    return fake;
  }

  it('says the app is not there when nothing listens', async () => {
    home = mkdtempSync(path.join(tmpdir(), 'fp-'));
    await expect(callRemotePilot({ op: 'stop' }, { home })).rejects.toBeInstanceOf(RemotePilotUnavailableError);
  });

  it('carries checked requests to the port and the answers back', async () => {
    const fake = await listen();
    expect(await callRemotePilot({ op: 'run', task: 'open Notes', mode: 'background', app: null }, { home })).toEqual({ started: true, id: 'id-1' });
    expect(await callRemotePilot({ op: 'wait', id: 'id-1', timeoutMs: 1000 }, { home })).toMatchObject({ state: 'finished', summary: 'ok' });
    expect(await callRemotePilot({ op: 'status', id: null }, { home })).toEqual({ state: 'idle' });
    expect(await callRemotePilot({ op: 'stop' }, { home })).toEqual({ stopped: true });
    expect(fake.calls).toEqual([['run', 'open Notes', 'background', null], ['wait', 'id-1', 1000], ['status', null], ['stop']]);
  });

  it('keeps the socket and its token private to this user', async () => {
    await listen();
    expect(statSync(path.dirname(socketPath(home))).mode & 0o777).toBe(0o700);
    expect(statSync(socketPath(home)).mode & 0o077).toBe(0);
    expect(statSync(endpointFile(home)).mode & 0o777).toBe(0o600);
    expect(readEndpoint(home)?.token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses a request without the token, or with another', async () => {
    const fake = await listen();
    const raw = (line: string) =>
      new Promise<string>((resolve, reject) => {
        const socket = net.createConnection(socketPath(home));
        let out = '';
        socket.setEncoding('utf8');
        socket.on('connect', () => socket.write(line));
        socket.on('data', (d: string) => (out += d));
        socket.on('end', () => resolve(out.trim()));
        socket.on('error', reject);
      });
    expect(JSON.parse(await raw('{"op":"stop"}\n'))).toEqual({ ok: false, error: 'unauthorized' });
    expect(JSON.parse(await raw(`{"op":"stop","token":"${'0'.repeat(64)}"}\n`))).toEqual({ ok: false, error: 'unauthorized' });
    expect(JSON.parse(await raw('not json\n'))).toEqual({ ok: false, error: 'invalid request' });
    expect(fake.calls).toEqual([]);
    // A client holding a stale token is told the app is not available, not the reason.
    writeFileSync(endpointFile(home), JSON.stringify({ path: socketPath(home), token: 'a'.repeat(64) }));
    await expect(callRemotePilot({ op: 'stop' }, { home })).rejects.toThrow(UNAVAILABLE_MESSAGE);
  });

  it('removes the endpoint and socket when it stops, and a fresh start makes a new token', async () => {
    await listen();
    const first = readFileSync(endpointFile(home), 'utf8');
    await server!.stop();
    expect(readEndpoint(home)).toBeNull();
    await server!.start();
    expect(readFileSync(endpointFile(home), 'utf8')).not.toBe(first);
  });
});

describe('the Flex Pilot MCP server', () => {
  async function connect(call: (request: unknown) => Promise<unknown>) {
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
    const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js');
    const { createFlexPilotMcpServer } = await import('../../../src/services/flexPilot/remote/pilotMcpServer.js');
    const [a, b] = InMemoryTransport.createLinkedPair();
    const server = createFlexPilotMcpServer(call as never);
    await server.connect(a);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(b);
    return client;
  }
  const text = (result: unknown) => (result as { content: { text: string }[] }).content[0]!.text;

  it('offers run, status and stop, and no way to take over or answer', async () => {
    const client = await connect(async () => ({}));
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['flex_pilot_run', 'flex_pilot_status', 'flex_pilot_stop']);
    const mode = (tools.find((t) => t.name === 'flex_pilot_run')!.inputSchema.properties as Record<string, { enum?: string[] }>).mode;
    expect(mode.enum).toEqual(['background', 'guide', 'dry-run']);
  });

  it('runs a task and waits for its end over the connection', async () => {
    const calls: unknown[] = [];
    const client = await connect(async (request) => {
      calls.push(request);
      return (request as { op: string }).op === 'run' ? { started: true, id: 'id-1' } : { state: 'finished', id: 'id-1', summary: 'done' };
    });
    const result = await client.callTool({ name: 'flex_pilot_run', arguments: { task: 'open Notes', app: 'Notes', wait_seconds: 5 } });
    expect(JSON.parse(text(result))).toMatchObject({ state: 'finished', summary: 'done' });
    expect(calls).toEqual([{ op: 'run', task: 'open Notes', mode: 'background', app: 'Notes' }, { op: 'wait', id: 'id-1', timeoutMs: 5000 }]);
  });

  it('returns at once with wait_seconds 0, and says why a task did not start', async () => {
    const started = await connect(async () => ({ started: true, id: 'id-1' }));
    expect(JSON.parse(text(await started.callTool({ name: 'flex_pilot_run', arguments: { task: 'x', wait_seconds: 0 } })))).toEqual({ state: 'running', id: 'id-1' });
    const refused = await connect(async () => ({ started: false, reason: 'Flex Pilot is already working; stop it first' }));
    const result = await refused.callTool({ name: 'flex_pilot_run', arguments: { task: 'x' } });
    expect(result.isError).toBe(true);
    expect(text(result)).toBe('Flex Pilot is already working; stop it first');
  });

  it('refuses Take over before anything is sent', async () => {
    const calls: unknown[] = [];
    const client = await connect(async (request) => (calls.push(request), {}));
    const result = await client.callTool({ name: 'flex_pilot_run', arguments: { task: 'x', mode: 'drive' } });
    expect(result.isError).toBe(true);
    expect(calls).toEqual([]);
  });

  it('passes status and stop through', async () => {
    const calls: unknown[] = [];
    const client = await connect(async (request) => (calls.push(request), { state: 'idle' }));
    await client.callTool({ name: 'flex_pilot_status', arguments: {} });
    await client.callTool({ name: 'flex_pilot_stop', arguments: {} });
    expect(calls).toEqual([{ op: 'status', id: null }, { op: 'stop' }]);
  });
});

describe('flexcrew pilot', () => {
  async function command() {
    return import('../../../src/services/flexPilot/remote/pilotCommand.js');
  }
  function deps(answers: Record<string, unknown[]>) {
    const out: string[] = [];
    const err: string[] = [];
    const calls: unknown[] = [];
    return {
      out, err, calls,
      deps: {
        call: async (request: { op: string }) => {
          calls.push(request);
          const next = answers[request.op]!.shift();
          if (next instanceof Error) throw next;
          return next;
        },
        print: (line: string) => void out.push(line),
        error: (line: string) => void err.push(line),
      },
    };
  }
  const running = (steps: number, waitingForYou = false) => ({ state: 'running', id: 'id-1', task: 't', mode: 'background', app: 'Notes', phase: 'working', steps, waitingForYou });

  it('follows a task to its end, printing each change once', async () => {
    const { runPilotTask, EXIT } = await command();
    const t = deps({ run: [{ started: true, id: 'id-1' }], wait: [running(1), running(1), running(2, true), { state: 'finished', id: 'id-1', task: 't', status: 'done', summary: 'made the note', steps: 3 }] });
    expect(await runPilotTask({ task: 'make a note', app: 'Notes', follow: true, json: false }, t.deps as never)).toBe(EXIT.done);
    expect(t.out).toEqual([
      'Flex Pilot is working (task id-1). Press Ctrl+C to stop it.',
      'Working · 1 step in Notes.',
      'Waiting for your answer in FlexCrew (2 steps so far).',
      'Done: made the note',
    ]);
    expect(t.calls[0]).toEqual({ op: 'run', task: 'make a note', mode: 'background', app: 'Notes' });
  });

  it('exits 1 when the task did not finish or did not start, and 2 when FlexCrew is not there', async () => {
    const { runPilotTask, EXIT } = await command();
    const stuck = deps({ run: [{ started: true, id: 'id-1' }], wait: [{ state: 'finished', id: 'id-1', task: 't', status: 'stuck', summary: 'no button', steps: 1 }] });
    expect(await runPilotTask({ task: 'x', follow: true, json: true }, stuck.deps as never)).toBe(EXIT.notDone);
    expect(JSON.parse(stuck.out[0]!)).toMatchObject({ status: 'stuck' });
    const refused = deps({ run: [{ started: false, reason: 'busy' }] });
    expect(await runPilotTask({ task: 'x', follow: true, json: false }, refused.deps as never)).toBe(EXIT.notDone);
    expect(refused.err).toEqual(['busy']);
    const away = deps({ run: [new RemotePilotUnavailableError(UNAVAILABLE_MESSAGE)] });
    expect(await runPilotTask({ task: 'x', follow: true, json: false }, away.deps as never)).toBe(EXIT.unreachable);
    expect(away.err).toEqual([UNAVAILABLE_MESSAGE]);
  });

  it('stops the task on Ctrl+C', async () => {
    const { runPilotTask, EXIT } = await command();
    const interrupted = new AbortController();
    const t = deps({ run: [{ started: true, id: 'id-1' }], wait: [running(1)], stop: [{ stopped: true }] });
    const call = t.deps.call;
    t.deps.call = async (request: { op: string }) => {
      const value = await call(request);
      if (request.op === 'wait') interrupted.abort();
      return value;
    };
    expect(await runPilotTask({ task: 'x', follow: true, json: false }, { ...t.deps, signal: interrupted.signal } as never)).toBe(EXIT.interrupted);
    expect(t.calls.at(-1)).toEqual({ op: 'stop' });
  });

  it('returns at once without following, and reports status and stop', async () => {
    const { runPilotTask, showPilotStatus, stopPilotTask, EXIT } = await command();
    const t = deps({ run: [{ started: true, id: 'id-1' }], status: [{ state: 'idle' }], stop: [{ stopped: true }] });
    expect(await runPilotTask({ task: 'x', follow: false, json: false }, t.deps as never)).toBe(EXIT.done);
    expect(t.out[0]).toBe('Started id-1. Follow it with: flexcrew pilot status id-1');
    expect(await showPilotStatus(undefined, false, t.deps as never)).toBe(EXIT.done);
    expect(t.out[1]).toBe('Flex Pilot is not working on a task.');
    expect(await showPilotStatus('../etc', false, t.deps as never)).toBe(EXIT.notDone);
    expect(await stopPilotTask(t.deps as never)).toBe(EXIT.done);
    expect(t.out[2]).toBe('Flex Pilot stopped.');
  });
});

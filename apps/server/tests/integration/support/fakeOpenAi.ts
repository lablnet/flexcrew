import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface ChatRequest {
  messages: Array<{ role: string; content?: unknown; tool_calls?: unknown }>;
  model: string;
  tools?: Array<{ function: { name: string } }>;
}

export type Reply =
  | { type: 'text'; text: string; delayMs?: number }
  | { type: 'tool'; name: string; args: Record<string, unknown> }
  /** A provider-side failure; `message` is what the provider's error body says. */
  | { type: 'error'; status: number; message: string };

/** What the fake model answers when asked to title a chat. */
export const FAKE_TITLE = 'Fake title';

export interface FakeOpenAi {
  baseUrl: string;
  requests: ChatRequest[];
  /** Decide the reply for each request. */
  onRequest(handler: (request: ChatRequest, index: number) => Reply): void;
  close(): Promise<void>;
}

const sse = (res: ServerResponse, payload: unknown): void => { res.write(`data: ${JSON.stringify(payload)}\n\n`); };
const base = { id: 'chatcmpl-test', object: 'chat.completion.chunk', created: 1, model: 'fake' };

/** A tiny OpenAI-compatible streaming endpoint, so real LangChain code paths run without a real provider. */
export async function startFakeOpenAi(options: { port?: number } = {}): Promise<FakeOpenAi> {
  const requests: ChatRequest[] = [];
  let handler: (request: ChatRequest, index: number) => Reply = () => ({ type: 'text', text: 'ok' });

  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', async () => {
      if (!req.url?.endsWith('/chat/completions')) { res.writeHead(404).end(); return; }
      const body = JSON.parse(raw) as ChatRequest;
      // The server asks the model for a short chat title after the first message. That side request is answered
      // here and not recorded, so tests about the conversation see only the conversation's own requests.
      const isTitle = String(body.messages[0]?.content ?? '').startsWith('Write a title of at most 6 words');
      const reply: Reply = isTitle ? { type: 'text', text: FAKE_TITLE } : handler(body, requests.length);
      if (!isTitle) requests.push(body);
      if (reply.type === 'error') {
        res.writeHead(reply.status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: { message: reply.message, type: 'invalid_request_error' } }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      sse(res, { ...base, choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] });

      if (reply.type === 'tool') {
        sse(res, { ...base, choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: `call_${requests.length}`, type: 'function', function: { name: reply.name, arguments: JSON.stringify(reply.args) } }] }, finish_reason: null }] });
        sse(res, { ...base, choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] });
      } else {
        for (const word of reply.text.split(/(?<= )/)) {
          sse(res, { ...base, choices: [{ index: 0, delta: { content: word }, finish_reason: null }] });
          if (reply.delayMs) await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
        }
        sse(res, { ...base, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
      }
      res.write('data: [DONE]\n\n');
      res.end();
    });
  });

  await new Promise<void>((resolve) => server.listen(options.port ?? 0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    requests,
    onRequest: (next) => { handler = next; },
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}

/**
 * Local stand-in for an OpenAI-compatible model, so the whole product can be tried without a real API key.
 *   pnpm --filter @flexcrew/server dev:fake-llm      (listens on :9099)
 * In Settings choose "OpenAI-compatible", base URL http://127.0.0.1:9099, then pick any model name.
 * Behaviour: echoes your message; if you mention "file" and a workspace is attached, it writes demo.md first.
 */
import { startFakeOpenAi } from '../tests/integration/support/fakeOpenAi.js';

const fake = await startFakeOpenAi({ port: 9099 });
fake.onRequest((request) => {
  const last = [...request.messages].reverse().find((m) => m.role === 'user');
  const said = typeof last?.content === 'string' ? last.content : 'something';
  const usedTool = request.messages.some((m) => m.role === 'tool');
  const canWrite = request.tools?.some((t) => t.function.name === 'write_file');
  if (canWrite && !usedTool && /file/i.test(said)) {
    return { type: 'tool', name: 'write_file', args: { path: 'demo.md', content: `# Demo\n\nCreated for: ${said}\n` } };
  }
  return { type: 'text', text: usedTool ? 'Done — I wrote `demo.md` in your workspace.' : `You said: **${said}**\n\n\`\`\`ts\nconsole.log("hello from the fake model");\n\`\`\`\n`, delayMs: 25 };
});
console.log(`fake LLM listening on ${fake.baseUrl}`);

import 'dotenv/config';
import { DockerSandbox } from '../lib/sandbox/dockerSandbox.js';
import { createRunnerApp } from './runnerApp.js';

/** Entry point of the sandbox runner service (`node dist/runner/main.js`). */
const token = process.env.RUNNER_TOKEN ?? '';
if (token.length < 24) {
  console.error('RUNNER_TOKEN is required and must be at least 24 characters (e.g. `openssl rand -base64 32`).');
  process.exit(1);
}

const app = createRunnerApp({
  sandbox: new DockerSandbox({
    image: process.env.SANDBOX_IMAGE ?? 'alpine:3.20',
    memory: process.env.SANDBOX_MEMORY ?? '256m',
    cpus: process.env.SANDBOX_CPUS ?? '1',
    defaultTimeoutMs: Number(process.env.SANDBOX_TIMEOUT_MS ?? 30_000),
    workRoot: process.env.SANDBOX_WORK_ROOT || undefined,
    maxTotalBytes: process.env.SANDBOX_MAX_TOTAL_BYTES ? Number(process.env.SANDBOX_MAX_TOTAL_BYTES) : undefined,
  }),
  token,
  maxConcurrent: Number(process.env.RUNNER_MAX_CONCURRENT ?? 4),
  maxPayloadBytes: Number(process.env.RUNNER_MAX_PAYLOAD_BYTES ?? 64 * 1024 * 1024),
  maxTimeoutMs: Number(process.env.RUNNER_MAX_TIMEOUT_MS ?? 120_000),
});

const port = Number(process.env.RUNNER_PORT ?? 8090);
const server = app.listen(port, () => console.log(JSON.stringify({ msg: 'runner.listening', port })));
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => server.close(() => process.exit(0)));

import { constants } from 'node:fs';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { lstat, mkdir, mkdtemp, open, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { LocalAgentOutput, LocalAgentRequest } from '@flexcrew/core/llm/localAgent.js';
import { isLocalAgent, localAgentCatalog, type LocalAgentId } from '@flexcrew/core/services/settings/types.js';
import { findLocalAgent } from './detection.js';
import { cliInvocation, parseCliLine, type ImageInput } from './protocol.js';
import { stageAttachment } from '@flexcrew/core/services/attachment/attachmentStore.js';
import { getDesktopAppRoot } from '../desktopPaths.js';

const MAX_OUTPUT = 8 * 1024 * 1024;
const MAX_PROMPT = 240_000;
const TIMEOUT = 180_000;

export async function verifyLocalAgent(id: LocalAgentId): Promise<void> {
  const binary = findLocalAgent(id);
  if (!binary) throw new Error('Install the CLI or add it to PATH, then scan again.');
  try {
    const { stdout } = await promisify(execFile)(binary.command,
      [...binary.prefix, ...(id === 'codex-cli' ? ['exec', '--help'] : ['--help'])],
      { cwd: tmpdir(), timeout: 5_000, maxBuffer: 256 * 1024, windowsHide: true });
    const flag = id === 'codex-cli' ? '--json' : '--output-format';
    if (!stdout.includes(flag)) throw new Error('Missing headless output support');
  } catch {
    throw new Error('The detected executable did not respond as a supported agent CLI. Check your PATH or update the CLI.');
  }
}

async function prepareImages(images: string[], directory: string): Promise<ImageInput[]> {
  if (images.length > 8) throw new Error('Local agents accept up to eight images per message.');
  let totalBytes = 0;
  const inputs: ImageInput[] = [];
  for (const [index, url] of images.entries()) {
    const match = /^data:(image\/(png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url);
    if (!match) throw new Error('Attach an image file in PNG, JPEG, GIF, or WebP format.');
    const content = Buffer.from(match[3], 'base64');
    totalBytes += content.length;
    if (totalBytes > 24 * 1024 * 1024) throw new Error('Images are too large for a local agent turn.');
    const path = join(directory, `image-${index + 1}.${match[2]}`);
    await writeFile(path, content, { mode: 0o600 });
    inputs.push({ path, mime: match[1], data: match[3] });
  }
  return inputs;
}

function stopProcess(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32' && (child.exitCode !== null || child.signalCode !== null)) return;
  try {
    if (process.platform !== 'win32') {
      process.kill(-child.pid, 'SIGKILL');
    } else {
      const taskkill = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe');
      const killer = spawn(taskkill, ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
      killer.on('error', () => child.kill());
    }
  } catch { child.kill(); }
}

async function* generatedImages(directory: string, sessionName: string): AsyncGenerator<LocalAgentOutput> {
  const output = join(directory, 'outputs');
  // A vendor tool can create files in its run folder. Only import regular PNGs from this one directory.
  if ((await lstat(output)).isSymbolicLink() || await realpath(output) !== join(await realpath(directory), 'outputs')) return;
  let count = 0;
  for (const entry of await readdir(output, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.png')) continue;
    const file = join(output, entry.name);
    if (await realpath(file) !== join(await realpath(output), entry.name)) continue;
    const flags = constants.O_RDONLY | (process.platform === 'win32' ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const handle = await open(file, flags);
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.nlink !== 1 || stat.size < 8 || stat.size > 5 * 1024 * 1024) continue;
      const data = Buffer.alloc(stat.size);
      const { bytesRead } = await handle.read(data, 0, data.length, 0);
      if (bytesRead !== stat.size || data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') continue;
      yield { attachment: stageAttachment(getDesktopAppRoot(), sessionName, {
        name: entry.name, mimeType: 'image/png', kind: 'image', data: data.toString('base64'),
      }) };
      if (++count === 4) return;
    } finally { await handle.close(); }
  }
}

/** Run one bounded, shell-free turn. The desktop supplies the conversation on each request. */
export async function* runLocalAgent(request: LocalAgentRequest): AsyncGenerator<LocalAgentOutput> {
  const id = request.model.split(':', 1)[0];
  if (!isLocalAgent(id)) throw new Error('Unknown local agent.');
  if (request.mode === 'finance' || request.mode === 'datahub') {
    throw new Error('Choose an API provider or Ollama for Finance and DataHub. These modes require FlexCrew tools.');
  }
  const agent = localAgentCatalog.find(item => item.id === id)!;
  const binary = findLocalAgent(id);
  if (!binary) throw new Error(`${agent.name} was not found. Open Settings to check installation and PATH.`);
  if (request.images.length && !agent.images) {
    throw new Error(`${agent.name} does not accept images through this connection. Choose Codex, Claude Code, or an image-capable API model.`);
  }
  if (request.prompt.length > MAX_PROMPT || (id === 'cursor-cli' && Buffer.byteLength(request.prompt) > (process.platform === 'win32' ? 20_000 : 100_000))) {
    throw new Error('This conversation is too long for the local CLI. Start a new chat or compact the conversation.');
  }
  request.signal?.throwIfAborted();
  const directory = await mkdtemp(join(tmpdir(), 'flexcrew-local-agent-'));
  try {
    const images = await prepareImages(request.images, directory);
    request.signal?.throwIfAborted();
    await mkdir(join(directory, 'outputs'), { mode: 0o700 });
    const prompt = request.prompt + '\n\nIf you generate a PNG artifact, save it inside the outputs folder in the current working directory.';
    const invocation = cliInvocation(id, prompt, images);
    const env = { ...process.env };
    for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN',
      'CURSOR_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENAI_API_KEY']) delete env[key];
    const child = spawn(binary.command, [...binary.prefix, ...invocation.args], {
      cwd: directory, env, windowsHide: true, detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let launchFailed = false;
    let closed = false;
    const exited = new Promise<number | null>(resolve => {
      child.once('error', () => { launchFailed = true; });
      child.once('close', status => { closed = true; resolve(status); });
    });
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      stderr = (stderr + text).slice(-8192);
    });
    child.stdin.on('error', () => { /* Early exit is reported through the process status. */ });
    child.stdin.end(invocation.stdin);
    const abort = () => { if (!closed) stopProcess(child); };
    request.signal?.addEventListener('abort', abort, { once: true });
    if (request.signal?.aborted) abort();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; abort(); }, TIMEOUT);
    try {
      let total = 0;
      let buffer = '';
      let streamed = '';
      let final: string | undefined;
      let failed = false;
      const receive = (line: string): string | undefined => {
        const event = parseCliLine(id, line);
        failed ||= !!event.failed;
        if (event.final !== undefined) final = event.final;
        if (event.delta) streamed += event.delta;
        return event.delta;
      };
      for await (const chunk of child.stdout.setEncoding('utf8')) {
        total += Buffer.byteLength(chunk);
        if (total > MAX_OUTPUT) throw new Error('The local CLI returned too much output.');
        buffer += chunk;
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const delta = receive(line);
          if (delta) yield { text: delta };
        }
      }
      const delta = receive(buffer);
      if (delta) yield { text: delta };
      const status = await exited;
      request.signal?.throwIfAborted();
      if (timedOut) throw new Error(`${agent.name} did not finish within three minutes.`);
      if (launchFailed) throw new Error(`Could not launch ${agent.name}. Check the executable and PATH.`);
      if (status !== 0 || failed) {
        if (/not logged in|sign in|authenticat|unauthorized|login required/i.test(stderr)) {
          throw new Error(`Sign in to ${agent.name} in a terminal, then retry in FlexCrew.`);
        }
        throw new Error(`${agent.name} did not return a successful reply. Check its sign-in and version in a terminal.`);
      }
      if (final && final.startsWith(streamed)) {
        const tail = final.slice(streamed.length);
        if (tail) yield { text: tail };
      } else if (final && !streamed.includes(final)) {
        yield { text: '\n\n' + final };
      }
      let hasImage = false;
      try {
        for await (const image of generatedImages(directory, request.sessionName ?? 'default')) {
          hasImage = true;
          yield image;
        }
      } catch { /* File artifacts are optional and should not discard a completed reply. */ }
      if (!hasImage && !final?.trim() && !streamed.trim()) throw new Error(`${agent.name} returned no reply.`);
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', abort);
      abort();
      await exited;
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');
const exe = process.platform === 'win32' ? 'flexcrew-desktop-helper.exe' : 'flexcrew-desktop-helper';
const binPath = join(root, 'native/desktop-control/bin', process.platform, exe);

if (!existsSync(binPath)) {
  console.error(`Native helper binary missing at ${binPath}`);
  process.exit(1);
}

const proc = spawn(binPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
let buffer = '';
const responses = new Map();

proc.stdout.setEncoding('utf8');
proc.stdout.on('data', (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.id) responses.set(msg.id, msg);
  }
});

function call(id, method, params = {}) {
  proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  return new Promise((resolvePromise, rejectPromise) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (responses.has(id)) {
        clearInterval(timer);
        resolvePromise(responses.get(id));
      } else if (Date.now() - start > 5000) {
        clearInterval(timer);
        rejectPromise(new Error(`Timeout waiting for ${method}`));
      }
    }, 25);
  });
}

try {
  const caps = await call(1, 'get_capabilities');
  if (!caps.result?.platform) throw new Error('Missing platform in get_capabilities');

  const displays = await call(2, 'list_displays');
  if (!Array.isArray(displays.result) || displays.result.length === 0) {
    throw new Error('Expected at least 1 display from list_displays');
  }

  const windows = await call(3, 'list_windows', { includeMinimized: false });
  if (!Array.isArray(windows.result)) {
    throw new Error('Expected array from list_windows');
  }

  console.log('Desktop control helper harness passed:', {
    platform: caps.result.platform,
    displayServer: caps.result.displayServer,
    displays: displays.result.length,
    windows: windows.result.length,
    permissions: caps.result.permissions,
  });
} finally {
  proc.kill();
}

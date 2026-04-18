import * as net from 'net';

function tryConnect(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

export async function waitForPort(
  host: string,
  port: number,
  timeoutMs: number,
  pollIntervalMs: number = 500,
): Promise<{ ready: boolean; elapsedMs: number }> {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const remaining = timeoutMs - (Date.now() - start);
    const ok = await tryConnect(host, port, Math.min(1000, remaining));
    if (ok) {
      return { ready: true, elapsedMs: Date.now() - start };
    }
    if (Date.now() - start >= timeoutMs) break;
    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }

  return { ready: false, elapsedMs: Date.now() - start };
}

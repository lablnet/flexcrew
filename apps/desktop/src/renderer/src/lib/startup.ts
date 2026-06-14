import type { DesktopAgentState } from '../../../shared/types/agent.js';

const pending = new Map<string, Promise<DesktopAgentState>>();

/** Bound renderer waiting even if an optional integration or main-process initialization never replies. */
export function withStartupDeadline<T>(request: Promise<T>, timeoutMs = 30_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('FlexCrew startup did not finish within 30 seconds. Check MCP connections in Settings, then retry startup.')), timeoutMs);
  });
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}

/** React development StrictMode mounts twice; both mounts must share one initialization request. */
export function requestDesktopStartup(projectRoot?: string): Promise<DesktopAgentState> {
  const key = projectRoot ?? '';
  let request = pending.get(key);
  if (!request) {
    const operation = Promise.resolve().then(() => window.agentApi.init(projectRoot));
    request = operation.finally(() => { if (pending.get(key) === request) pending.delete(key); });
    pending.set(key, request);
  }
  return withStartupDeadline(request);
}

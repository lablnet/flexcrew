import { AsyncLocalStorage } from 'node:async_hooks';
import type { DesktopControlBridge } from '../../types/desktopControl.js';
import { currentAgentScope } from '../../agent/scope.js';

const context = new AsyncLocalStorage<{
  sessionName: string;
  signal?: AbortSignal;
  bridge?: DesktopControlBridge;
}>();

let bridge: DesktopControlBridge | null = null;

/** Install or remove the host-owned desktop control adapter without coupling core to Electron. */
export function setDesktopControlBridge(next: DesktopControlBridge | null): void {
  bridge = next;
}

/** Return the currently installed host desktop control adapter, if one is available. */
export function getDesktopControlBridge(): DesktopControlBridge | null {
  const scoped = currentAgentScope()?.bridges.desktopControl;
  return context.getStore()?.bridge ?? (scoped !== undefined ? scoped : bridge);
}

/** Read the session identity and cancellation signal scoped to the current async tool call. */
export function getDesktopControlContext() {
  return context.getStore();
}

/** Scope desktop control access to one session across asynchronous tool execution. */
export function withDesktopControlContext<T>(
  sessionName: string,
  signal: AbortSignal | undefined,
  operation: () => T,
  scopedBridge?: DesktopControlBridge
): T {
  return context.run({ sessionName, signal, bridge: scopedBridge }, operation);
}

export function desktopControlUnavailable(tool: string): string {
  return `[INFO] ${tool} requires the FlexCrew desktop app with Desktop Control enabled in Settings.`;
}

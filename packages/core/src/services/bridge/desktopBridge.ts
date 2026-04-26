import { DesktopBridge } from '../../types/bridge.js';

export type { DesktopBridge } from '../../types/bridge.js';

let bridge: DesktopBridge | null = null;

export function setDesktopBridge(next: DesktopBridge | null): void {
  bridge = next;
}

export function getDesktopBridge(): DesktopBridge | null {
  return bridge;
}

export function desktopUnavailable(tool: string): string {
  return `[INFO] ${tool} is only available in the AgentBuild desktop app. Use the desktop client or run the action manually.`;
}
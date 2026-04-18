export interface DesktopBridge {
  openUrl(url: string): Promise<boolean>;
  copyToClipboard(text: string): Promise<boolean>;
  notify(title: string, body: string): Promise<boolean>;
}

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
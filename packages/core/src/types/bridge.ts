/**
 * Contract for running commands inside an isolated VM from the desktop host.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface VmBridge {
  isAvailable(): Promise<boolean>;
  runCommand(
    command: string,
    cwd: string,
    timeoutSec: number
  ): Promise<{ exitCode: number; stdout: string; stderr: string }>;
  getStatus(): Promise<{ ready: boolean; message: string }>;
}

export interface DesktopBridge {
  openUrl(url: string): Promise<boolean>;
  copyToClipboard(text: string): Promise<boolean>;
  notify(title: string, body: string): Promise<boolean>;
}
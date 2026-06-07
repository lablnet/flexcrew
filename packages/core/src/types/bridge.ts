/**
 * Contract for running commands inside an isolated VM from the desktop host.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface SkillWorkspacePaths {
  workspaceRoot: string;
  skillRoot: string;
}

export type SkillWorkspaceScope = <T>(workspaceRoot: string, skillRoot: string, action: (paths: SkillWorkspacePaths) => Promise<T>) => Promise<T>;

export interface VmBridge {
  /** Explicit transport capability; skill execution rejects legacy/unverified or container bridges. */
  isolation?: 'native-vm' | 'container';
  isAvailable(): Promise<boolean>;
  runCommand(
    command: string,
    cwd: string,
    timeoutSec: number
  ): Promise<{ exitCode: number; stdout: string; stderr: string }>;
  getStatus(): Promise<{ ready: boolean; message: string }>;
  /** Hold a serialized VM lease with the workspace RW and skill bundle RO for the whole run. */
  withSkillWorkspace?: SkillWorkspaceScope;
}

export interface DesktopBridge {
  openUrl(url: string): Promise<boolean>;
  copyToClipboard(text: string): Promise<boolean>;
  notify(title: string, body: string): Promise<boolean>;
}

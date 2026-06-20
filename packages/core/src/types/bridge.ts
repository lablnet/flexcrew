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
  /** Offline-only hardware or a trusted adapter that selects isolation for each command. */
  networkIsolation?: 'disabled' | 'per-command';
  cancelCommands?(): void;
  isAvailable(): Promise<boolean>;
  runCommand(
    command: string,
    cwd: string,
    timeoutSec: number,
    options?: { network?: boolean }
  ): Promise<{ exitCode: number; stdout: string; stderr: string }>;
  /** General commands must use an adapter that hides protected host skill directories. */
  runProtectedCommand?(command: string, cwd: string, timeoutSec: number, options?: { network?: boolean }): Promise<{ exitCode: number; stdout: string; stderr: string }>;
  getStatus(): Promise<{ ready: boolean; message: string }>;
  /** Skill execution additionally requires verified directory sharing, beyond basic guest commands. */
  getSkillStatus?(): Promise<{ ready: boolean; message: string }>;
  /** Hold a serialized VM lease with the workspace RW and skill bundle RO for the whole run. */
  withSkillWorkspace?: SkillWorkspaceScope;
  /** Same guest image as skill execution, with no host directories shared. */
  withSkillDiagnostics?: <T>(action: (cwd: string) => Promise<T>) => Promise<T>;
}

export interface DesktopBridge {
  openUrl(url: string): Promise<boolean>;
  copyToClipboard(text: string): Promise<boolean>;
  notify(title: string, body: string): Promise<boolean>;
}

import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process';

export interface NativeProcessHost {
  readonly platform: NodeJS.Platform;
  readonly arch: string;
  now(): number;
  executableAvailable(binary: string): boolean;
  requireKvmAccess(): void;
  execute(binary: string, args: string[], options?: { timeout?: number; signal?: AbortSignal }): Promise<string>;
  spawn(binary: string, args: string[]): ChildProcessWithoutNullStreams;
  stop(child: ChildProcessWithoutNullStreams): Promise<void>;
}

/** Variables a hypervisor or `wsl.exe` genuinely needs; everything else (API keys, tokens) stays out of the child. */
const HYPERVISOR_ENV_ALLOWLIST = ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'TMPDIR', 'XDG_RUNTIME_DIR', 'USERPROFILE', 'SYSTEMROOT', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'ComSpec', 'PATHEXT'] as const;

/** Build the minimal child environment; WSLENV is cleared so no Windows variable reaches the guest. */
export function hypervisorEnvironment(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = { WSLENV: '' };
  for (const key of HYPERVISOR_ENV_ALLOWLIST) if (source[key] !== undefined) environment[key] = source[key];
  return environment;
}

/** Resolve a bare executable name against PATH once, so the process that is checked is the one that is spawned. */
function resolveExecutable(binary: string): string | undefined {
  const candidates = path.isAbsolute(binary) || binary.includes(path.sep)
    ? [binary] : (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map(directory => path.join(directory, binary));
  return candidates.find(filename => { try { fs.accessSync(filename, fs.constants.X_OK); return fs.statSync(filename).isFile(); } catch { return false; } });
}

/** Node process/filesystem boundary, injected into lifecycle and platform policies. */
export const nodeNativeProcessHost: NativeProcessHost = {
  platform: process.platform,
  arch: process.arch,
  now: Date.now,
  executableAvailable(binary) { return resolveExecutable(binary) !== undefined; },
  requireKvmAccess() { fs.accessSync('/dev/kvm', fs.constants.R_OK | fs.constants.W_OK); },
  execute(binary, args, options = {}) {
    return new Promise((resolve, reject) => {
      execFile(binary, args, { timeout: options.timeout ?? 5000, signal: options.signal, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (error, stdout) => error ? reject(error) : resolve(stdout));
    });
  },
  spawn(binary, args) { return spawn(resolveExecutable(binary) ?? binary, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: hypervisorEnvironment() }); },
  stop(child) {
    if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const finish = (error?: Error) => { clearTimeout(force); clearTimeout(deadline); child.removeListener('exit', exited); error ? reject(error) : resolve(); };
      const exited = () => finish();
      const force = setTimeout(() => { try { child.kill('SIGKILL'); } catch (error) { finish(error instanceof Error ? error : new Error(String(error))); } }, 3000);
      const deadline = setTimeout(() => finish(new Error('Native guest process did not stop.')), 6000);
      child.once('exit', exited);
      try { child.kill(); } catch (error) { finish(error instanceof Error ? error : new Error(String(error))); }
    });
  },
};

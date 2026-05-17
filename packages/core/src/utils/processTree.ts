import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';

/** Stop a process created as a detached group on POSIX or a Windows process tree. */
export function stopProcessTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32' && (child.exitCode !== null || child.signalCode !== null)) return;
  try {
    if (process.platform !== 'win32') {
      process.kill(-child.pid, 'SIGKILL');
    } else {
      const taskkill = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe');
      const killer = spawn(taskkill, ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
      killer.on('error', () => child.kill());
    }
  } catch { child.kill(); }
}

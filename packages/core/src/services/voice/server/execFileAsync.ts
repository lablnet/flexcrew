import { execFile } from 'node:child_process';

/**
 * Promise wrapper around `execFile` for the voice helpers (`say`, `afconvert`, whisper, native STT).
 * Never uses a shell; rejects with stderr (or the spawn error) so callers can surface the reason.
 */
export function execFileAsync(
  command: string,
  args: string[],
  options: { timeoutMs: number; maxBuffer?: number; env?: NodeJS.ProcessEnv }
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { timeout: options.timeoutMs, maxBuffer: options.maxBuffer ?? 2 * 1024 * 1024, windowsHide: true, env: options.env },
      (err, stdout, stderr) => {
        if (err) {
          const failure = new Error(String(stderr ?? '').trim() || err.message) as Error & { exitCode?: number };
          // Numeric exit status when the process ran and failed (string codes are spawn errors like ENOENT).
          if (typeof (err as { code?: unknown }).code === 'number') failure.exitCode = (err as { code: number }).code;
          reject(failure);
          return;
        }
        resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
      }
    );
  });
}

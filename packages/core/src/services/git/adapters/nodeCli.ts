import { spawn } from 'node:child_process';
import { terminalEnvironment } from '../../terminal/terminalEnvironment.js';
import type { CliRunner } from '../pullRequests.js';

const TIMEOUT_MS = 60_000;
const MAX_OUTPUT = 4 * 1024 * 1024;

/** Variables the hosting CLIs read for their own configuration and for a proxy; never provider keys. */
const EXTRA = ['GH_HOST', 'GH_CONFIG_DIR', 'GLAB_CONFIG_DIR', 'GITLAB_HOST', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'no_proxy'] as const;

/**
 * Runs `gh`, `glab` or `git` with an argument array. The tools keep the user's sign-in in their
 * own configuration; they get the same allowlisted environment as the user's terminal and never
 * prompt (no terminal, prompts disabled).
 */
export const nodeCliRunner: CliRunner = (command, args, { cwd, input }) =>
  new Promise(resolve => {
    const env: NodeJS.ProcessEnv = { ...terminalEnvironment(), GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1', NO_COLOR: '1', GLAB_NO_PROMPT: '1' };
    for (const name of EXTRA) if (process.env[name]) env[name] = process.env[name];
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(command, [...args], { cwd, env, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let done = false;
    const finish = (result: { code: number | null; missing?: boolean }) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ ...result, stdout, stderr });
    };
    const timer = setTimeout(() => { stderr += '\nTimed out.'; child.kill('SIGKILL'); }, TIMEOUT_MS);
    child.stdout.on('data', (chunk: Buffer) => { if (stdout.length < MAX_OUTPUT) stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk: Buffer) => { if (stderr.length < MAX_OUTPUT) stderr += chunk.toString('utf8'); });
    child.once('error', (error: NodeJS.ErrnoException) => finish({ code: null, missing: error.code === 'ENOENT' }));
    child.once('close', code => finish({ code }));
    child.stdin.on('error', () => undefined);
    child.stdin.end(input ?? '');
  });

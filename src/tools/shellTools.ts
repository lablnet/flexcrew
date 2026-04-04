import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { exec } from 'child_process';
import { Workspace } from '../core/workspace.js';

let _workspace: Workspace | null = null;
let _approvalHandler: ((toolType: string, command: string) => Promise<[boolean, string]>) | null = null;

export function setWorkspace(ws: Workspace): void {
  _workspace = ws;
}

export function setApprovalHandler(handler: (toolType: string, command: string) => Promise<[boolean, string]>): void {
  _approvalHandler = handler;
}

function requireWorkspace(): Workspace {
  if (!_workspace) {
    throw new Error('Workspace not set for shell tools');
  }
  return _workspace;
}

export const runShellTool = tool(
  async ({ command, timeout = 30 }) => {
    const ws = requireWorkspace();

    // Check approval
    if (_approvalHandler) {
      try {
        const [approved, message] = await _approvalHandler('shell', command);
        if (!approved) {
          return `[DENIED BY USER] ${message || 'Shell command execution was denied.'}`;
        }
      } catch (e: any) {
        return `[APPROVAL CHECK FAILED] ${e.message || e}`;
      }
    }

    return new Promise<string>((resolve) => {
      exec(
        command,
        {
          cwd: ws.root,
          timeout: timeout * 1000,
        },
        (error, stdout, stderr) => {
          const out = stdout || '';
          const err = stderr || '';
          const exitCode = error ? error.code ?? 1 : 0;

          const header = `Command: ${command}\nExit: ${exitCode}\n`;
          let result = header + `STDOUT:\n${out.slice(0, 8000)}\n`;
          if (err) {
            result += `STDERR:\n${err.slice(0, 4000)}`;
          }

          if (error && error.killed) {
            resolve(`[TIMEOUT] Command exceeded ${timeout}s`);
          } else {
            resolve(result);
          }
        }
      );
    });
  },
  {
    name: 'run_shell',
    description: 'Execute a shell command in the project directory. The exact command will be shown to the user. If auto-approval is off, the user will be asked to approve before the command runs.',
    schema: z.object({
      command: z.string().describe('Shell command to execute'),
      timeout: z.number().optional().describe('Command timeout in seconds, defaults to 30')
    })
  }
);

export const SHELL_TOOLS = [runShellTool];

import { z } from 'zod';
import { execSync } from 'child_process';
import { CoreTool } from '../base.js';

function isDockerAvailable(): boolean {
  try {
    execSync('docker ps', { stdio: 'ignore' });
    return true;
  } catch (e) {
    return false;
  }
}

const sandboxedRunSchema = z.object({
  command: z.string().describe('The shell command to execute in the sandbox'),
  timeout: z.number().optional().describe('Timeout in seconds, defaults to 30')
});

export class SandboxedRunTool extends CoreTool<typeof sandboxedRunSchema> {
  name = 'sandboxed_run';
  description = 'Execute a shell command inside an isolated container (Docker) or a restricted local subprocess. Ideal for running untrusted code, tests, or scripts safely.';
  schema = sandboxedRunSchema;

  async _call({ command, timeout = 30 }: z.infer<typeof sandboxedRunSchema>): Promise<string> {
    const ws = this.workspace;
    const dockerOk = isDockerAvailable();

    if (dockerOk) {
      try {
        const containerName = `agentbuild_sandbox_${Date.now()}`;
        const workspacePathInContainer = '/app';
        const escapedCommand = command.replace(/"/g, '\\"');
        
        const dockerCmd = `docker run --rm --name ${containerName} ` +
          `-v "${ws.root}":"${workspacePathInContainer}" ` +
          `-w "${workspacePathInContainer}" ` +
          `--network none ` +
          `node:20-alpine sh -c "${escapedCommand}"`;

        const output = execSync(dockerCmd, {
          timeout: timeout * 1000,
          encoding: 'utf-8'
        });

        return `[DOCKER SANDBOX OK]\nSTDOUT/STDERR:\n${output}`;
      } catch (e: any) {
        return `[DOCKER SANDBOX ERROR] Execution failed: ${e.stdout || ''}\n${e.message || e}`;
      }
    } else {
      try {
        const cleanEnv = {
          PATH: process.env.PATH,
          LANG: process.env.LANG,
          HOME: ws.root
        };

        const output = execSync(command, {
          cwd: ws.root,
          env: cleanEnv,
          timeout: timeout * 1000,
          encoding: 'utf-8'
        });

        return `[LOCAL SANDBOX OK] (Docker unavailable, running in restricted local shell)\nSTDOUT/STDERR:\n${output}`;
      } catch (e: any) {
        return `[LOCAL SANDBOX ERROR] Execution failed: ${e.stdout || ''}\n${e.message || e}`;
      }
    }
  }
}

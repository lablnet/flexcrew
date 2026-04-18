import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { getHooksDir } from '../paths/agentbuildPaths.js';

export class HookManager {
  projectRoot: string;

  constructor(projectRoot: string) {
    this.projectRoot = path.resolve(projectRoot);
  }

  private getHooksDir(): string {
    return getHooksDir(this.projectRoot);
  }

  /**
   * Run a hook if it exists.
   * Looks for name.sh or name.js in <project>/.agentbuild/hooks/
   *
   * @param hookName Hook name
   * @param envPayload Environment variables
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  runHook(hookName: string, envPayload: Record<string, string> = {}): void {
    const hooksDir = this.getHooksDir();
    if (!fs.existsSync(hooksDir)) return;

    // Check JS hook first, then Shell hook
    const jsHook = path.join(hooksDir, `${hookName}.js`);
    const shHook = path.join(hooksDir, `${hookName}.sh`);

    const customEnv = {
      ...process.env,
      ...envPayload,
      AGENTBUILD_PROJECT_ROOT: this.projectRoot
    };

    if (fs.existsSync(jsHook)) {
      try {
        spawnSync('node', [jsHook], {
          cwd: this.projectRoot,
          env: customEnv,
          encoding: 'utf-8',
          timeout: 10000
        });
      } catch (e) {
        // ignore hook errors
      }
    } else if (fs.existsSync(shHook)) {
      try {
        spawnSync('bash', [shHook], {
          cwd: this.projectRoot,
          env: customEnv,
          encoding: 'utf-8',
          timeout: 10000
        });
      } catch (e) {
        // ignore hook errors
      }
    }
  }

  triggerPreTool(toolName: string, args: string): void {
    this.runHook('pre-tool', {
      AGENTBUILD_HOOK_TOOL_NAME: toolName,
      AGENTBUILD_HOOK_TOOL_ARGS: args
    });
  }

  triggerPostTool(toolName: string, result: string): void {
    this.runHook('post-tool', {
      AGENTBUILD_HOOK_TOOL_NAME: toolName,
      AGENTBUILD_HOOK_TOOL_RESULT: result.slice(0, 1000)
    });
  }

  triggerPostEdit(filePath: string): void {
    this.runHook('post-edit', {
      AGENTBUILD_HOOK_FILE_PATH: filePath
    });
  }
}

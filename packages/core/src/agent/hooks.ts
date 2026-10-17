import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { getHooksDir, getGlobalHooksDir } from '../paths/flexcrewPaths.js';
import { privacyConfiguration } from '../services/privacy/runtime.js';
import { hookEnvironment, isWorkspaceTrusted } from '../services/workspace/workspaceTrust.js';

export class HookManager {
  projectRoot: string;

  constructor(projectRoot: string) {
    this.projectRoot = path.resolve(projectRoot);
  }

  private getHooksDirs(): string[] {
    if (privacyConfiguration().privateMode) return [];
    const dirs: string[] = [];

    // 1. Global hooks: ~/.flexcrew/hooks/
    try {
      const globalDir = getGlobalHooksDir();
      if (fs.existsSync(globalDir)) {
        dirs.push(globalDir);
      }
    } catch {
      // ignore permissions or non-existent global dir
    }

    // 2. Project-local hooks: <project>/.flexcrew/hooks/ (only for explicitly trusted workspaces)
    if (isWorkspaceTrusted(this.projectRoot)) {
      try {
        const projectDir = getHooksDir(this.projectRoot);
        if (fs.existsSync(projectDir)) {
          dirs.push(projectDir);
        }
      } catch {
        // ignore
      }
    }

    return dirs;
  }

  /**
   * Run a hook if it exists.
   * Looks for name.sh or name.js in ~/.flexcrew/hooks/ and trusted <project>/.flexcrew/hooks/
   * Both global and project hooks are executed (global first, then project-local).
   *
   * @param hookName Hook name
   * @param envPayload Environment variables
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  runHook(hookName: string, envPayload: Record<string, string> = {}): void {
    const dirs = this.getHooksDirs();
    if (dirs.length === 0) return;

    const safeHookName = path.basename(hookName).replace(/[^a-zA-Z0-9_-]/g, '');
    const customEnv = hookEnvironment(envPayload, this.projectRoot);

    for (const hooksDir of dirs) {
      // Check JS hook first, then Shell hook
      const jsHook = path.join(hooksDir, `${safeHookName}.js`);
      const shHook = path.join(hooksDir, `${safeHookName}.sh`);

      if (fs.existsSync(jsHook)) {
        try {
          spawnSync('node', [jsHook], {
            cwd: this.projectRoot,
            env: customEnv,
            encoding: 'utf-8',
            timeout: 10000
          });
        } catch {
          // ignore hook errors
        }
      } else if (fs.existsSync(shHook)) {
        try {
          // nosemgrep: javascript.lang.security.audit.dangerous-spawn-shell.dangerous-spawn-shell
          spawnSync('bash', [shHook], {
            cwd: this.projectRoot,
            env: customEnv,
            encoding: 'utf-8',
            timeout: 10000
          });
        } catch {
          // ignore hook errors
        }
      }
    }
  }

  triggerPreTool(toolName: string, args: string): void {
    this.runHook('pre-tool', {
      FLEXCREW_HOOK_TOOL_NAME: toolName,
      FLEXCREW_HOOK_TOOL_ARGS: args
    });
  }

  triggerPostTool(toolName: string, result: string): void {
    this.runHook('post-tool', {
      FLEXCREW_HOOK_TOOL_NAME: toolName,
      FLEXCREW_HOOK_TOOL_RESULT: result.slice(0, 1000)
    });
  }

  triggerPostEdit(filePath: string): void {
    this.runHook('post-edit', {
      FLEXCREW_HOOK_FILE_PATH: filePath
    });
  }
}

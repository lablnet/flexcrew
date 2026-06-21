import { protectedGuestCommand } from '../protectedGuestCommand.js';
import { VmBridge } from '../../types/bridge.js';
import { getHypermachine, HypermachineManager } from '../hypermachine/HypermachineManager.js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { getVmConfiguration } from '../vmConfiguration.js';
import { getProtectedSkillRoots, isProtectedSkillPath } from '../../services/skills/SkillProtection.js';
import { currentToolSignal } from '../../services/agent/interrupt.js';

/** Split only at the first equals sign; values may contain additional equals signs. */
function guestEnvironment(): Record<string, string> {
  return Object.fromEntries(getVmConfiguration().environment.map(entry => {
    const separator = entry.indexOf('=');
    return [entry.slice(0, separator), entry.slice(separator + 1)];
  }));
}

/**
 * Creates a VmBridge powered by the platform-native hypervisor (Hypermachine).
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function createNativeHypermachineBridge(customManager?: HypermachineManager): VmBridge {
  const hypermachine = customManager ?? getHypermachine();

  return {
    isolation: 'native-vm',
    get networkIsolation() { const readiness = hypermachine.getReadiness(); return readiness.internet ? 'per-command' as const : readiness.networkDisabled ? 'disabled' as const : undefined; },
    cancelCommands: () => hypermachine.cancelCommands(),
    async isAvailable(): Promise<boolean> {
      return hypermachine.isAvailable();
    },

    async getStatus(): Promise<{ ready: boolean; message: string }> {
      const available = hypermachine.isAvailable();
      if (!available) {
        return {
          ready: false,
          message: hypermachine.getReadiness().message,
        };
      }
      const health = hypermachine.getStatus();
      const ready = health.state === 'running' || health.state === 'stopped';
      return {
        ready,
        message: ready ? `Native hypervisor ready (${health.backend})` : health.error ?? `Native VM is ${health.state}.`,
      };
    },

    async withSkillDiagnostics(action) {
      if (!hypermachine.getReadiness().sharedDirectories) throw new Error('This VM transport does not support verified skill mounts.');
      return hypermachine.withConfiguration({ sharedDirectories: [] }, () => action('/tmp'), { releaseAfter: true });
    },

    async getSkillStatus() {
      const readiness = hypermachine.getReadiness();
      if (!readiness.ready) return { ready: false, message: readiness.message };
      if (!readiness.sharedDirectories) return { ready: false, message: 'The native VM supports commands but cannot provide verified skill workspace mounts.' };
      const health = hypermachine.getStatus();
      const ready = health.state === 'running' || health.state === 'stopped';
      return { ready, message: ready ? `Native skill VM ready (${health.backend})` : health.error ?? `Native VM is ${health.state}.` };
    },

    async withSkillWorkspace(workspaceRoot, skillRoot, action) {
      if (!hypermachine.getReadiness().sharedDirectories) throw new Error('This VM transport does not support verified workspace mounts.');
      const workspace = fs.realpathSync(workspaceRoot);
      if (isProtectedSkillPath(workspace)) throw new Error('Protected skill directories cannot be writable workspaces.');
      const skill = fs.realpathSync(skillRoot);
      const bundle = path.dirname(skill);
      if (workspace === path.parse(workspace).root || bundle === path.parse(bundle).root) throw new Error('Sharing an entire host filesystem is not permitted.');
      if (!fs.statSync(workspace).isDirectory() || !fs.statSync(skill).isDirectory()) throw new Error('Workspace and skill roots must be directories.');
      const helpers = path.join(bundle, '_shared');
      const helperShares = [];
      if (fs.existsSync(helpers)) {
        const relative = path.relative(bundle, fs.realpathSync(helpers));
        if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || fs.lstatSync(helpers).isSymbolicLink() || !fs.statSync(helpers).isDirectory()) throw new Error('Shared skill helpers must stay inside their bundle.');
        helperShares.push({ tag: 'flexcrew-skill-helpers', hostPath: helpers, guestPath: '/mnt/flexcrew/skills/_shared', readOnly: true });
      }
      return hypermachine.withConfiguration({ sharedDirectories: [
        { tag: 'flexcrew-workspace', hostPath: workspace, guestPath: '/mnt/flexcrew/workspace', readOnly: false },
        { tag: 'flexcrew-skill', hostPath: skill, guestPath: `/mnt/flexcrew/skills/${path.basename(skill)}`, readOnly: true },
        ...helperShares,
      ] }, () => action({ workspaceRoot: '/mnt/flexcrew/workspace', skillRoot: `/mnt/flexcrew/skills/${path.basename(skill)}` }), { releaseAfter: true });
    },

    async runProtectedCommand(command, cwd, timeoutSec, options) {
      if (!hypermachine.getReadiness().sharedDirectories) throw new Error('Protected workspace mounts are unavailable.');
      const workspace = fs.realpathSync(cwd);
      if (isProtectedSkillPath(workspace)) throw new Error('Protected skill directories cannot be command workspaces.');
      if (workspace === path.parse(workspace).root) throw new Error('Sharing the host filesystem root is not permitted.');
      const guestWorkspace = process.platform === 'win32' ? '/mnt/flexcrew/workspace' : workspace;
      return hypermachine.withConfiguration({ sharedDirectories: [
        { tag: 'flexcrew-workspace', hostPath: workspace, guestPath: guestWorkspace, readOnly: false },
      ] }, async () => {
        const nativeGuest = hypermachine.getReadiness().guestIsolation === 'v1';
        const maskPaths = getProtectedSkillRoots().flatMap(root => {
          const relative = path.relative(workspace, root);
          return relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative) ? [path.posix.join(guestWorkspace, ...relative.split(path.sep))] : [];
        });
        const result = await hypermachine.run({ cmd: nativeGuest ? command : protectedGuestCommand(command, guestWorkspace), maskPaths: nativeGuest ? maskPaths : undefined, cwd: guestWorkspace, timeoutSec, network: options?.network === true, env: guestEnvironment(), signal: currentToolSignal() });
        return { exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr };
      }, { releaseAfter: true });
    },

    async runCommand(command: string, cwd: string, timeoutSec: number, options?: { network?: boolean }): Promise<{ exitCode: number; stdout: string; stderr: string }> {
      const res = await hypermachine.run({
        network: options?.network === true,
        cmd: command,
        cwd,
        timeoutSec,
        env: guestEnvironment(),
        signal: currentToolSignal(),
      });

      return {
        exitCode: res.exitCode,
        stdout: res.stdout,
        stderr: res.stderr,
      };
    },
  };
}

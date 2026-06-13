import { protectedGuestCommand } from '../protectedGuestCommand.js';
import { VmBridge } from '../../types/bridge.js';
import { getHypermachine, HypermachineManager } from '../hypermachine/HypermachineManager.js';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Creates a VmBridge powered by the zero-dependency native OS hypervisor (Hypermachine).
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function createNativeHypermachineBridge(customManager?: HypermachineManager): VmBridge {
  const hypermachine = customManager ?? getHypermachine();

  return {
    isolation: 'native-vm',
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

    async runProtectedCommand(command, cwd, timeoutSec) {
      if (!hypermachine.getReadiness().sharedDirectories) throw new Error('Protected workspace mounts are unavailable.');
      const workspace = fs.realpathSync(cwd);
      if (workspace === path.parse(workspace).root) throw new Error('Sharing the host filesystem root is not permitted.');
      return hypermachine.withConfiguration({ sharedDirectories: [
        { tag: 'flexcrew-workspace', hostPath: workspace, guestPath: workspace, readOnly: false },
      ] }, async () => {
        const result = await hypermachine.run({ cmd: protectedGuestCommand(command, workspace), cwd: workspace, timeoutSec });
        return { exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr };
      }, { releaseAfter: true });
    },

    async runCommand(command: string, cwd: string, timeoutSec: number): Promise<{ exitCode: number; stdout: string; stderr: string }> {
      const res = await hypermachine.run({
        cmd: command,
        cwd,
        timeoutSec,
      });

      return {
        exitCode: res.exitCode,
        stdout: res.stdout,
        stderr: res.stderr,
      };
    },
  };
}

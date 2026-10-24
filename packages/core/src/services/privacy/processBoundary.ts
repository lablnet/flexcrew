import { existsSync } from 'node:fs';
import * as path from 'node:path';
import { buildSeatbeltProfile } from '../../execution/seatbeltProfile.js';
import { getProtectedSkillRoots } from '../skills/SkillProtection.js';
import { privacyConfiguration } from './runtime.js';
import { privateSettingsRoots } from './settingsProtection.js';
import type { PrivacyConfiguration } from './policy.js';

const launches = new WeakMap<PrivacyConfiguration, Set<string>>();
const launchKey = (file: string, args: readonly string[]) => JSON.stringify([file, args]);

/** Exact, bounded launch receipts prevent layering a second sandbox over one we already constructed. */
export function isPrivateProcessLaunch(file: string, args: readonly string[]): boolean {
  return launches.get(privacyConfiguration())?.has(launchKey(file, args)) ?? false;
}

function remember(launch: { file: string; args: string[] }): typeof launch {
  const config = privacyConfiguration();
  let receipts = launches.get(config);
  if (!receipts) { receipts = new Set(); launches.set(config, receipts); }
  if (receipts.size >= 64) receipts.delete(receipts.values().next().value!);
  receipts.add(launchKey(launch.file, launch.args));
  return launch;
}

/** Applied below shell tools: arbitrary subprocesses and all descendants inherit the offline boundary. */
export function privateProcessLaunch(file: string, args: readonly string[], cwd?: string, platform = process.platform, protectedRoots: readonly string[] = []): { file: string; args: string[] } {
  const policy = privacyConfiguration();
  if (!policy.privateMode) return { file, args: [...args] };
  const roots = [...new Set([...getProtectedSkillRoots(), ...privateSettingsRoots(), ...protectedRoots])];
  if (platform === 'darwin' && existsSync('/usr/bin/sandbox-exec')) {
    return remember({ file: '/usr/bin/sandbox-exec', args: ['-p', buildSeatbeltProfile({ roots, network: policy.privateShellInternet }), file, ...args] });
  }
  if (platform === 'linux') {
    const bwrap = ['/usr/bin/bwrap', '/bin/bwrap'].find(existsSync);
    if (bwrap) {
      const resolvedCwd = cwd ? path.resolve(cwd) : undefined;
      // Mount parent directories of protected roots read-only so a sandboxed process cannot rename ~/.flexcrew
      // to replace protected settings or create missing protected roots.
      const protectedParents = [...new Set(roots.map(root => path.dirname(path.resolve(root))))]
        .filter(parent => parent !== '/' && existsSync(parent));
      return remember({ file: bwrap, args: [
        '--die-with-parent', '--new-session', '--unshare-user', '--unshare-pid', ...(policy.privateShellInternet ? [] : ['--unshare-net']),
        '--bind', '/', '/', '--proc', '/proc', '--dev', '/dev', '--cap-drop', 'ALL', '--tmpfs', '/run', '--tmpfs', '/tmp',
        ...(resolvedCwd ? ['--bind', resolvedCwd, resolvedCwd, '--chdir', resolvedCwd] : []),
        ...protectedParents.flatMap(parent => ['--ro-bind', parent, parent]),
        ...roots.filter(existsSync).flatMap(root => ['--tmpfs', root, '--chmod', '000', root]), '--', file, ...args,
      ] });
    }
  }
  throw new Error('Private shell isolation is unavailable on this system. Shell execution is blocked in private mode.');
}

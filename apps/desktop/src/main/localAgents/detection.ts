import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { accessSync, constants, existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
import { localAgentCatalog, type LocalAgentId } from '@flexcrew/core/services/settings/types.js';
import type { LocalAgentDetection } from '../../shared/types/settings.js';

export const installLinks: Record<LocalAgentId, string> = {
  'codex-cli': 'https://learn.chatgpt.com/docs/cli',
  'claude-cli': 'https://code.claude.com/docs/en/setup',
  'cursor-cli': 'https://cursor.com/docs/cli/installation',
  'antigravity-cli': 'https://antigravity.google/docs/cli/',
  'grok-cli': 'https://docs.x.ai/docs/overview',
};

const commandNames: Record<LocalAgentId, string[]> = {
  'codex-cli': ['codex'],
  'claude-cli': ['claude'],
  'cursor-cli': ['cursor-agent', 'agent'],
  'antigravity-cli': ['agy'],
  'grok-cli': ['grok', 'grok-build'],
};

function executable(file: string): boolean {
  try {
    accessSync(file, process.platform === 'win32' ? constants.F_OK : constants.X_OK);
    return statSync(file).isFile();
  } catch { return false; }
}

function searchDirectories(): string[] {
  const home = homedir();
  const windows = process.platform === 'win32';
  const standard = windows
    ? [join(home, '.local', 'bin'), join(home, 'AppData', 'Roaming', 'npm'),
      join(home, 'AppData', 'Local', 'Programs', 'Cursor', 'resources', 'app', 'bin')]
    : [join(home, '.local', 'bin'), join(home, '.grok', 'bin'), join(home, '.local', 'share', 'antigravity', 'bin'),
      join(home, 'bin'), join(home, '.npm-global', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/snap/bin'];
  return [...new Set([...(process.env.PATH ?? '').split(delimiter), ...standard])].filter(isAbsolute);
}

export interface AgentExecutable { command: string; prefix: string[]; path: string }

export function findLocalAgent(id: LocalAgentId): AgentExecutable | undefined {
  const directories = searchDirectories();
  const windows = process.platform === 'win32';
  const names = commandNames[id].map(name => windows ? name + '.exe' : name);
  for (const directory of directories) {
    for (const name of names) {
      const file = join(directory, name);
      if (executable(file)) return { command: file, prefix: [], path: file };
    }
  }
  // npm's Windows .cmd shim requires a shell. Invoke the known npm entry with Node directly.
  if (windows && id === 'codex-cli') {
    const node = directories.map(directory => join(directory, 'node.exe')).find(executable);
    const script = directories.map(directory => join(directory, 'node_modules', '@openai', 'codex', 'bin', 'codex.js')).find(existsSync);
    if (node && script) return { command: node, prefix: [script], path: script };
  }
  if (process.platform === 'darwin' && id === 'codex-cli') {
    for (const root of ['/Applications', join(homedir(), 'Applications')]) {
      for (const relative of ['Codex.app/Contents/Resources/codex', 'ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex']) {
        const file = join(root, relative);
        if (executable(file)) return { command: file, prefix: [], path: file };
      }
    }
  }
  return undefined;
}

function hasDesktopApp(names: string[], linuxNames: string[] = []): boolean {
  const home = homedir();
  if (process.platform === 'darwin') {
    return ['/Applications', join(home, 'Applications')].some(root =>
      names.some(name => existsSync(join(root, name + '.app'))));
  }
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local');
    const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files';
    const startMenu = join(process.env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    return names.some(name => [
      join(local, 'Programs', name, name + '.exe'), join(local, name, name + '.exe'),
      join(programFiles, name, name + '.exe'), join(startMenu, name + '.lnk'),
    ].some(existsSync));
  }
  return linuxNames.some(name => searchDirectories().some(root => executable(join(root, name))) ||
    ['/usr/share/applications', '/var/lib/snapd/desktop/applications', join(home, '.local', 'share', 'applications')]
      .some(root => existsSync(join(root, name + '.desktop'))));
}

async function windowsStartApps(): Promise<Set<string>> {
  if (process.platform !== 'win32') return new Set();
  const powershell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  try {
    const { stdout } = await promisify(execFile)(powershell,
      ['-NoProfile', '-NonInteractive', '-Command', 'Get-StartApps | Select-Object -ExpandProperty Name'],
      { timeout: 3_000, maxBuffer: 256 * 1024, windowsHide: true });
    return new Set(stdout.split(/\r?\n/).map(name => name.trim().toLowerCase()));
  } catch { return new Set(); }
}

export async function detectLocalAgents(): Promise<LocalAgentDetection> {
  const startApps = await windowsStartApps();
  const installed = (names: string[], linuxNames?: string[]) =>
    hasDesktopApp(names, linuxNames) || names.some(name => startApps.has(name.toLowerCase()));
  return {
    platform: process.platform,
    apps: [
      { name: 'Cursor', installed: installed(['Cursor'], ['cursor']) },
      { name: 'Antigravity', installed: installed(['Antigravity', 'Antigravity IDE'], ['antigravity']) },
      { name: 'Claude Desktop', installed: installed(['Claude', 'Claude Desktop']) },
      { name: 'ChatGPT Desktop', installed: installed(['ChatGPT', 'ChatGPT Desktop']) },
      { name: 'Grok Build', installed: installed(['Grok Build', 'Grok'], ['grok-build', 'grok']) },
    ],
    agents: localAgentCatalog.map(({ id }) => ({ id, path: findLocalAgent(id)?.path })),
  };
}

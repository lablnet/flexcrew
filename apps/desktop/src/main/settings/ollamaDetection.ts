import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, lstatSync } from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { readOllamaModels, validateEndpoint } from './providerDiscovery.js';
import type { OllamaDetection } from '../../shared/types/settings.js';

export interface OllamaDetectionDependencies {
  platform: string; home: string; localAppData?: string; programFiles?: string;
  exists: (filename: string) => boolean;
  probe: typeof readOllamaModels;
  executableInstalled: () => Promise<boolean>;
}

const defaults: OllamaDetectionDependencies = {
  platform: process.platform, home: os.homedir(), localAppData: process.env.LOCALAPPDATA, programFiles: process.env.ProgramFiles,
  exists: filename => { try { return existsSync(filename) || lstatSync(filename).isSymbolicLink(); } catch { return false; } },
  probe: readOllamaModels,
  executableInstalled: async () => {
    try { await promisify(execFile)('ollama', ['--version'], { timeout: 2000, windowsHide: true }); return true; }
    catch (error) { return typeof (error as { code?: unknown }).code === 'number'; }
  },
};

/** Distinguish installation from reachability; check IPv4 and IPv6 without relying on shell PATH. */
export async function detectOllama(endpoint = 'http://127.0.0.1:11434', dependencies = defaults): Promise<OllamaDetection> {
  endpoint = validateEndpoint('ollama', endpoint.trim() || 'http://127.0.0.1:11434').replace(/\/(?:api(?:\/tags)?|v1)$/, '');
  const platform = dependencies.platform === 'win32' ? 'win32' : dependencies.platform === 'darwin' ? 'darwin' : 'linux';
  const local = ['localhost','127.0.0.1','[::1]'].includes(new URL(endpoint).hostname);
  const candidates = local ? [...new Set([endpoint, ...['127.0.0.1','localhost','[::1]'].map(hostname => {
    const candidate = new URL(endpoint); candidate.hostname = hostname; return candidate.href.replace(/\/$/, '');
  })])] : [endpoint];
  let diagnostic = '';
  try {
    const found = await Promise.any(candidates.map(async target => ({ endpoint: target, result: await dependencies.probe(target) })));
    return { platform, endpoint: found.endpoint, state: 'running', models: found.result.models,
      instructions: found.result.models.length ? 'Connected to Ollama. Enable the models you want to use below.' : 'Ollama is running but has no installed models. Download one with ollama pull <model>, then refresh.', downloadUrl: 'https://ollama.com/download' };
  } catch (error) {
    diagnostic = error instanceof AggregateError ? error.errors[0]?.message ?? 'Could not reach Ollama.' : 'Could not reach Ollama.';
  }
  let installed = false;
  if (local) {
    const { home, localAppData, programFiles } = dependencies;
    const locations = platform === 'darwin'
      ? ['/Applications/Ollama.app', path.join(home, 'Applications/Ollama.app'), '/usr/local/bin/ollama', '/opt/homebrew/bin/ollama', path.join(home, '.local/bin/ollama')]
      : platform === 'win32'
        ? [path.join(localAppData || path.join(home, 'AppData/Local'), 'Programs/Ollama/ollama.exe'), path.join(programFiles || 'C:/Program Files', 'Ollama/ollama.exe')]
        : ['/usr/local/bin/ollama','/usr/bin/ollama','/snap/bin/ollama',path.join(home, '.local/bin/ollama')];
    installed = locations.some(dependencies.exists) || await dependencies.executableInstalled();
  }
  return { platform, endpoint, state: !local ? 'unreachable' : installed ? 'installed' : 'not-found', models: [],
    instructions: !local ? 'The configured Ollama server could not be reached. Check its address and network.' : installed
      ? `Ollama is installed, but its server is not responding. ${platform === 'linux' ? 'Start the Ollama service or run ollama serve.' : 'Open the Ollama app, or run ollama serve.'} Then choose Retry detection.`
      : `Install Ollama for ${platform === 'darwin' ? 'macOS' : platform === 'win32' ? 'Windows' : 'Linux'}, start it, then choose Retry detection.`,
    diagnostic, downloadUrl: 'https://ollama.com/download' };
}

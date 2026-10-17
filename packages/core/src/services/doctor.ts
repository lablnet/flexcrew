import { getFlexCrewEnv } from '../config/env.js';
import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { getAuthStatus, formatAuthStatus } from './auth.js';
import { DoctorCheck } from '../types/doctor.js';

export type { DoctorCheck } from '../types/doctor.js';

export function runDoctor(projectRoot: string, model: string): DoctorCheck[] {
  const checks: DoctorCheck[] = [];

  checks.push({
    name: 'Node.js',
    ok: Number(process.version.slice(1).split('.')[0]) >= 18,
    detail: process.version,
  });

  checks.push({
    name: 'Project root',
    ok: fs.existsSync(projectRoot),
    detail: projectRoot,
  });

  const distIndex = path.join(projectRoot, 'dist', 'index.js');
  checks.push({
    name: 'Build output',
    ok: fs.existsSync(distIndex),
    detail: fs.existsSync(distIndex) ? 'dist/index.js found' : 'Run pnpm build',
  });

  const envPath = path.join(projectRoot, '.env');
  checks.push({
    name: '.env file',
    ok: fs.existsSync(envPath),
    detail: fs.existsSync(envPath) ? envPath : 'Optional — copy from .env.example',
  });

  const auth = getAuthStatus(model);
  const needsKey = Object.keys(auth.keys).length > 0;
  const hasKey = needsKey ? Object.values(auth.keys).some(Boolean) : true;
  checks.push({
    name: 'API credentials',
    ok: hasKey,
    detail: needsKey
      ? Object.entries(auth.keys).map(([k, v]) => `${k}=${v ? 'set' : 'missing'}`).join(', ')
      : 'Not required for local provider',
  });

  checks.push(checkCommand('git', ['--version']));
  checks.push(checkCommand('rg', ['--version'], 'ripgrep (optional, improves search)'));
  checks.push(checkCommand('gh', ['--version'], 'GitHub CLI (optional, for /review)'));

  if (auth.provider === 'ollama') {
    const ollama = spawnSync('curl', ['-sf', 'http://localhost:11434/api/tags'], { encoding: 'utf-8' });
    checks.push({
      name: 'Ollama server',
      ok: ollama.status === 0,
      detail: ollama.status === 0 ? 'reachable at localhost:11434' : 'Run: ollama serve',
    });
  }

  // Check custom OpenAI-compatible base URL
  const openAIBase = process.env.OPENAI_BASE_URL || getFlexCrewEnv('OPENAI_BASE_URL');
  if (openAIBase && (auth.provider === 'openai' || model.toLowerCase().includes('openai'))) {
    // Basic reachability: hit /models endpoint (common for OpenAI compat) without exposing the API key in argv.
    const url = openAIBase.replace(/\/$/, '') + '/models';
    const token = (process.env.OPENAI_API_KEY || 'dummy').replace(/[\r\n"]/g, '');
    const check = spawnSync('curl', ['-sf', '-K', '-', url], {
      encoding: 'utf-8',
      timeout: 5000,
      input: `header = "Authorization: Bearer ${token}"\n`,
    });
    checks.push({
      name: 'OpenAI-compatible endpoint',
      ok: check.status === 0,
      detail: check.status === 0 
        ? `reachable at ${openAIBase}` 
        : `not reachable at ${openAIBase} (or /models not supported)`,
    });
  }

  return checks;
}

function checkCommand(cmd: string, args: string[], label?: string): DoctorCheck {
  // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
  const proc = spawnSync(cmd, args, { encoding: 'utf-8' });
  return {
    name: label || cmd,
    ok: proc.status === 0,
    detail: proc.status === 0 ? (proc.stdout || '').trim().split('\n')[0] : 'not found',
  };
}

export function formatDoctorReport(projectRoot: string, model: string): string {
  const checks = runDoctor(projectRoot, model);
  const lines = ['[bold]FlexCrew Doctor[/bold]\n'];

  for (const c of checks) {
    const icon = c.ok ? '[green]✓[/green]' : '[yellow]![/yellow]';
    lines.push(`${icon} ${c.name}: ${c.detail}`);
  }

  lines.push('\n' + formatAuthStatus(getAuthStatus(model)));
  return lines.join('\n');
}
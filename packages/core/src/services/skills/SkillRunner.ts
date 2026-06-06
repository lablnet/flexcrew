import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';

import type { CommandResult } from '../../types/execution.js';
import type { SkillMeta } from '../../types/skill.js';
import { skillRootDir } from './SkillResources.js';

/** Runs a shell command inside the VM. Injected so tests and hosts control execution. */
export type VmCommandExecutor = (command: string, cwd: string, timeoutSec: number) => Promise<CommandResult>;

/** Asks the user to approve an action; resolves true when allowed. */
export type NetworkApprover = (details: string) => Promise<boolean>;

export interface SkillScriptRequest {
  skill: SkillMeta;
  /** Script path relative to the skill directory, e.g. `scripts/render.py`. */
  script: string;
  args?: string[];
  /** Directory the script runs in (the workspace root); input files are resolved against it. */
  workspaceRoot: string;
  timeoutSec?: number;
}

export interface SkillArtifact {
  /** Path relative to the workspace root. */
  path: string;
  bytes: number;
  mime: string;
}

export type SkillScriptResult =
  | { ok: true; exitCode: number; stdout: string; stderr: string; tier: string; outputDir: string; artifacts: SkillArtifact[] }
  | { ok: false; error: string };

const INTERPRETERS: Record<string, string> = { '.py': 'python3', '.js': 'node', '.mjs': 'node', '.sh': 'sh' };
const MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf', '.html': 'text/html', '.md': 'text/markdown', '.txt': 'text/plain',
  '.json': 'application/json', '.csv': 'text/csv',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const DEFAULT_TIMEOUT_SEC = 120;
const MAX_TIMEOUT_SEC = 900;
const MAX_ARTIFACTS = 100;

/** POSIX single-quote escaping so arguments can never alter the command structure. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Output directory for one run, kept under the workspace so the VM and host both see it. */
export function skillRunDir(workspaceRoot: string, runId: string): string {
  return path.join(workspaceRoot, '.flexcrew', 'skill-runs', runId);
}

function collectArtifacts(dir: string, workspaceRoot: string): SkillArtifact[] {
  const out: SkillArtifact[] = [];
  const walk = (current: string): void => {
    if (!fs.existsSync(current)) return;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (out.length >= MAX_ARTIFACTS) return;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        out.push({
          path: path.relative(workspaceRoot, full).split(path.sep).join('/'),
          bytes: fs.statSync(full).size,
          mime: MIME[path.extname(entry.name).toLowerCase()] ?? 'application/octet-stream',
        });
      }
    }
  };
  walk(dir);
  return out;
}

/**
 * Executes scripts bundled with a skill, inside the VM only.
 *
 * Responsibilities: confine the script to the skill folder, enforce the
 * network-approval gate, run via the injected VM executor, and report the
 * files the script produced in its per-run output directory.
 */
export class SkillRunner {
  constructor(
    private readonly execute: VmCommandExecutor,
    private readonly approveNetwork: NetworkApprover,
    private readonly newRunId: () => string = () => randomUUID().slice(0, 8),
  ) {}

  async run(request: SkillScriptRequest): Promise<SkillScriptResult> {
    const { skill, script, workspaceRoot } = request;

    const root = skillRootDir(skill);
    if (!root) return { ok: false, error: `Skill "${skill.name}" has no bundled scripts.` };

    const interpreter = INTERPRETERS[path.extname(script).toLowerCase()];
    if (!interpreter) {
      return { ok: false, error: `Unsupported script type "${path.extname(script) || script}". Use .py, .js, .mjs or .sh.` };
    }

    let realRoot: string;
    let realScript: string;
    try {
      realRoot = fs.realpathSync(root);
      realScript = fs.realpathSync(path.resolve(root, script));
    } catch {
      return { ok: false, error: `Script not found in skill "${skill.name}": ${script}` };
    }
    const rel = path.relative(realRoot, realScript);
    if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.statSync(realScript).isFile()) {
      return { ok: false, error: 'Script must be a file inside the skill directory.' };
    }

    if (skill.network) {
      const allowed = await this.approveNetwork(
        `Skill "${skill.name}" needs network access in the VM to run ${script}`,
      );
      if (!allowed) return { ok: false, error: `Network access for skill "${skill.name}" was not approved.` };
    }

    const runId = this.newRunId();
    const outputDir = skillRunDir(workspaceRoot, runId);
    fs.mkdirSync(outputDir, { recursive: true });

    const env = [
      `FLEXCREW_SKILL_DIR=${shellQuote(realRoot)}`,
      `FLEXCREW_OUTPUT_DIR=${shellQuote(outputDir)}`,
      `FLEXCREW_NETWORK=${skill.network ? 'approved' : 'off'}`,
      'PYTHONDONTWRITEBYTECODE=1',
    ].join(' ');
    const args = (request.args ?? []).map(shellQuote).join(' ');
    const command = `env ${env} ${interpreter} ${shellQuote(realScript)}${args ? ` ${args}` : ''}`;

    const timeout = Math.min(Math.max(request.timeoutSec ?? DEFAULT_TIMEOUT_SEC, 1), MAX_TIMEOUT_SEC);
    const result = await this.execute(command, workspaceRoot, timeout);

    if (result.tier === 'vm-unavailable' || result.tier === 'blocked') {
      return { ok: false, error: result.stderr || 'The VM is unavailable; skill scripts never run on the host.' };
    }
    return {
      ok: true,
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      tier: result.tier,
      outputDir: path.relative(workspaceRoot, outputDir).split(path.sep).join('/'),
      artifacts: collectArtifacts(outputDir, workspaceRoot),
    };
  }
}


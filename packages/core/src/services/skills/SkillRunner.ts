import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';

import type { CommandResult } from '../../types/execution.js';
import type { SkillMeta } from '../../types/skill.js';
import { skillRootDir } from './SkillResources.js';
import { dependencyProbe, readScriptDependencies } from './SkillDependencies.js';
import { collectSkillArtifacts, saveArtifactManifest, type ArtifactPurpose, type SkillArtifact } from './SkillArtifacts.js';
import { shellQuote } from '../../utils/shellQuote.js';
import type { SkillWorkspaceScope } from '../../types/bridge.js';
import { mapSkillArgument } from './SkillPaths.js';
export { shellQuote } from '../../utils/shellQuote.js';
export type { SkillArtifact } from './SkillArtifacts.js';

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
  /** QA images are discoverable but kept distinct from final deliverables. */
  purpose?: ArtifactPurpose;
}

export type SkillScriptResult =
  | { ok: true; exitCode: number; stdout: string; stderr: string; tier: string; outputDir: string; artifacts: SkillArtifact[] }
  | { ok: false; error: string };

const INTERPRETERS: Record<string, string> = { '.py': 'python3', '.js': 'node', '.mjs': 'node', '.sh': 'sh' };
const DEFAULT_TIMEOUT_SEC = 120;
const MAX_TIMEOUT_SEC = 900;

/** Output directory for one run, kept under the workspace so the VM and host both see it. */
export function skillRunDir(workspaceRoot: string, runId: string): string {
  return path.join(workspaceRoot, '.flexcrew', 'skill-runs', runId);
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
    private readonly withWorkspace: SkillWorkspaceScope = async (workspaceRoot, skillRoot, action) => action({ workspaceRoot, skillRoot }),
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

    let probe: string | null;
    try {
      probe = dependencyProbe(readScriptDependencies(realRoot, rel.split(path.sep).join('/')));
    } catch (error) {
      return { ok: false, error: `Invalid script dependencies: ${error instanceof Error ? error.message : String(error)}` };
    }
    const runId = this.newRunId();
    if (!/^[A-Za-z0-9_-]+$/.test(runId)) return { ok: false, error: 'Invalid skill run identifier.' };
    const outputDir = skillRunDir(workspaceRoot, runId);
    try {
      // Check before mkdir so even directory creation cannot follow an escaping symlink.
      for (const dir of [path.join(workspaceRoot, '.flexcrew'), path.dirname(outputDir)]) {
        if (fs.existsSync(dir) && fs.lstatSync(dir).isSymbolicLink()) throw new Error('Skill runtime directory cannot be a symlink.');
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.mkdirSync(outputDir);
    } catch (error) {
      return { ok: false, error: `Cannot create isolated skill output: ${error instanceof Error ? error.message : String(error)}` };
    }

    try {
      return await this.withWorkspace(workspaceRoot, realRoot, async paths => {
        if (probe) {
          const checked = await this.execute(`python3 -c ${shellQuote(probe)}`, paths.workspaceRoot, 30);
          if (checked.exitCode !== 0 || checked.tier !== 'vm') return { ok: false, error: checked.stderr || 'Dependency preflight requires an available VM.' };
        }
        const guestOutput = path.posix.join(paths.workspaceRoot, path.relative(workspaceRoot, outputDir).split(path.sep).join('/'));
        const guestScript = path.posix.join(paths.skillRoot, rel.split(path.sep).join('/'));
        const host = { workspaceRoot, skillRoot: realRoot };
        const env = [
          `FLEXCREW_SKILL_DIR=${shellQuote(paths.skillRoot)}`,
          `FLEXCREW_OUTPUT_DIR=${shellQuote(guestOutput)}`,
          `FLEXCREW_NETWORK=${skill.network ? 'approved' : 'off'}`,
          'PYTHONDONTWRITEBYTECODE=1',
        ].join(' ');
        const args = (request.args ?? []).map(argument => shellQuote(mapSkillArgument(argument, host, paths))).join(' ');
        const command = `env ${env} ${interpreter} ${shellQuote(guestScript)}${args ? ` ${args}` : ''}`;

        const timeout = Math.min(Math.max(request.timeoutSec ?? DEFAULT_TIMEOUT_SEC, 1), MAX_TIMEOUT_SEC);
        const result = await this.execute(command, paths.workspaceRoot, timeout);

        if (result.tier !== 'vm') {
          return { ok: false, error: result.stderr || 'The VM is unavailable; skill scripts never run on the host.' };
        }
        if (result.exitCode !== 0) return { ok: false, error: `Script exited with ${result.exitCode}: ${result.stderr || result.stdout}` };
        const purpose = request.purpose ?? (path.basename(script).startsWith('render_') ? 'preview' : 'final');
        const artifacts = collectSkillArtifacts(outputDir, workspaceRoot, purpose);
        saveArtifactManifest(outputDir, artifacts);
        return {
          ok: true,
          exitCode: result.exitCode,
          stdout: result.stdout,
          stderr: result.stderr,
          tier: result.tier,
          outputDir: path.relative(workspaceRoot, outputDir).split(path.sep).join('/'),
          artifacts,
        };
      });
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }
}


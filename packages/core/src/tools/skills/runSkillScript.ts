import { z } from 'zod';

import { getParentAgentContext } from '../../agent/parentContext.js';
import { runSkillInVm, withSkillVmWorkspace } from '../../services/skills/SkillVmExecutor.js';
import { requestApproval } from '../../services/agent/approval.js';
import { getSkillAccess } from '../../services/skills/SkillAccess.js';
import { SkillRunner } from '../../services/skills/SkillRunner.js';
import { CoreTool } from '../base.js';
import { describeMissingSkill, resolveSkillContext } from './searchSkills.js';

const schema = z.object({
  name: z.string().min(1).describe('Skill that owns the script'),
  script: z.string().min(1).describe('Script path relative to the skill, e.g. scripts/render_docx.py'),
  args: z.array(z.string()).optional().describe('Arguments passed to the script; paths resolve against the workspace root'),
  purpose: z.enum(['final', 'preview']).optional().describe('Classify output files; render scripts default to preview'),
  timeout: z.number().finite().min(1).max(900).optional().describe('Timeout in seconds (default 120, max 900)'),
});

/**
 * Runs a skill's bundled script inside the VM. Never executes on the host.
 * Files the script writes to `$FLEXCREW_OUTPUT_DIR` are reported as artifacts.
 */
export class RunSkillScriptTool extends CoreTool<typeof schema> {
  name = 'run_skill_script';
  description =
    'Run a script bundled with a skill inside the isolated VM (python3/node/sh). The script gets $FLEXCREW_SKILL_DIR and $FLEXCREW_OUTPUT_DIR; files written to the output dir are returned as artifacts. Network is off unless the skill declares it and the user approves.';
  schema = schema;

  async _call({ name, script, args, timeout, purpose }: z.infer<typeof schema>): Promise<string> {
    const ws = this.workspace;
    const { registry, role } = resolveSkillContext(ws.root);
    const skill = registry.find(name);
    if (!skill) return describeMissingSkill(registry, name, role);
    const access = getSkillAccess(skill, role, getParentAgentContext()?.agent.config);
    if (!access.canExecute) return `[ERROR] ${access.label}. Load the instructions with use_skill; request a supported specialist for execution.`;

    const runner = new SkillRunner(
      (command, cwd, timeoutSec) => runSkillInVm(command, cwd, timeoutSec, skill.network === true),
      async (details) => {
        // Subagents are auto-approved by requestApproval; network access must always be a human decision.
        if (getParentAgentContext()?.agent.config.isSubagent) return false;
        const [approved] = await requestApproval('shell', `[network] ${details}`);
        return approved;
      },
      undefined,
      withSkillVmWorkspace,
    );

    const result = await runner.run({ skill, script, args, workspaceRoot: ws.root, timeoutSec: timeout, purpose });
    if (!result.ok) return `[ERROR] ${result.error}`;

    const artifacts = result.artifacts.length
      ? ['ARTIFACTS:', ...result.artifacts.map((a) => `- ${a.path} (${a.purpose}, ${a.mime}, ${a.bytes} bytes)`)]
      : [`ARTIFACTS: none (output dir: ${result.outputDir})`];
    return [
      `Script: ${skill.name}/${script}`,
      `Tier: ${result.tier}`,
      `Exit: ${result.exitCode}`,
      `STDOUT:\n${result.stdout.slice(0, 8000)}`,
      result.stderr ? `STDERR:\n${result.stderr.slice(0, 4000)}` : '',
      ...artifacts,
    ].filter(Boolean).join('\n');
  }
}


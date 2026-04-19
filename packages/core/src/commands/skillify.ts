import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import * as fs from 'fs';
import * as path from 'path';
import { getSkillsDir } from '../paths/agentbuildPaths.js';

export class SkillifyCommand extends Command {
  name = 'skillify';
  help = 'Capture the current session goals as a reusable markdown skill (SKILL.md).';
  usage = '<skill-name>';

  async execute(ctx: CommandContext): Promise<string> {
    if (ctx.args.length === 0) {
      return '[yellow]Usage: /skillify <skill-name>[/yellow]';
    }

    const skillName = ctx.args[0].toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const skillDir = path.join(getSkillsDir(ctx.agent.config.projectRoot), skillName);

    try {
      fs.mkdirSync(skillDir, { recursive: true });
    } catch (e: any) {
      return `[ERROR] Failed to create skills directory: ${e.message || e}`;
    }

    const recent = ctx.agent.getRecentToolActivity(8).join('\n');
    const summary = ctx.agent.getContextSummary();
    const content = `---
description: Captured workflow skill "${skillName}"
---

# ${skillName}

Use this skill when the user asks to run the **${skillName}** workflow.

## Workflow

1. Review the latest session context and attached files.
2. Re-run the goals from the captured session below.
3. Report results clearly and verify with tests when applicable.

## Captured session context

${summary}

## Recent tool activity

${recent || '(none)'}
`;

    const skillFilePath = path.join(skillDir, 'SKILL.md');
    try {
      fs.writeFileSync(skillFilePath, content, { encoding: 'utf-8' });
      return `[green]Success![/green] Skill saved to .agentbuild/skills/${skillName}/SKILL.md (restart to load into system prompt).`;
    } catch (err: any) {
      return `[ERROR] Failed to write skill file: ${err.message || err}`;
    }
  }
}

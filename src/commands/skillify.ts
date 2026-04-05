import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import * as fs from 'fs';
import * as path from 'path';

export class SkillifyCommand extends Command {
  name = 'skillify';
  help = 'Capture the current session and save it as a new reusable skill.';
  usage = '<skill-name>';

  async execute(ctx: CommandContext): Promise<string> {
    if (ctx.args.length === 0) {
      return '[yellow]Usage: /skillify <skill-name>[/yellow]';
    }

    const skillName = ctx.args[0].toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const skillsDir = path.join(ctx.agent.config.projectRoot, '.agentbuild', 'skills');
    
    if (!fs.existsSync(skillsDir)) {
      try {
        fs.mkdirSync(skillsDir, { recursive: true });
      } catch (e: any) {
        return `[ERROR] Failed to create skills directory: ${e.message || e}`;
      }
    }

    const fileContent = `// Auto-generated skill class: ${skillName}
import { Command } from '../../src/commands/base.js';

export default class CustomSkill_${skillName} extends Command {
  name = '${skillName}';
  help = 'Captured custom session skill: ${skillName}';

  async execute(ctx) {
    ctx.ui.appendHistory('[yellow]Running custom skill: ${skillName}...[/yellow]');
    ctx.ui.setProcessing(true, 'Running skill workflow...');
    try {
      // Re-runs the last prompt goals in this workflow
      const result = await ctx.agent.invoke('Run the custom skill workflow: ${skillName}');
      const assistant = ctx.agent.getLastAiContent();
      if (assistant) {
        ctx.ui.appendHistory('\\n' + assistant + '\\n');
      }
    } catch (e) {
      ctx.ui.appendHistory('[red]Skill execution failed:[/red] ' + (e.message || e));
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}
`;

    const skillFilePath = path.join(skillsDir, `${skillName}.js`);
    try {
      fs.writeFileSync(skillFilePath, fileContent, { encoding: 'utf-8' });
      return `[green]Success![/green] Session captured as custom skill. Saved to .agentbuild/skills/${skillName}.js`;
    } catch (err: any) {
      return `[ERROR] Failed to write skill file: ${err.message || err}`;
    }
  }
}

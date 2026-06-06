import * as fs from 'fs';
import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { getHooksDir, getGlobalHooksDir } from '../paths/flexcrewPaths.js';

export class HooksCommand extends Command {
  name = 'hooks';
  help = 'List configured hooks in ~/.flexcrew/hooks/ and .flexcrew/hooks/.';

  async execute(ctx: CommandContext): Promise<string> {
    const listHooks = (dir: string): string[] => {
      if (!fs.existsSync(dir)) return [];
      return fs.readdirSync(dir).filter(f => f.endsWith('.js') || f.endsWith('.sh'));
    };

    const globalHooksDir = getGlobalHooksDir();
    const projectHooksDir = getHooksDir(ctx.agent.config.projectRoot);

    const globalFiles = listHooks(globalHooksDir);
    const projectFiles = listHooks(projectHooksDir);

    if (globalFiles.length === 0 && projectFiles.length === 0) {
      return '[dim]No hooks found. Create ~/.flexcrew/hooks/ or .flexcrew/hooks/ with pre-tool.js, post-tool.js, or post-edit.js[/dim]';
    }

    const sections: string[] = ['[bold]Configured Hooks[/bold]'];
    if (globalFiles.length > 0) {
      sections.push('[bold dim]Global (~/.flexcrew/hooks/):[/bold dim]');
      sections.push(...globalFiles.map(f => `  • ${f}`));
    }
    if (projectFiles.length > 0) {
      sections.push('[bold dim]Project (.flexcrew/hooks/):[/bold dim]');
      sections.push(...projectFiles.map(f => `  • ${f}`));
    }

    return sections.join('\n');
  }
}

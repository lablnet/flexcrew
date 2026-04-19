import * as fs from 'fs';
import * as path from 'path';
import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

const MEMORY_CANDIDATES = ['AGENT.md', 'CLAUDE.md', 'AGENTS.md'];

export class InitCommand extends Command {
  name = 'init';
  help = 'Generate a starter project memory file (AGENT.md) by analyzing the codebase.';
  usage = '';

  async execute(ctx: CommandContext): Promise<string | void> {
    const root = ctx.agent.config.projectRoot;

    for (const name of MEMORY_CANDIDATES) {
      if (fs.existsSync(path.join(root, name))) {
        return `[yellow]${name} already exists.[/yellow] Edit it manually or delete it first to re-run /init.`;
      }
    }

    ctx.ui.setProcessing(true, 'Analyzing project for AGENT.md...');

    try {
      const tree = ctx.agent.workspace.tree(2);
      const files = ctx.agent.workspace.listFiles().slice(0, 80).join('\n');
      const prompt = [
        'Analyze this codebase and write a concise AGENT.md project memory file.',
        'Include: project purpose, tech stack, key directories, build/test commands, and coding conventions.',
        'Use markdown headings. Keep it under 120 lines. Output ONLY the AGENT.md content.',
        '',
        '## Project tree (depth 2)',
        tree,
        '',
        '## Sample files',
        files,
      ].join('\n');

      const response = await ctx.agent.llm.invoke([{ role: 'user', content: prompt }]);
      const content = typeof response.content === 'string'
        ? response.content
        : JSON.stringify(response.content);

      const cleaned = content.replace(/^```markdown\n?/i, '').replace(/^```\n?/, '').replace(/\n?```$/,'').trim();
      const target = path.join(root, 'AGENT.md');
      fs.writeFileSync(target, cleaned + '\n', { encoding: 'utf-8' });

      ctx.agent.attachFileContent('AGENT.md', cleaned);
      return `[green]Created[/green] AGENT.md (${cleaned.split('\n').length} lines)`;
    } catch (e: any) {
      return `[red]Init failed:[/red] ${e.message || e}`;
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}

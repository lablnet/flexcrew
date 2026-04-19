import * as fs from 'fs';
import * as path from 'path';
import { getExportsDir } from '../paths/agentbuildPaths.js';
import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class ExportCommand extends Command {
  name = 'export';
  help = 'Export conversation to a text file.';
  usage = '[filename]';

  async execute(ctx: CommandContext): Promise<string> {
    const outName = ctx.args[0] || `export-${Date.now()}.txt`;
    const outPath = path.isAbsolute(outName)
      ? outName
      : path.join(getExportsDir(ctx.agent.config.projectRoot), outName);

    const lines: string[] = [];
    for (const m of ctx.agent.context.state.messages) {
      const role = m.getType().toUpperCase();
      const content = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
      lines.push(`--- ${role} ---\n${content}\n`);
    }

    const dir = path.dirname(outPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(outPath, lines.join('\n'), { encoding: 'utf-8' });

    return `[green]Exported[/green] ${ctx.agent.context.state.messages.length} messages to ${outPath}`;
  }
}

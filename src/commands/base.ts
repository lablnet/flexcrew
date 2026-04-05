import * as fs from 'fs';
import * as path from 'path';

export interface CommandContext {
  agent: any; // CodingAgent
  ui: any;    // ConsoleUI
  args: string[];
  rawInput: string;
}

export abstract class Command {
  abstract name: string;
  aliases: string[] = [];
  help: string = 'No help available.';
  usage: string = '';

  abstract execute(ctx: CommandContext): Promise<string | void>;

  matches(cmd: string): boolean {
    const cleanCmd = cmd.toLowerCase().replace(/^\//, '');
    return cleanCmd === this.name || this.aliases.includes(cleanCmd);
  }
}

export class CommandRegistry {
  private commands: Map<string, Command> = new Map();

  register(command: Command): void {
    this.commands.set(command.name, command);
    for (const alias of command.aliases) {
      this.commands.set(alias, command);
    }
  }

  get(name: string): Command | undefined {
    return this.commands.get(name.toLowerCase().replace(/^\//, ''));
  }

  listCommands(): Command[] {
    const seen = new Set<string>();
    const out: Command[] = [];
    for (const c of this.commands.values()) {
      if (!seen.has(c.name)) {
        seen.add(c.name);
        out.push(c);
      }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  async loadDynamicSkills(projectRoot: string): Promise<void> {
    const skillsDir = path.join(projectRoot, '.agentbuild', 'skills');
    if (!fs.existsSync(skillsDir)) return;

    try {
      const files = fs.readdirSync(skillsDir);
      for (const file of files) {
        if (file.endsWith('.js')) {
          const filePath = path.join(skillsDir, file);
          const module = await import(`file://${filePath}`);
          if (module.default) {
            const SkillClass = module.default;
            const skillInstance = new SkillClass();
            this.register(skillInstance);
          }
        }
      }
    } catch (e) {
      // ignore import errors
    }
  }

  async handle(raw: string, ctx: CommandContext): Promise<boolean> {
    if (!raw.startsWith('/')) {
      return false;
    }
    const parts = raw.trim().split(/\s+/);
    const cmdName = parts[0];
    const args = parts.slice(1);

    const cmd = this.get(cmdName);
    if (!cmd) {
      ctx.ui.appendHistory(`[red]Unknown command:[/red] ${cmdName}. Type /help for available commands.`);
      return true;
    }

    ctx.args = args;
    ctx.rawInput = raw;

    try {
      const msg = await cmd.execute(ctx);
      if (msg) {
        ctx.ui.appendHistory(msg);
      }
    } catch (e: any) {
      ctx.ui.appendHistory(`[red]Command error:[/red] ${e.message || e}`);
    }
    return true;
  }
}

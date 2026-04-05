import * as fs from 'fs';
import * as path from 'path';
import { CommandContext } from '../types/commands.js';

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
    await this.loadFromDir(projectRoot, 'skills');
  }

  async loadPlugins(projectRoot: string): Promise<void> {
    await this.loadFromDir(projectRoot, 'plugins');
  }

  private async loadFromDir(projectRoot: string, subdir: string): Promise<void> {
    const dir = path.join(projectRoot, '.agentbuild', subdir);
    if (!fs.existsSync(dir)) return;

    try {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        if (file.endsWith('.js')) {
          const filePath = path.join(dir, file);
          const module = await import(`file://${filePath}`);
          if (module.default) {
            const instance = new module.default();
            this.register(instance);
          }
        }
      }
    } catch {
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

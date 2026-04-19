import { CommandContext } from '../types/commands.js';

export abstract class Command {
  name = '';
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
  private pluginCommandNames = new Set<string>();

  register(command: Command): void {
    this.commands.set(command.name, command);
    for (const alias of command.aliases) {
      this.commands.set(alias, command);
    }
  }

  registerPlugin(command: Command): void {
    this.register(command);
    this.pluginCommandNames.add(command.name);
    for (const alias of command.aliases) {
      this.pluginCommandNames.add(alias);
    }
  }

  clearPlugins(): void {
    for (const name of this.pluginCommandNames) {
      this.commands.delete(name);
    }
    this.pluginCommandNames.clear();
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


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

/**
 * Command registry.
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class CommandRegistry {
  private commands: Map<string, Command> = new Map();
  private pluginCommandNames = new Set<string>();

  /**
   * Register a command.
   * 
   * @param command Command to register
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  register(command: Command): void {
    this.commands.set(command.name, command);
    for (const alias of command.aliases) {
      this.commands.set(alias, command);
    }
  }

  /**
   * Register a plugin command.
   * 
   * @param command Command to register
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  registerPlugin(command: Command): void {
    this.register(command);
    this.pluginCommandNames.add(command.name);
    for (const alias of command.aliases) {
      this.pluginCommandNames.add(alias);
    }
  }

  /**
   * Clear plugin commands.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  clearPlugins(): void {
    for (const name of this.pluginCommandNames) {
      this.commands.delete(name);
    }
    this.pluginCommandNames.clear();
  }

  /**
   * Get a command by name.
   * 
   * @param name Command name
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Command
   */
  get(name: string): Command | undefined {
    return this.commands.get(name.toLowerCase().replace(/^\//, ''));
  }

  /**
   * List available commands.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns List of commands
   */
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

  /**
   * Handle a command.
   * 
   * @param raw Raw command
   * @param ctx Command context
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Boolean indicating if command was handled
   */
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

import { describe, it, expect, vi } from 'vitest';
import { Command, CommandRegistry } from '../../../src/commands/base.js';
import { CommandContext } from '../../../src/types/commands.js';

class EchoCommand extends Command {
  name = 'echo';
  aliases = ['say'];
  execute = vi.fn(async () => 'echoed');

  constructor() {
    super();
  }
}

class FailCommand extends Command {
  name = 'fail';
  execute = vi.fn(async () => {
    throw new Error('boom');
  });

  constructor() {
    super();
  }
}

function makeCtx(): CommandContext & { history: string[] } {
  const history: string[] = [];
  return {
    args: [],
    rawInput: '',
    agent: {},
    ui: { appendHistory: (msg: string) => history.push(msg) },
    history,
  };
}

describe('Command', () => {
  it('matches name and aliases with or without slash', () => {
    const cmd = new EchoCommand();
    expect(cmd.matches('/echo')).toBe(true);
    expect(cmd.matches('say')).toBe(true);
    expect(cmd.matches('/unknown')).toBe(false);
  });
});

describe('CommandRegistry', () => {
  it('registers commands and resolves aliases', () => {
    const registry = new CommandRegistry();
    const echo = new EchoCommand();
    registry.register(echo);

    expect(registry.get('echo')).toBe(echo);
    expect(registry.get('/say')).toBe(echo);
  });

  it('lists unique commands sorted by name', () => {
    const registry = new CommandRegistry();
    registry.register(new FailCommand());
    registry.register(new EchoCommand());

    const names = registry.listCommands().map(c => c.name);
    expect(names).toEqual(['echo', 'fail']);
  });

  it('clears plugin commands without removing built-ins', () => {
    const registry = new CommandRegistry();
    const builtIn = new EchoCommand();
    const plugin = new FailCommand();
    registry.register(builtIn);
    registry.registerPlugin(plugin);

    registry.clearPlugins();
    expect(registry.get('echo')).toBe(builtIn);
    expect(registry.get('fail')).toBeUndefined();
  });

  it('handles unknown slash commands', async () => {
    const registry = new CommandRegistry();
    const ctx = makeCtx();

    const handled = await registry.handle('/nope', ctx);
    expect(handled).toBe(true);
    expect(ctx.history[0]).toContain('Unknown command');
  });

  it('executes matching commands and appends output', async () => {
    const registry = new CommandRegistry();
    const echo = new EchoCommand();
    registry.register(echo);
    const ctx = makeCtx();

    const handled = await registry.handle('/echo hello', ctx);
    expect(handled).toBe(true);
    expect(echo.execute).toHaveBeenCalled();
    expect(ctx.args).toEqual(['hello']);
    expect(ctx.history[0]).toBe('echoed');
  });

  it('captures command errors in history', async () => {
    const registry = new CommandRegistry();
    registry.register(new FailCommand());
    const ctx = makeCtx();

    await registry.handle('/fail', ctx);
    expect(ctx.history[0]).toContain('Command error');
    expect(ctx.history[0]).toContain('boom');
  });

  it('returns false for non-slash input', async () => {
    const registry = new CommandRegistry();
    const ctx = makeCtx();
    expect(await registry.handle('hello', ctx)).toBe(false);
  });
});
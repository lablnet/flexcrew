/**
 * Slash command: switch between Build (coding) and Cowork (knowledge work) modes.
 */
import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { applyRolePolicy, inferRoleFromMode } from '../agent/roles.js';
import { buildSystemPrompt } from '../agent/prompt/builder.js';
import { createAgentGraph } from '../agent/graph/builder.js';
import type { AgentMode } from '../types/agent.js';

/**
 * `/mode` command — updates role, tools, system prompt, and agent graph for the selected mode.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class ModeCommand extends Command {
  name = 'mode';
  help = 'Switch agent mode: build (coding) or cowork (knowledge work).';
  usage = '<build|cowork>';

  async execute(ctx: CommandContext): Promise<string | void> {
    if (ctx.args.length === 0) {
      const m = ctx.agent.agentMode ?? 'build';
      return `[cyan]Current mode:[/cyan] ${m} (role: ${ctx.agent.role})`;
    }

    const raw = ctx.args[0].toLowerCase();
    if (raw !== 'build' && raw !== 'cowork') {
      return '[yellow]Usage: /mode build | /mode cowork[/yellow]';
    }

    const mode = raw as AgentMode;
    const role = inferRoleFromMode(mode);
    const merged = applyRolePolicy(role, {
      ...ctx.agent.config,
      agentMode: mode,
      role,
    });

    Object.assign(ctx.agent.config, merged);
    ctx.agent.role = role;
    ctx.agent.agentMode = mode;

    const systemPrompt = buildSystemPrompt(ctx.agent);
    ctx.agent.context.setSystemPrompt(systemPrompt);
    ctx.agent.setGraph(createAgentGraph(ctx.agent, systemPrompt));

    return `[green]Switched to ${mode} mode (${role}). Tools and prompt updated.[/green]`;
  }
}
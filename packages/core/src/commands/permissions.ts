import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { formatPermissionRules, getPermissionsPath, loadPermissionRules } from '../services/agent/permissionRules.js';

export class PermissionsCommand extends Command {
  name = 'permissions';
  aliases = ['allowed-tools', 'perms'];
  help = 'Show permission allow/deny rules from ~/.agentbuild/projects/<slug>/permissions.json.';

  async execute(ctx: CommandContext): Promise<string> {
    const rules = loadPermissionRules(ctx.agent.config.projectRoot);
    const path = getPermissionsPath(ctx.agent.config.projectRoot);
    return `${formatPermissionRules(rules)}\n[dim]File: ${path}[/dim]`;
  }
}

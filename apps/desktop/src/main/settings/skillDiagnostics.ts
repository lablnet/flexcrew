import { createHash } from 'node:crypto';
import { createSkillRegistry } from '@flexcrew/core/services/skills/SkillRegistry.js';
import { SkillDiagnostics } from '@flexcrew/core/services/skills/SkillDiagnostics.js';
import { isLocalAgent, localAgentSupportsTools } from '@flexcrew/core/services/settings/types.js';
import type { SkillDiagnosticCatalog, SkillDiagnosticReport } from '@flexcrew/core/types/skillDiagnostics.js';
import { getIntegrationRuntime } from '../agentHost.js';
import { getDesktopAppRoot } from '../desktopPaths.js';

/** Resolve the actual selected agent; renderer input never chooses paths, roles, commands or packages. */
export class DesktopSkillDiagnostics {
  constructor(private readonly diagnostics = new SkillDiagnostics(), private readonly runtime = getIntegrationRuntime) {}

  private context() {
    const agent = this.runtime()?.agent;
    const root = agent?.config.projectRoot ?? getDesktopAppRoot();
    const role = agent?.role ?? 'chat';
    const tools = { allowedTools: agent?.config.allowedTools, disallowedTools: agent?.config.disallowedTools };
    const model = agent?.config.model ?? '';
    const provider = model.split(':', 1)[0];
    const scope = createHash('sha256').update(JSON.stringify([root, role, model, tools])).digest('hex');
    return {
      scope, registry: createSkillRegistry(root, agent?.pluginSkills),
      // Tool-bridged local CLIs (e.g. Claude Code, Codex CLI) receive skill tools via the per-turn MCP bridge.
      access: { role, tools, externalAgent: isLocalAgent(provider) && !localAgentSupportsTools(provider) },
    };
  }

  catalog(): SkillDiagnosticCatalog {
    const { scope, registry, access } = this.context();
    return { scope, role: access.role, skills: this.diagnostics.catalog(registry, access) };
  }

  async inspect(name: unknown, runChecks: boolean): Promise<{ scope: string; report: SkillDiagnosticReport }> {
    if (typeof name !== 'string' || !name.trim() || name.length > 200) throw new Error('Select a valid skill name.');
    const validated = name.trim();
    const { scope, registry, access } = this.context();
    return { scope, report: await this.diagnostics.inspect(registry, validated, access, runChecks) };
  }
}

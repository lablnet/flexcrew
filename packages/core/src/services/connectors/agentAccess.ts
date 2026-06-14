import { requestApproval } from '../agent/approval.js';
import type { AgentRuntime } from '../../types/agent_runtime.js';
import {
  integrationToolAllowed,
  isIntegrationConfig,
  isCoworkConfig,
  toolPolicyAllows,
} from './agentPolicy.js';
import * as path from 'node:path';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';

const FILE_TOOLS = new Set(['read_file', 'write_file', 'edit_file', 'list_files', 'file_info']);

/** Enforce access before snapshots, hooks or tool execution can touch user data. */
export async function authorizeIntegrationTool(
  agent: AgentRuntime,
  name: string,
  input: unknown
): Promise<string | undefined> {
  const specialist = isIntegrationConfig(agent.config);
  if (!specialist && !isCoworkConfig(agent.config)) return;
  const connector = agent.mcpTools.some((tool) => tool.name === name);
  if (
    !toolPolicyAllows(agent.config, name) ||
    (specialist &&
      !integrationToolAllowed(
        agent.config,
        name,
        agent.mcpTools.map((tool) => tool.name)
      ))
  ) {
    return '[DENIED] Tool is blocked by the workspace tool policy.';
  }
  const envelope = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const args =
    envelope.type === 'tool_call' && envelope.args && typeof envelope.args === 'object'
      ? (envelope.args as Record<string, unknown>)
      : envelope;
  if (FILE_TOOLS.has(name)) {
    const target = agent.workspace.resolve(typeof args.path === 'string' ? args.path : '.');
    const canonical = agent.workspace.canonicalPath(target);
    const home = agent.workspace.canonicalPath(getFlexCrewHome());
    if (
      canonical === home ||
      canonical.startsWith(home + path.sep) ||
      /(?:^|[\\/])\.(?:flexcrew|agentbuild)(?:[\\/]|$)/.test(canonical)
    ) {
      return '[DENIED] Manage FlexCrew configuration and credentials through Settings.';
    }
    if (!agent.workspace.isInScope(target)) {
      const [approved, message] = await requestApproval(
        'filesystem_access',
        `Allow Cowork access to this path for this conversation: ${target}`
      );
      if (!approved) return `[DENIED] ${message}`;
      agent.workspace.addConnectedDir(target);
    }
    if (agent.workspace.isIgnored(target))
      return '[DENIED] Path is ignored or outside the workspace.';
  }
  // Shell has its own approval call; Git tools do not consistently request one.
  if (connector || name.startsWith('git_')) {
    const [approved, message] = await requestApproval(
      'integration_action',
      `${name}: ${JSON.stringify(args)}`
    );
    if (!approved) return `[DENIED] ${message}`;
  }
}

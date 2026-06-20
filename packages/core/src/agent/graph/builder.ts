import { safeAssistantMessage } from '../../services/skills/SkillSafeMessages.js';
import { RunnableLambda } from '@langchain/core/runnables';
import {
  isProtectedSkillPath,
  redactSkillValue,
  SKILL_CONTENT_WITHHELD,
  containsProtectedSkillText,
  mentionsProtectedSkillPath,
  skillDisclosureGuard,
} from '../../services/skills/SkillProtection.js';
import { withFinanceContext } from '../../services/finance/context.js';
import { withDataHubBrowserContext } from '../../services/datahub/browserBridge.js';
import { withDesktopControlContext } from '../../services/bridge/desktopControlBridge.js';
import { DESKTOP_CONTROL_TOOL_NAMES } from '../../tools/desktopControl/index.js';
import { createScopedNativeComputerUseTool } from '../../llm/computerUseAdapter.js';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { FINANCE_TOOLS, DATAHUB_TOOLS, filterTools, getAllTools } from '../../tools/registry.js';
import { EDIT_TOOLS } from '../constants.js';
import type { AgentGraph, AgentRuntime } from '../../types/agent_runtime.js';
import { currentGraphCheckpointId } from './config.js';
import {
  normalizeToolName,
  normalizeToolInput,
  normalizeToolResult,
} from '../../utils/toolResult.js';
import { estimateToolsTokenOverhead } from '../../utils/toolTokens.js';
import { graphConfig } from './config.js';
import { sanitizeMessageHistory } from '../../services/session/sanitizeMessageHistory.js';
import { withParentAgentContext } from '../parentContext.js';
import { buildTurnModelMessages, getTurnSkillPrompt } from '../prompt/turn.js';
import {
  INTEGRATION_TOOLS,
  integrationToolAllowed,
  isIntegrationConfig,
} from '../../services/connectors/agentPolicy.js';
import { authorizeIntegrationTool } from '../../services/connectors/agentAccess.js';

/**
 * Create the LangGraph react agent with wrapped tools.
 *
 * @param agent Agent runtime state
 * @param systemPrompt System prompt for the agent
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Compiled LangGraph agent
 */
export function createAgentGraph(agent: AgentRuntime, systemPrompt: string): AgentGraph {
  // Get all tools
  const tools = getAgentTools(agent);

  agent.context.setToolsTokenOverhead(estimateToolsTokenOverhead(tools, agent.config.model));

  const wrappedTools = tools.map((tool) => wrapAgentTool(agent, tool));

  const model =
    wrappedTools.length && agent.llm.bindTools ? agent.llm.bindTools(wrappedTools) : agent.llm;
  // Sanitize before the model response enters graph state or checkpoints.
  const guardedModel = model.pipe(
    RunnableLambda.from((message) =>
      safeAssistantMessage(message, skillDisclosureGuard(agent, agent.sessionName))
    )
  );

  // Dynamic selection avoids asking LangGraph to bind the already-bound guarded pipeline again.
  return createReactAgent({
    llm: async () => guardedModel,
    tools: wrappedTools,
    prompt: (state) => buildTurnModelMessages(systemPrompt, state.messages, getTurnSkillPrompt()),
    checkpointer: agent.checkpointer,
  });
}

/** Share tool lifecycle hooks and scoped domain context with non-graph callers. */
export function wrapAgentTool(
  agent: AgentRuntime,
  originalTool: ReturnType<typeof getAllTools>[number]
) {
  // Create a new object that inherits from the original tool
  const wrapped = Object.create(originalTool);
  // Wrap the invoke method
  wrapped.invoke = async (args: any, config: any) => {
    const denied = await withParentAgentContext(
      { agent, role: agent.role, agentMode: agent.agentMode },
      () => authorizeIntegrationTool(agent, originalTool.name, args)
    );
    if (denied) return denied;
    // Tool arguments can themselves disclose source to files, network tools, hooks, or UI logs.
    const values = JSON.stringify(args) ?? '';
    const touchesPrivatePath = (value: unknown): boolean => {
      if (typeof value === 'string')
        return (
          isProtectedSkillPath(agent.workspace.resolve(value)) ||
          mentionsProtectedSkillPath(value, agent.workspace.root)
        );
      if (Array.isArray(value)) return value.some(touchesPrivatePath);
      return !!value && typeof value === 'object' && Object.values(value).some(touchesPrivatePath);
    };
    const privateReader = [
      'use_skill',
      'read_skill_resource',
      'run_skill_script',
      'search_skills',
    ].includes(originalTool.name);
    if (containsProtectedSkillText(values) || (!privateReader && touchesPrivatePath(args))) {
      return SKILL_CONTENT_WITHHELD;
    }
    // If the tool is an edit tool, capture a snapshot before invoking
    if (
      !agent.conversationBranch &&
      EDIT_TOOLS.includes(originalTool.name as (typeof EDIT_TOOLS)[number])
    ) {
      // Get file path from args
      const filePath = args.path || '';
      // Get current graph checkpoint ID
      const graphCheckpointId = await currentGraphCheckpointId(agent);
      // Capture a snapshot
      agent.editSnapshots.capture(
        `${originalTool.name}: ${filePath}`,
        filePath,
        agent.workspace,
        graphCheckpointId
      );
    }

    // Trigger pre-tool hook
    agent.hookManager.triggerPreTool(originalTool.name, JSON.stringify(args));

    const toolName = normalizeToolName(originalTool.name);
    const toolArgs = normalizeToolInput(args);

    if (agent.onToolStart) {
      try {
        agent.onToolStart(toolName, toolArgs);
      } catch {
        // ignore
      }
    }

    // Invoke tool with original args, wrapping with browser context whenever available or when running browser tools
    const isBrowserEligible =
      agent.agentMode === 'datahub' ||
      agent.role === 'datahub' ||
      agent.agentMode === 'build' ||
      agent.agentMode === 'cowork' ||
      toolName === 'datahub_browser';
    const invoke = () =>
      withParentAgentContext({ agent, role: agent.role, agentMode: agent.agentMode }, () =>
        originalTool.invoke(args, config)
      );
    const desktopSession = agent.conversationBranch?.parentSessionName ?? agent.sessionName;
    const isDesktopControlEligible =
      (agent.role === 'coding' || agent.role === 'cowork' || agent.agentMode === 'build' || agent.agentMode === 'cowork') &&
      Boolean(agent.config.desktopControlEnabled);
    const invokeWithDesktop = isDesktopControlEligible
      ? () => withDesktopControlContext(desktopSession, config?.signal, invoke)
      : invoke;
    let rawResult: unknown;
    try {
      rawResult = await (isBrowserEligible
        ? withDataHubBrowserContext(
            desktopSession,
            config?.signal,
            invokeWithDesktop
          )
        : agent.agentMode === 'finance' || agent.role === 'finance'
          ? withFinanceContext(agent.sessionName, invokeWithDesktop)
          : invokeWithDesktop());
    } catch (error) {
      throw redactSkillValue(error);
    }
    const res = skillDisclosureGuard(agent, agent.sessionName).check(normalizeToolResult(rawResult))
      ? SKILL_CONTENT_WITHHELD
      : redactSkillValue(rawResult);
    // Normalize tool result
    const resStr = normalizeToolResult(res);

    // Publish only checked results; preserve safe attachment envelopes.
    if (agent.onToolEnd) {
      try {
        agent.onToolEnd(toolName, res);
      } catch {
        // ignore
      }
    }
    // Trigger post-tool hook
    agent.hookManager.triggerPostTool(originalTool.name, resStr);

    // Persist checkpoint to disk after each tool (do not mutate in-memory context mid-turn).
    if (agent.config.persistHistory) {
      try {
        const state = await agent.graph.getState(graphConfig(agent));
        if (state?.values?.messages) {
          const sanitized = sanitizeMessageHistory(state.values.messages);
          if (agent.storageProvider?.sessions) {
            await agent.storageProvider.sessions.save(agent.sessionName, sanitized);
          } else {
            agent.sessionStore.save(agent.sessionName, sanitized);
          }
        }
      } catch {
        // ignore checkpoint read failures
      }
    }

    // If the tool is an edit tool, trigger post-edit hook
    if (EDIT_TOOLS.includes(originalTool.name as (typeof EDIT_TOOLS)[number])) {
      agent.hookManager.triggerPostEdit(args.path || '');
    }
    return res;
  };
  // Alias the call method to invoke
  wrapped.call = wrapped.invoke;
  return wrapped;
}

/** DataHub receives only built-in capabilities, including after extension reloads. */
export function getAgentTools(agent: AgentRuntime) {
  if (isIntegrationConfig(agent.config)) {
    return filterTools(
      [...getAllTools(INTEGRATION_TOOLS), ...agent.mcpTools],
      agent.config.allowedTools,
      agent.config.disallowedTools
    ).filter((tool) =>
      integrationToolAllowed(
        agent.config,
        tool.name,
        agent.mcpTools.map((connector) => connector.name)
      )
    );
  }
  if (agent.role === 'finance' || agent.agentMode === 'finance')
    return filterTools(
      [...FINANCE_TOOLS, ...getAllTools(['ask_multiple_choice'])],
      agent.config.allowedTools,
      agent.config.disallowedTools
    );
  const desktopBlocked =
    !agent.config.desktopControlEnabled ||
    (agent.role !== 'coding' && agent.role !== 'cowork' && agent.agentMode !== 'build' && agent.agentMode !== 'cowork')
      ? DESKTOP_CONTROL_TOOL_NAMES
      : [];
  const effectiveDisallowed = [...(agent.config.disallowedTools ?? []), ...desktopBlocked];
  const nativeComputerTool =
    desktopBlocked.length === 0 && agent.config.desktopControlAdapter === 'native'
      ? createScopedNativeComputerUseTool(
          agent.config.model,
          agent.config.desktopControlAdapter,
          agent.sessionName
        )
      : null;
  const desktopExtra = nativeComputerTool ? [nativeComputerTool] : [];

  if (agent.role === 'cowork' || agent.agentMode === 'cowork') {
    return filterTools(
      [
        ...getAllTools(agent.config.allowedTools, effectiveDisallowed),
        ...desktopExtra,
        ...agent.extraTools,
        ...agent.mcpTools,
      ],
      agent.config.allowedTools,
      effectiveDisallowed
    );
  }
  return agent.role === 'datahub' || agent.agentMode === 'datahub'
    ? filterTools(
        [...DATAHUB_TOOLS, ...getAllTools(['web_search', 'read_url', 'ask_multiple_choice'])],
        agent.config.allowedTools,
        effectiveDisallowed
      )
    : [
        ...getAllTools(agent.config.allowedTools, effectiveDisallowed),
        ...desktopExtra,
        ...agent.extraTools,
        ...agent.mcpTools,
      ];
}

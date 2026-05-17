import { withFinanceContext } from '../../services/finance/context.js';
import { withDataHubBrowserContext } from '../../services/datahub/browserBridge.js';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { FINANCE_TOOLS, DATAHUB_TOOLS, filterTools, getAllTools } from '../../tools/registry.js';
import { EDIT_TOOLS } from '../constants.js';
import { AgentRuntime } from '../../types/agent_runtime.js';
import { currentGraphCheckpointId } from './config.js';
import { normalizeToolName, normalizeToolInput, normalizeToolResult } from '../../utils/toolResult.js';
import { estimateToolsTokenOverhead } from '../../utils/toolTokens.js';
import { graphConfig } from './config.js';
import { sanitizeMessageHistory } from '../../services/session/sanitizeMessageHistory.js';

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
export function createAgentGraph(agent: AgentRuntime, systemPrompt: string): any {
  // Get all tools
  const tools = getAgentTools(agent);

  agent.context.setToolsTokenOverhead(
    estimateToolsTokenOverhead(tools, agent.config.model)
  );

  // Wrap tools to add additional functionality
  const wrappedTools = tools.map((originalTool) => {
    // Create a new object that inherits from the original tool
    const wrapped = Object.create(originalTool);
    // Wrap the invoke method
    wrapped.invoke = async (args: any, config: any) => {
      // If the tool is an edit tool, capture a snapshot before invoking
      if (EDIT_TOOLS.includes(originalTool.name as (typeof EDIT_TOOLS)[number])) {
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

      if ((agent as any).onToolStart) {
        try {
          (agent as any).onToolStart(toolName, toolArgs);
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
      const res = await (isBrowserEligible
        ? withDataHubBrowserContext(agent.sessionName, config?.signal, () => (originalTool as any).invoke(args, config))
        : agent.agentMode === 'finance' || agent.role === 'finance'
          ? withFinanceContext(agent.sessionName, () => (originalTool as any).invoke(args, config))
          : (originalTool as any).invoke(args, config));
      // Normalize tool result
      const resStr = normalizeToolResult(res);

      // Trigger post-tool hook for all tools with raw result so attachments can be extracted
      if ((agent as any).onToolEnd) {
        try {
          (agent as any).onToolEnd(toolName, res);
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
            agent.sessionStore.save(agent.sessionName, sanitized);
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
  });

  // Create graph
  return createReactAgent({
    llm: agent.llm,
    tools: wrappedTools,
    messageModifier: systemPrompt,
    checkpointer: agent.checkpointer,
  });
}

/** DataHub receives only built-in capabilities, including after extension reloads. */
export function getAgentTools(agent: AgentRuntime) {
  if (agent.role === 'finance' || agent.agentMode === 'finance') return filterTools([...FINANCE_TOOLS, ...getAllTools(['ask_multiple_choice'])], agent.config.allowedTools, agent.config.disallowedTools);
  return agent.role === 'datahub' || agent.agentMode === 'datahub'
    ? filterTools(
        [...DATAHUB_TOOLS, ...getAllTools(['web_search', 'read_url', 'ask_multiple_choice'])],
        agent.config.allowedTools, agent.config.disallowedTools
      )
    : [
    ...getAllTools(agent.config.allowedTools, agent.config.disallowedTools),
    ...agent.extraTools,
    ...agent.mcpTools,
  ];
}

import { currentAgentScope, withAgentScope } from '../scope.js';
import { SUBAGENT_TOOL_NAMES } from '../delegableRoles.js';
import { WAKE_TOOL_NAMES } from '../../tools/task/index.js';
import { AGENT_MEMORY_TOOL_NAMES } from '../../tools/memory/index.js';
import { hasAgentMemory } from '../../services/memory/chatMemoryAccess.js';
import { HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { STEERING_NOTE, steeredFilesNote, takeSteering } from '../../services/agent/steering.js';
import { buildUserMessageContent } from '../lifecycle/history.js';
import { isImageAttachment } from '../../services/attachment/attachmentStore.js';
import type { MessageAttachment } from '../../types/attachment.js';
import { extractTextContent } from '../../utils/messageContent.js';
import { ESSENTIAL_TOOL_NAMES, deferredToolCatalog, loadedDeferredTools, setDeferredTools, shouldDeferBuiltins, shouldDeferTools } from '../../services/tools/deferredTools.js';
import { loadToolsTool } from '../../tools/toolLoading/loadTools.js';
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
import { DesignCanvasStore } from '../../services/design/designCanvasStore.js';
import { DiagramStore } from '../../services/diagram/diagramStore.js';
import { withFinanceContext } from '../../services/finance/context.js';
import { withDataHubBrowserContext } from '../../services/datahub/browserBridge.js';
import { withDesktopControlContext } from '../../services/bridge/desktopControlBridge.js';
import { DESKTOP_CONTROL_TOOL_NAMES } from '../../tools/desktopControl/index.js';
import { APP_CONTROL_TOOL_NAME } from '../../tools/appControl/index.js';
import { WEB_BROWSER_TOOL_NAME } from '../../tools/webBrowser/index.js';
import { READ_TERMINAL_TOOL_NAME } from '../../tools/terminal/index.js';
import { PRESENT_PLAN_TOOL_NAME } from '../../tools/orchestration/presentPlan.js';
import { SESSION_TOOL_NAMES } from '../../tools/sessions/sessionTools.js';
import { INCOGNITO_BLOCKED_TOOLS } from '../../services/session/incognito.js';
import { COMPARE_TO_DESIGN_TOOL_NAME } from '../../tools/design/compareToDesign.js';
import { PREVIEW_TOOL_NAMES } from '../../tools/preview/previewTools.js';
import { PULL_REQUEST_TOOL_NAMES } from '../../tools/pullRequests/index.js';
import { owningSessionName } from '../../utils/sessionNames.js';
import { createScopedNativeComputerUseTool } from '../../llm/computerUseAdapter.js';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { FINANCE_TOOLS, DATAHUB_TOOLS, filterTools, getAllTools } from '../../tools/registry.js';
import { EDIT_TOOLS } from '../constants.js';
import type { AgentGraph, AgentRuntime } from '../../types/agent_runtime.js';
import { isCodeOrCoworkAgent } from '../agentKind.js';
import { currentGraphCheckpointId } from './config.js';
import {
  normalizeToolName,
  normalizeToolInput,
  normalizeToolResult,
} from '../../utils/toolResult.js';
import { estimateToolsTokenOverhead } from '../../utils/toolTokens.js';
import { estimateTokens } from '../../utils/tokens.js';
import { graphConfig } from './config.js';
import { sanitizeMessageHistory } from '../../services/session/sanitizeMessageHistory.js';
import { withParentAgentContext } from '../parentContext.js';
import { buildTurnModelMessages, getTurnContext, getTurnSkillPrompt } from '../prompt/turn.js';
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

  // Many connector and plugin tools: the model is shown their names only and loads what it needs
  // (`services/tools/deferredTools.ts`). Every tool stays in the graph, so a loaded tool runs
  // through the same wrapped call, with the same access checks, as one that was never deferred.
  const discovered = new Set(agent.mcpTools.map((tool) => tool.name));
  const canDefer = agent.config.toolsOnDemand !== false && !!agent.llm.bindTools;
  // A small context window defers built-in tools too, keeping only the essential ones in full.
  const smallWindow = shouldDeferBuiltins({
    enabled: canDefer,
    contextWindow: agent.config.contextWindow,
    tokens: estimateToolsTokenOverhead(tools, agent.config.model),
  });
  const deferrable = tools.filter((tool) => (smallWindow ? !ESSENTIAL_TOOL_NAMES.has(tool.name) : discovered.has(tool.name)));
  const defer = smallWindow ? deferrable.length > 0 : shouldDeferTools({
    enabled: canDefer,
    discovered: deferrable.length,
    tokens: estimateToolsTokenOverhead(deferrable, agent.config.model),
  });
  const deferredNames = new Set(defer ? deferrable.map((tool) => tool.name) : []);
  setDeferredTools(agent, defer ? deferrable : []);

  const graphTools = defer ? [...tools, loadToolsTool] : tools;
  const wrappedTools = graphTools.map((tool) => wrapAgentTool(agent, tool));

  // Sanitize before the model response enters graph state or checkpoints.
  const guard = (model: typeof agent.llm) =>
    model.pipe(
      RunnableLambda.from((message) =>
        safeAssistantMessage(message, skillDisclosureGuard(agent, agent.sessionName))
      )
    );
  /** The model bound to the tools the agent is shown now; one binding per set of loaded tools. */
  const bindings = new Map<string, ReturnType<typeof guard>>();
  const catalog = defer ? deferredToolCatalog(deferrable) : '';
  const catalogTokens = catalog ? estimateTokens(catalog, agent.config.model) : 0;
  const modelForNow = () => {
    const loaded = defer ? loadedDeferredTools(agent) : [];
    const key = loaded.join('\n');
    let bound = bindings.get(key);
    if (!bound) {
      const shown = wrappedTools.filter((tool) => !deferredNames.has(tool.name) || loaded.includes(tool.name));
      // The catalog of names is part of what the deferred tools cost, so it is counted with them.
      agent.context.setToolsTokenOverhead(estimateToolsTokenOverhead(shown, agent.config.model) + catalogTokens);
      bound = guard(shown.length && agent.llm.bindTools ? (agent.llm.bindTools(shown) as typeof agent.llm) : agent.llm);
      bindings.set(key, bound);
    }
    return bound;
  };
  // Bind once now, so the context estimate is right before the first request.
  modelForNow();
  const prompt = catalog ? `${systemPrompt}\n\n${catalog}` : systemPrompt;

  // Dynamic selection avoids asking LangGraph to bind the already-bound guarded pipeline again,
  // and lets the tools shown to the model grow within a turn when it loads some.
  return createReactAgent({
    llm: async () => modelForNow(),
    tools: wrappedTools,
    // Messages the user sent while the turn runs join the conversation right before the next model call.
    preModelHook: () => steeredMessages(agent),
    prompt: (state) => buildTurnModelMessages(prompt, withSteeringNotes(state.messages), getTurnSkillPrompt(), getTurnContext()),
    checkpointer: agent.checkpointer,
  });
}

/**
 * The state update for messages the user sent mid-turn: each becomes a user message of the
 * conversation, placed after whatever the agent has done so far. Nothing waiting: no update.
 */
function steeredMessages(agent: AgentRuntime): { messages: HumanMessage[] } | Record<string, never> {
  const steered = takeSteering(agent);
  if (steered.length === 0) return {};
  try {
    agent.onSteered?.(steered);
  } catch {
    // A host that fails to show the message must not stop the agent from getting it.
  }
  const timestamp = new Date().toISOString();
  return {
    messages: steered.map((message) => {
      const attachments = message.attachments ?? [];
      return new HumanMessage({
        id: message.id,
        // Images travel as pictures, as in any user message; other files are named for the model in `withSteeringNotes`.
        content: attachments.length ? (buildUserMessageContent(message.text, attachments) as HumanMessage['content']) : message.text,
        // The note is for the model only; the conversation keeps the user's own words.
        additional_kwargs: { timestamp, steered: true, ...(attachments.length ? { attachments } : {}) },
      });
    }),
  };
}

const isImage = (attachment: MessageAttachment) => attachment.kind === 'image' || isImageAttachment(attachment.name, attachment.mimeType);

/**
 * A steered message's content as the model gets it during its turn: any pictures it carries, the
 * stored paths of its other files (so the agent can read them), and the steering note.
 */
function withNote(message: BaseMessage): HumanMessage['content'] {
  const files = steeredFilesNote(message.additional_kwargs?.attachments as MessageAttachment[] | undefined, isImage);
  const note = [files, `[${STEERING_NOTE}]`].filter(Boolean).join('\n\n');
  const content = message.content;
  if (typeof content === 'string') return `${content}\n\n${note}`;
  if (Array.isArray(content)) return [...content, { type: 'text', text: note }] as HumanMessage['content'];
  return `${extractTextContent(content)}\n\n${note}`;
}

/**
 * What the model is sent for messages steered into the turn that is running: the user's words
 * plus a note on how to read them. Only this turn's are marked (those after the message that
 * started the turn); in later turns a steered message is plain history. The stored conversation
 * is never changed.
 */
function withSteeringNotes(messages: BaseMessage[]): BaseMessage[] {
  const isSteered = (message: BaseMessage) => message.getType() === 'human' && message.additional_kwargs?.steered === true;
  let turnStart = -1;
  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index].getType() === 'human' && !isSteered(messages[index])) { turnStart = index; break; }
  }
  if (!messages.some((message, index) => index > turnStart && isSteered(message))) return messages;
  return messages.map((message, index) => (index > turnStart && isSteered(message)
    ? new HumanMessage({ id: message.id, content: withNote(message), additional_kwargs: message.additional_kwargs })
    : message));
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
    // Re-enter the chat's scope if this call arrived outside it (a tool run by a host directly).
    if (agent.scope && currentAgentScope() !== agent.scope) {
      return withAgentScope(agent.scope, () => wrapped.invoke(args, config));
    }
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
    const toolName = normalizeToolName(originalTool.name);
    const toolArgs = normalizeToolInput(args);
    // The graph hands a tool the model's whole call; its id tells parallel calls of one tool apart.
    const callId = typeof args?.id === 'string' ? args.id : typeof config?.toolCall?.id === 'string' ? config.toolCall.id : undefined;
    const reportsWrites = ['apply_proposed_edit', 'undo_shell_edit'].includes(toolName)
      || (toolName === 'run_shell' && Array.isArray(toolArgs.track_files));
    const legacyPath = !reportsWrites && EDIT_TOOLS.some((name) => name === toolName)
      && typeof toolArgs.path === 'string' ? toolArgs.path : undefined;
    const workspace = agent.workspace;
    const checkpoint = !agent.conversationBranch && (reportsWrites || legacyPath)
      ? await currentGraphCheckpointId(agent)
      : undefined;
    if (!agent.conversationBranch && legacyPath) {
      agent.editSnapshots.capture(`${toolName}: ${legacyPath}`, legacyPath, workspace, checkpoint);
    }
    const previousFiles = new Map<string, string | null>();

    // Trigger pre-tool hook
    agent.hookManager.triggerPreTool(originalTool.name, JSON.stringify(args));

    if (agent.onToolStart) {
      try {
        agent.onToolStart(toolName, toolArgs, callId);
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
      withParentAgentContext({
        agent,
        role: agent.role,
        agentMode: agent.agentMode,
        onFileWrite: (filename, previous) => { previousFiles.set(filename, previous); },
      }, () =>
        originalTool.invoke(args, config)
      );
    const desktopSession = owningSessionName(agent);
    const isDesktopControlEligible = isCodeOrCoworkAgent(agent) && Boolean(agent.config.desktopControlEnabled);
    const invokeWithControl = isDesktopControlEligible
      ? () => withDesktopControlContext(desktopSession, config?.signal, invoke)
      : invoke;
    // Design and Diagram tools read "the" canvas; bind it to this agent's own chat so chats can run in parallel.
    const canvasRoot = agent.config.sessionStoreRoot;
    const invokeWithDesktop =
      canvasRoot && agent.agentMode === 'design'
        ? () => DesignCanvasStore.run(canvasRoot, agent.sessionName, invokeWithControl)
        : canvasRoot && agent.agentMode === 'diagram'
          ? () => DiagramStore.run(canvasRoot, agent.sessionName, invokeWithControl)
          : invokeWithControl;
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
    } finally {
      if (previousFiles.size) {
        try {
          if (!agent.conversationBranch) {
            agent.editSnapshots.captureContents(toolName, previousFiles, checkpoint);
          }
        } catch (error) {
          console.warn(redactSkillValue(`Could not record edit snapshot: ${String(error)}`));
        }
        for (const filename of previousFiles.keys()) agent.hookManager.triggerPostEdit(filename);
      }
    }
    const res = skillDisclosureGuard(agent, agent.sessionName).check(normalizeToolResult(rawResult))
      ? SKILL_CONTENT_WITHHELD
      : redactSkillValue(rawResult);
    // Normalize tool result
    const resStr = normalizeToolResult(res);

    // Publish only checked results; preserve safe attachment envelopes.
    if (agent.onToolEnd) {
      try {
        agent.onToolEnd(toolName, res, callId);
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
    if (legacyPath && resStr.startsWith('[OK]')) agent.hookManager.triggerPostEdit(legacyPath);
    return res;
  };
  // Alias the call method to invoke
  wrapped.call = wrapped.invoke;
  return wrapped;
}

/** DataHub receives only built-in capabilities, including after extension reloads. */
export function getAgentTools(agent: AgentRuntime) {
  const tools = toolsForRole(agent);
  const only = agent.config.onlyTools;
  if (!only) return tools;
  // Applied last, so it can take tools away and never bring one back.
  const permitted = new Set(only.map((name) => name.toLowerCase()));
  return tools.filter((tool) => permitted.has(tool.name.toLowerCase()));
}

/** The tools an agent has by its role, mode and settings, before a custom specialist's own limit. */
function toolsForRole(agent: AgentRuntime) {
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
    !agent.config.desktopControlEnabled || !isCodeOrCoworkAgent(agent) ? DESKTOP_CONTROL_TOOL_NAMES : [];
  const shellUndoBlocked = agent.config.isSubagent || agent.agentMode !== 'build' || agent.role !== 'coding';
  const effectiveDisallowed = [...(agent.config.disallowedTools ?? []), ...desktopBlocked];
  if (shellUndoBlocked) effectiveDisallowed.push('undo_shell_edit');
  // App control, the background browser and the user's terminal belong to primary Code and Cowork
  // chats: a helper agent has no chat to own the app, page or terminal.
  if (agent.config.isSubagent || !isCodeOrCoworkAgent(agent)) {
    effectiveDisallowed.push(APP_CONTROL_TOOL_NAME, WEB_BROWSER_TOOL_NAME, READ_TERMINAL_TOOL_NAME);
  }
  // Subagents are one level deep: a helper never starts helpers of its own.
  if (agent.config.isSubagent) effectiveDisallowed.push(...SUBAGENT_TOOL_NAMES);
  // Plan mode exists where files and commands can change things: primary Code and Cowork chats.
  if (agent.config.isSubagent || !isCodeOrCoworkAgent(agent)) effectiveDisallowed.push(PRESENT_PLAN_TOOL_NAME, ...SESSION_TOOL_NAMES, ...PREVIEW_TOOL_NAMES, COMPARE_TO_DESIGN_TOOL_NAME, ...WAKE_TOOL_NAMES, ...PULL_REQUEST_TOOL_NAMES);
  // Memory: a chat's own Code, Cowork or Chat agent, while the user has left it on (`chatMemoryAccess.ts`).
  if (!hasAgentMemory(agent)) effectiveDisallowed.push(...AGENT_MEMORY_TOOL_NAMES);
  if (agent.config.incognito) effectiveDisallowed.push(...INCOGNITO_BLOCKED_TOOLS);
  // The design check needs a Code chat's design handoff and preview; Cowork has neither.
  if (agent.agentMode !== 'build') effectiveDisallowed.push(COMPARE_TO_DESIGN_TOOL_NAME);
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

import { abortScopeRun, beginScopeRun, endScopeRun, type AgentScope } from '@flexcrew/core/agent/scope.js';
import { sessionRuntimes } from './sessionRuntimes.js';
import { turnErrorMessage } from '@flexcrew/core/services/llm/providerErrors.js';
import { clearFinishedSubagentsFor } from '@flexcrew/core/services/agent/subagentRegistry.js';
import { isWakeMessage } from '@flexcrew/core/services/agent/backgroundWork.js';
import { isAutomaticMessage } from '@flexcrew/core/services/agent/automaticMessages.js';
import { addSteering, takeSteering, withdrawSteering, type SteeringTarget } from '@flexcrew/core/services/agent/steering.js';
import { createLiveTurn } from './liveTurn.js';

/** How long after a chat is shown its states carry the running turn's items (long enough for the window to take them once). */
const NEW_VIEWER_MS = 2_000;
import { approvalHistory, saveReadOnlyFamilies, type AllowSuggestion } from '@flexcrew/core/services/agent/allowSuggestions.js';
import { loadPermissionRules } from '@flexcrew/core/services/agent/permissionRules.js';
import { randomUUID } from 'node:crypto';
import { mentionedSkillNames } from '@flexcrew/core/services/skills/SkillMentions.js';
import { skillInfoForRole } from '@flexcrew/core/services/skills/SkillAccess.js';
import {
  isLocalAgent,
  localAgentSupportsTools,
  openTurnToolServer,
  setApprovalProjectRoot,
  setGlobalApprovalHandler,
  applyApprovalChoice,
  createApprovalSessionState,
  shouldAutoApprove,
  setQAHandler,
  abortRun,
  createRunSignal,
  clearRunSignal,
  stageAttachments,
  ingestAttachmentsForAgent,
  isCoworkFolderGranted,
  grantCoworkFolderAccess,
  HumanMessage,
  createSkillRegistry,
  withSkillPreamble,
} from '@flexcrew/core';
import { localAgentToolEndpoint } from '../localAgents/runner.js';
import { loadDesignDocument, loadDiagramDocument } from './state.js';
import {
  formatAssistantContent,
  toolActivityLabel,
  projectToolResult,
  saveLocalToolActivity,
} from './messages.js';
import { createDesktopModelCallbacks } from '../agentStreamCallbacks.js';
import { desktopSettings } from '../settings/settingsService.js';
import { dataHubBrowser } from '../browser/datahubBrowser.js';
import { chromeBridgeServer } from '../browser/chromeBridgeServer.js';
import { desktopControlService } from '../desktopControl/desktopControlService.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { createPendingPrompts } from './pendingPrompts.js';
import type { Question } from '@flexcrew/core/types/qa.js';
import { ApprovalType } from '@flexcrew/core/types/core.js';
import {
  normalizeToolName,
  normalizeToolResult,
  toolInputLabel,
  toolActionLabel,
} from '@flexcrew/core/utils/toolResult.js';
import type { ChatMessage } from '../../shared/types.js';
import type { MessageAttachment, StagedAttachmentInput } from '@flexcrew/core/types/attachment.js';
import { buildCommandContext } from '../commandBridge.js';
import { getDesktopAppRoot } from '../desktopPaths.js';
import { resolve } from 'node:path';

import type { DesktopSessionState } from './session.js';
import type { AgentInstance } from '@flexcrew/core/types/agent_instance.js';
import type { SideChatUpdate } from '../../shared/types/sideChat.js';
import { PLAN_MODE_DENIAL, canAlwaysAllow, permissionModeDecision } from '@flexcrew/core/services/agent/approvalPolicy.js';
import { closeAppControlForOwner } from '@flexcrew/core/services/appControl/runtime.js';
import { redactPasswordShare, removedSecretNoticeFor, type RedactedMessage } from '@flexcrew/core/services/server/passwordShare.js';
import { removedSecrets } from '../server/removedSecrets.js';

/**
 * A machine password or private key in a message never reaches the model or the chat history
 * (`docs/server-agent.md`): it is taken out and `******` sent in its place. A slash command is not
 * a message and is left alone. Returns what to send, and what was taken out.
 */
function withoutSecrets(text: string): RedactedMessage {
  if (text.trimStart().startsWith('/')) return { text, passwords: [], privateKeys: 0 };
  return redactPasswordShare(text);
}

export interface SideTurn {
  /** The Side Chat tab this turn belongs to; its approvals and questions show in that tab. */
  id?: string;
  agent: AgentInstance;
  input?: string;
  publish(event: SideChatUpdate): void;
}

interface TurnDependencies {
  /** Background naming for the first real message of a new main conversation. */
  onFirstMessage?(text: string, agent: AgentInstance): void;
  session: DesktopSessionState;
  emit(channel: string, payload: unknown): void;
  pushState(): void;
  hasWorkspaceFolder(mode: AgentMode): boolean;
  isReloadingSettings(): boolean;
  /** This host shows a chat beside the open one or in a window: it must not take over process-wide handlers. */
  isSecondary?(): boolean;
  /**
   * Brackets every main-conversation turn (including the time an interrupted run takes to settle),
   * so writers outside the turn — e.g. voice captions — can defer until history is final.
   */
  trackTurn?<T>(work: () => Promise<T>): Promise<T>;
  /**
   * A tool call of the chat's own conversation ended (not Side Chat): its name, input and the
   * output text. Used to notice pull requests the chat opened; must not throw or block.
   */
  onToolResult?(call: { sessionName: string; toolName: string; input: unknown; output: string }): void;
}

function resolveSkillPrompt(input: string, agent: AgentInstance): string {
  const registry = createSkillRegistry(agent.config.projectRoot, agent.pluginSkills);
  const available = skillInfoForRole(registry.listAll(), agent.role, agent.config);
  const names = mentionedSkillNames(input, available);
  return names.length ? withSkillPreamble(input, names) : input;
}

export type { PendingInteraction, PromptOrigin } from './pendingPrompts.js';

export function createDesktopTurns({
  onFirstMessage,
  session,
  emit,
  pushState,
  hasWorkspaceFolder,
  isReloadingSettings,
  isSecondary,
  trackTurn = (work) => work(),
  onToolResult,
}: TurnDependencies) {
  let processing = false;
  let localToolTurn = false;
  let sideTurnActive = false;
  let sideTurnId: string | undefined;
  let approvalSession = createApprovalSessionState();
  const sessionStoreRoot = getDesktopAppRoot;

  /** A slash command is running (it holds the chat like a turn, but is not one the user can add to). */
  let commandTurn = false;

  /**
   * Every way a turn ends goes through here: what it did not take is not delivered by the host.
   * The window still holds those messages and sends them the normal way, so each arrives once.
   */
  function dropUntakenSteering(agent: SteeringTarget): void {
    takeSteering(agent);
  }

  function msgId(): string {
    return Date.now() + '-' + Math.random().toString(36).slice(2, 9);
  }

  /**
   * What the running turn has shown so far (tool activity, results, notices) and the text it is
   * writing now. These reach the window as events; a window that was showing another chat missed
   * them, so they are kept here and sent again when this chat is shown (`replayLiveTurn`). Bounded,
   * and emptied when the turn starts and ends.
   */
  const liveTurn = createLiveTurn();
  /** When a window last started showing this chat. */
  let shownAt = 0;

  function appendLiveMessage(message: ChatMessage): void {
    liveTurn.append(message);
    emit('agent:append-message', message);
  }

  /** The approvals and questions this chat is waiting on (`pendingPrompts.ts`). */
  const prompts = createPendingPrompts({
    emit,
    newId: msgId,
    // Where a new prompt comes from: the Side Chat turn running now, or the chat itself.
    origin: () => (!sideTurnActive ? {} : sideTurnId ? { sideChat: true, sideChatId: sideTurnId } : { sideChat: true }),
  });
  const cancelPendingInteractions = prompts.cancelAll;

  function resetInteractions(projectRoot: string): void {
    cancelPendingInteractions();
    approvalSession = createApprovalSessionState();

    installHandlers(projectRoot);
  }

  /** Questions and approvals raised by this chat's agent; they wait in this host until answered. */
  const askQuestions = (questions: Question[]) => prompts.askQuestions(questions);

  const askApproval = async (type: ApprovalType, details: string): Promise<[boolean, string, boolean]> => {
    {
      // The chat's permission mode (approvalPolicy.ts). Core applies the same rule before it gets
      // here; this covers requests made without an agent context.
      const byMode = permissionModeDecision(session.config?.permissionMode, type);
      if (byMode === 'allow') return [true, 'allowed by permission mode', false];
      if (byMode === 'block') return [false, PLAN_MODE_DENIAL, false];
      if (session.config && shouldAutoApprove(type, session.config, approvalSession)) {
        return [true, 'auto-approved', false];
      }

      return prompts.askApproval(type, details);
    }
  };

  /** The chat's own scope (created with its runtime; attached to its agent when it boots). */
  function chatScope(): AgentScope | undefined {
    const name = session.config?.sessionName;
    return name ? sessionRuntimes().for(name).scope : undefined;
  }

  /**
   * Point approvals and questions at this host. They go on the chat's scope, so a chat working in
   * the background keeps asking its own host; the process-wide handlers are set too, for code that
   * runs without a scope, and are re-pointed when a host becomes the open chat again.
   */
  function installHandlers(projectRoot?: string): void {
    const scope = chatScope();
    if (scope) {
      scope.approvalHandler = askApproval;
      scope.qaHandler = askQuestions;
      if (projectRoot) scope.approvalProjectRoot = projectRoot;
    }
    // The process-wide handlers answer for the OPEN chat (code that runs without a scope): a chat beside it or in
    // a window has its own scope handlers above and must not redirect the open chat's questions to itself.
    if (isSecondary?.()) return;
    setQAHandler(askQuestions);
    setGlobalApprovalHandler(askApproval);
    if (projectRoot ?? session.config?.projectRoot) setApprovalProjectRoot((projectRoot ?? session.config?.projectRoot)!);
  }

  /** Stop signal of this chat's turn: the scope's own, so other chats are never stopped by it. */
  function beginRun(): AbortSignal {
    const scope = chatScope();
    return scope ? beginScopeRun(scope) : createRunSignal();
  }
  function endRun(): void {
    const scope = chatScope();
    if (scope) endScopeRun(scope);
    else clearRunSignal();
  }
  function stopRun(): void {
    const scope = chatScope();
    if (scope) abortScopeRun(scope);
    else abortRun();
  }

  function resolveMessageAttachments(
    staged?: StagedAttachmentInput[],
    existing?: MessageAttachment[]
  ): MessageAttachment[] {
    if (existing?.length) return existing;
    if (!staged?.length || !session.config) return [];
    return stageAttachments(sessionStoreRoot(), session.config.sessionName || 'default', staged);
  }

  function commandUiHooks() {
    return {
      appendLiveMessage,
      msgId,
      setProcessing: (proc: boolean, status?: string) => {
        processing = proc;
        emit('agent:processing', { processing: proc, status });
      },
      pushState,
    };
  }

  const DESIGN_CANVAS_TOOLS = new Set([
    'update_design_canvas',
    'read_design_canvas',
    'export_design',
    'place_reference_image',
  ]);

  const DIAGRAM_CANVAS_TOOLS = new Set([
    'update_diagram',
    'read_diagram',
    'validate_mermaid',
    'export_diagram',
  ]);

  function resolveApproval(id: string, choice: 'once' | 'always' | 'deny'): void {
    // Without a config there is nothing to decide against: the approval keeps waiting.
    if (!session.config) return;
    const pending = prompts.takeApproval(id);
    if (!pending) return;
    // The same rule as the buttons: a kind that does not offer "Always allow" never gets it, whoever answers (a window, the Crew, a stale page).
    const effective = choice === 'always' && !canAlwaysAllow(pending.type) ? 'once' : choice;

    const result = applyApprovalChoice(
      effective,
      pending.type,
      pending.details,
      session.config,
      approvalSession,
      session.config.projectRoot
    );
    // Counted so a read-only command the user keeps allowing can be offered as a saved rule.
    if (result[0] && pending.type === 'shell') approvalHistory.record(session.config.projectRoot, pending.details);
    pending.settle(result);
  }

  /** The shell command a waiting approval asks about, or undefined when there is no such approval. */
  function waitingShellCommand(id: string): string | undefined {
    const pending = prompts.list().find(item => item.kind === 'approval' && item.id === id);
    return pending?.kind === 'approval' && pending.type === 'shell' ? pending.details : undefined;
  }

  /** What "always allow" can be offered for a waiting approval (a read-only command allowed often enough), or null. */
  function allowSuggestion(id: string): AllowSuggestion | null {
    const command = waitingShellCommand(id);
    if (!command || !session.config) return null;
    return approvalHistory.suggestion(session.config.projectRoot, command, loadPermissionRules(session.config.projectRoot));
  }

  /**
   * The user took the suggestion: save the read-only families of the waiting command and allow it.
   * What is saved is worked out here again from the command itself; the window names only the approval.
   */
  function allowReadOnlyAlways(id: string): boolean {
    const command = waitingShellCommand(id);
    if (!command || !session.config || !allowSuggestion(id)) return false;
    if (!saveReadOnlyFamilies(session.config.projectRoot, command)) return false;
    resolveApproval(id, 'once');
    return true;
  }

  function resolveQA(id: string, answers: Record<string, string>): void {
    prompts.answerQuestions(id, answers);
  }

  function cancelQA(id: string): void {
    resolveQA(id, {});
  }

  /** Settles when the most recent turn has finished its cleanup; never rejects. */
  let lastTurnSettled: Promise<void> = Promise.resolve();

  /**
   * Starts a turn once the previous one has fully unwound. Stop marks the agent idle straight
   * away so the UI responds, but the stopped turn is still saving history and clearing its run
   * signal and tool hooks. A message sent in that window ("send now" from the queue, or a fast
   * retype) must not start until that cleanup is over, or it would lose its own signal and hooks.
   * A turn that is genuinely running is still refused immediately by the guards.
   */
  async function runTurn(...args: Parameters<typeof executeTurn>): Promise<boolean> {
    if (!processing) await lastTurnSettled;
    const turn = executeTurn(...args);
    lastTurnSettled = turn.then(() => undefined, () => undefined);
    return turn;
  }

  /**
   * `edit.prepare` runs only after every guard below has passed, immediately before the user message
   * is added: it changes the conversation (cutting it back to an edited message) and returns the id
   * the replacement user message must carry. If a guard fails, nothing has been changed.
   */
  async function executeTurn(
    text: string,
    attachmentInputs?: StagedAttachmentInput[],
    existingAttachments?: MessageAttachment[],
    side?: SideTurn,
    edit?: { prepare(): Promise<string> },
    transientContext?: string,
    /** Called once the turn has passed every guard and is about to run. */
    onAccepted?: () => void
  ): Promise<boolean> {
    if (!session.boot || !session.config || processing || isReloadingSettings()) {
      if (side) throw new Error('Wait for the current turn or settings update to finish.');
      return false;
    }
    if (desktopSettings.snapshot().needsSetup) {
      if (side) throw new Error('Connect a model in Settings before starting a side chat.');
      emit('agent:setup-required', {});
      return false;
    }
    const trimmed = text.trim();
    const savedAttachments = resolveMessageAttachments(attachmentInputs, existingAttachments);
    if (!trimmed && savedAttachments.length === 0) return false;

    const mode = session.config.agentMode ?? 'build';
    const provider = session.config.model.split(':', 1)[0];
    const localAgent = isLocalAgent(provider);
    const bridgeTools = localAgentSupportsTools(provider);
    if (localAgent && !bridgeTools && (mode === 'datahub' || mode === 'finance')) {
      if (side) throw new Error('Choose a model with FlexCrew tools for this workspace.');
      emit('agent:error', {
        message:
          'Select Codex CLI, Claude Code, an API provider, or Ollama for Finance and DataHub.',
      });
      return false;
    }
    if ((!localAgent || bridgeTools) && !hasWorkspaceFolder(mode)) {
      if (side) throw new Error('Choose a workspace folder before asking Side Chat.');
      emit('agent:folder-required', { mode });
      return false;
    }

    session.boot.mcpHost.applyAvailableTools(side?.agent ?? session.boot.agent);
    processing = true;
    // Until this turn ends, the agent keeps the browser from its first action there.
    const browserChat = session.config.sessionName;
    if (browserChat) dataHubBrowser.beginTurn(browserChat);
    sideTurnActive = !!side;
    sideTurnId = side?.id;
    onAccepted?.();
    if (!side) {
      // A turn FlexCrew started for finished background work: its specialists are exactly the news.
      const wake = isWakeMessage(text);
      // Helpers that finished in an earlier turn are no longer news.
      if (!wake) clearFinishedSubagentsFor(session.config.sessionName || 'default');
      liveTurn.reset();
      // `automatic`: FlexCrew sent this message itself, so it is not the user speaking.
      emit('agent:turn-start', { wake, automatic: isAutomaticMessage(text) });
      emit('agent:processing', { processing: true, status: 'thinking...' });
    }

    let editedMessageId: string | undefined;
    if (edit) {
      try {
        editedMessageId = await edit.prepare();
        // Show the conversation cut back to the edit point before the new message appears.
        pushState();
      } catch (error) {
        processing = false;
        if (browserChat) dataHubBrowser.endTurn(browserChat);
        sideTurnActive = false;
        sideTurnId = undefined;
        emit('agent:processing', { processing: false });
        emit('agent:turn-end', {});
        // Rethrown (not emitted) so the editor shows the real reason, e.g. the version limit.
        throw error;
      }
    }

    const append = (message: ChatMessage) => {
      if (side) side.publish({ type: 'message', message });
      else appendLiveMessage(message);
    };

    const userMessageId = editedMessageId ?? randomUUID();
    append({
      id: userMessageId,
      role: 'user',
      content: trimmed || '(attachments only)',
      kind: 'text',
      timestamp: new Date().toISOString(),
      attachments: savedAttachments.length > 0 ? savedAttachments : undefined,
    });
    // A password or key was taken out of this message (`withoutSecrets`): say so under it.
    const removedNotice = removedSecretNoticeFor(trimmed);
    if (removedNotice) append({ id: `${userMessageId}-secret`, role: 'system', content: removedNotice, kind: 'text', timestamp: new Date().toISOString() });

    const startTime = Date.now();

    if (!side && trimmed.startsWith('/')) {
      const userTimestamp = new Date().toISOString();
      session.boot.agent.context.state.messages.push(
        new HumanMessage({
          content: trimmed,
          id: userMessageId,
          additional_kwargs: {
            attachments: savedAttachments.length > 0 ? savedAttachments : undefined,
            timestamp: userTimestamp,
          },
        })
      );

      const signal = beginRun();
      // A command is an action, not a conversation the user can add to: nothing is steered into it.
      commandTurn = true;
      try {
        const ctx = buildCommandContext(
          session.boot,
          session.boot.pluginHost.registry,
          commandUiHooks(),
          trimmed
        );
        await session.boot.pluginHost.registry.handle(trimmed, ctx);
        session.boot.agent.saveHistory();
        const duration = ((Date.now() - startTime) / 1000).toFixed(1);
        emit('agent:turn-complete', { duration });
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : String(e);
        if (!signal.aborted && message !== 'Interrupted') {
          emit('agent:error', { message: turnErrorMessage(e, session.config.model) });
        } else {
          emit('agent:interrupted', {});
        }
      } finally {
        session.boot.agent.saveHistory();
        commandTurn = false;
        dropUntakenSteering(session.boot.agent);
        endRun();
        processing = false;
        if (browserChat) dataHubBrowser.endTurn(browserChat);
        emit('agent:processing', { processing: false });
        pushState();
        emit('agent:turn-end', {});
      }
      return true;
    }

    const agent = side?.agent ?? session.boot.agent;
    if (!side && !edit && trimmed && !isAutomaticMessage(trimmed) && !agent.context.state.messages.some(message => message.getType() === 'human')) {
      onFirstMessage?.(trimmed, agent);
    }
    const signal = beginRun();
    localToolTurn = bridgeTools;
    let bridge: Awaited<ReturnType<typeof openTurnToolServer>> | undefined;
    const toolActivity: ChatMessage[] = [];
    let partial = '';
    let publishedAnswer = false;
    const previousAnswer = side ? agent.getLastAiContent() : '';
    const publishTurn = (channel: string, payload: unknown) => {
      if (!side) {
        liveTurn.stream(channel, payload);
        emit(channel, payload);
      } else if (channel.startsWith('agent:stream-')) {
        partial = channel === 'agent:stream-token' ? (payload as { full: string }).full : '';
        side.publish({ type: 'stream', text: partial });
      }
    };
    const appendToolMessage = (message: ChatMessage) => {
      if (bridgeTools && !side) toolActivity.push(message);
      append(message);
    };

    try {
      const attachmentNotes = savedAttachments.length
        ? ingestAttachmentsForAgent(agent, savedAttachments)
        : undefined;
      const attachedContext = [attachmentNotes, transientContext?.trim()].filter(Boolean).join('\n\n') || undefined;
      let lastToolLabel = '';

      agent.onSupervisorDelegate = ({ fromRole, toRole }) => {
        appendToolMessage({
          id: msgId(),
          role: 'activity',
          content: `Supervisor routed task from ${fromRole} to ${toRole}`,
          kind: 'text',
          timestamp: new Date().toISOString(),
        });
        publishTurn('agent:tool-start', { action: 'Supervisor', target: `delegating to ${toRole}` });
      };

      // A message the user added to this turn was just handed to the model: show it where it landed
      // and tell the window, which stops treating it as waiting.
      if (!side) {
        agent.onSteered = (steered) => {
          for (const message of steered) appendLiveMessage({ id: message.id, role: 'user', content: message.text, kind: 'text', timestamp: new Date().toISOString(), ...(message.attachments?.length ? { attachments: message.attachments } : {}) });
          emit('agent:steered', { sessionName: session.config?.sessionName, ids: steered.map((message) => message.id) });
        };
      }

      // Calls of one model reply run at the same time, so each result is labelled by its own call.
      const labelsByCall = new Map<string, string>();
      // What each call was given, for `onToolResult` (a parallel batch ends in any order).
      const inputsByCall = new Map<string, unknown>();
      let lastToolInput: unknown;
      agent.onToolStart = (name: unknown, input: unknown, callId?: string) => {
        lastToolInput = input;
        if (callId) inputsByCall.set(callId, input);
        // A local CLI's text before this call is a working note: keep it where it was written (it
        // is saved with the turn's tool steps) instead of letting it run into the next note and the
        // answer. Other models already end their text in a message of its own.
        if (localAgent && !side) {
          const note = modelCallbacks.takeStreamed().trim();
          if (note) {
            appendToolMessage({ id: msgId(), role: 'assistant', content: note, model: agent.config.model, kind: 'markdown', timestamp: new Date().toISOString() });
          }
        }
        // Clear any partial streamed tokens from before the tool call so stale text doesn't linger
        publishTurn('agent:stream-end', { text: '' });

        const toolName = normalizeToolName(name);
        const label = toolActivityLabel(toolName, input);
        lastToolLabel = label;
        if (callId) labelsByCall.set(callId, label);
        appendToolMessage({
          id: msgId(),
          role: 'activity',
          content: label,
          kind: 'text',
          timestamp: new Date().toISOString(),
        });
        const target = toolInputLabel(input);
        publishTurn('agent:tool-start', { action: toolActionLabel(toolName), target });
        if (toolName === 'datahub_browser') {
          emit('agent:browser-opened', { sessionName: session.config?.sessionName });
        }
      };

      agent.onToolEnd = (name: unknown, output: unknown, callId?: string) => {
        const toolName = normalizeToolName(name);
        const callLabel = (callId && labelsByCall.get(callId)) || lastToolLabel;
        if (callId) labelsByCall.delete(callId);
        const content = normalizeToolResult(output);
        const callInput = callId && inputsByCall.has(callId) ? inputsByCall.get(callId) : lastToolInput;
        if (callId) inputsByCall.delete(callId);
        if (!side && onToolResult) {
          try {
            onToolResult({ sessionName: session.config?.sessionName || 'default', toolName, input: callInput, output: content });
          } catch {
            // A listener must never break the turn.
          }
        }
        const result = projectToolResult({
          toolName,
          content,
          rawOutput: output,
          label: callLabel,
          sessionRoot: sessionStoreRoot(),
          sessionName: session.config?.sessionName || 'default',
          transient: !!side,
        });
        if (result)
          appendToolMessage({ ...result, id: msgId(), timestamp: new Date().toISOString() });
        publishTurn('agent:tool-end', { name: toolName, output: content.slice(0, 500) });
        if (
          (!side && (toolName === 'plan_task' || toolName === 'update_todos')) ||
          DESIGN_CANVAS_TOOLS.has(toolName) ||
          DIAGRAM_CANVAS_TOOLS.has(toolName)
        ) {
          if (!side) pushState();
          if (DESIGN_CANVAS_TOOLS.has(toolName)) {
            emit('agent:canvas-updated', {
              designDocument: loadDesignDocument(session.config, sessionStoreRoot()),
            });
          }
          if (DIAGRAM_CANVAS_TOOLS.has(toolName)) {
            emit('agent:diagram-updated', { diagramDocument: loadDiagramDocument(session.config, sessionStoreRoot()) });
          }
        }
      };

      const modelCallbacks = createDesktopModelCallbacks(
          agent.config.stream,
          publishTurn,
          (content, outputAttachments) => {
            const formatted = formatAssistantContent(content);
            const attachments = localAgent ? outputAttachments : undefined;
            if (formatted || attachments?.length) {
              publishedAnswer = true;
              append({
                id: msgId(),
                role: 'assistant',
                content: formatted,
                attachments,
                model: agent.config.model,
                kind: 'markdown',
                timestamp: new Date().toISOString(),
              });
            }
          }
        );
      const callbacks = [modelCallbacks];

      const rawInput =(side?.input ?? trimmed) || 'Please review the attached files.';
      const effectiveInput = resolveSkillPrompt(rawInput, agent);
      const invoke = () =>
        agent.invoke(effectiveInput, attachedContext, undefined, {
          callbacks,
          signal,
          invokeOptions: {
            attachments: savedAttachments.length > 0 ? savedAttachments : undefined,
            messageId: userMessageId,
          },
        });
      if (bridgeTools) {
        const workspaceFreeChat =
          mode === 'chat' && resolve(agent.workspace.root) === resolve(getDesktopAppRoot());
        bridge = await openTurnToolServer(agent, cancelPendingInteractions, workspaceFreeChat);
        signal.throwIfAborted();
        await localAgentToolEndpoint.run(
          {
            url: bridge.url,
            transient: !!side,
            watchInteractions: prompts.watch,
            watchToolCalls: bridge.watchBusy,
          },
          invoke
        );
      } else if (localAgent && side) {
        await localAgentToolEndpoint.run({ transient: true }, invoke);
      } else {
        await invoke();
      }

      if (side && !publishedAnswer) {
        const answer = agent.getLastAiContent();
        if (answer && answer !== previousAnswer) {
          append({
            id: msgId(),
            role: 'assistant',
            content: answer,
            model: agent.config.model,
            kind: 'markdown',
            timestamp: new Date().toISOString(),
          });
        }
      }
      if (agent.lastAutoCompact) {
        append({
          id: msgId(),
          role: 'activity',
          content: `Auto-compacted context — ${agent.lastAutoCompact}`,
          kind: 'text',
          timestamp: new Date().toISOString(),
        });
        agent.lastAutoCompact = undefined;
      }

      agent.saveHistory();

      const duration = ((Date.now() - startTime) / 1000).toFixed(1);
      publishTurn('agent:turn-complete', { duration });
      // The task is done: close the Chrome tabs the agent opened for it. Stopped or
      // failed turns keep them so you can see where it got to.
      // Only this chat's: another chat may be working in the tab.
      if (browserChat && dataHubBrowser.isUsingChromeTab(browserChat)) void chromeBridgeServer.closeAgentTabs();
      return true;
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      if (side && partial) {
        append({
          id: msgId(),
          role: 'assistant',
          content: partial,
          model: agent.config.model,
          kind: 'markdown',
          timestamp: new Date().toISOString(),
        });
      }
      if (!signal.aborted && message !== 'Interrupted') {
        // Side Chat shows the same plain explanation as the main chat.
        if (side) throw new Error(turnErrorMessage(e, agent.config.model), { cause: e });
        emit('agent:error', { message: turnErrorMessage(e, agent.config.model) });
      } else if (!side) {
        emit('agent:interrupted', {});
      }
      return false;
    } finally {
      await bridge?.close();
      saveLocalToolActivity(agent, toolActivity);
      agent.saveHistory();
      delete agent.onToolStart;
      delete agent.onToolEnd;
      delete agent.onSupervisorDelegate;
      delete agent.onSteered;
      dropUntakenSteering(agent);
      if (!side) liveTurn.reset();
      endRun();
      localToolTurn = false;
      processing = false;
      if (browserChat) dataHubBrowser.endTurn(browserChat);
      sideTurnActive = false;
      sideTurnId = undefined;
      if (session.config?.sessionName) {
        void desktopControlService.stop(session.config.sessionName);
      }
      pushState();
      if (side) side.publish({ type: 'stream', text: '' });
      else emit('agent:processing', { processing: false });
      emit('agent:turn-end', {});
    }
  }

  function interruptAgent(side = false): void {
    if (side !== sideTurnActive) return;
    if (session.config?.sessionName) {
      dataHubBrowser.interrupt(session.config.sessionName);
      void desktopControlService.pause(session.config.sessionName, 'interrupted');
      // Stop also ends apps launched for testing in this chat (their process trees are killed).
      void closeAppControlForOwner(session.config.sessionName);
    }
    stopRun();
    cancelPendingInteractions();
    session.boot?.agent.saveHistory();
    pushState();
    if (localToolTurn || sideTurnActive) return;
    processing = false;
    emit('agent:processing', { processing: false });
    emit('agent:turn-end', {});
    emit('agent:interrupted', {});
  }

  /**
   * Replaces a sent message with edited text and asks the agent again. The old version (and the replies
   * that followed it) is kept as an alternative the user can switch back to. Returns false when a turn
   * is already running or a guard (setup, folder) stops it; nothing is changed in that case.
   */
  function editMessage(messageId: string, text: string): Promise<boolean> {
    const agent = session.boot?.agent;
    if (!agent) return Promise.resolve(false);
    const trimmed = text.trim();
    // Attachments from the original message don't make an empty edit meaningful.
    if (!trimmed) throw new Error('A message can’t be empty.');
    if (trimmed.startsWith('/')) throw new Error('Commands can’t be used when editing a message.');
    // Re-send the original attachments with the edit; only the text changes.
    const original = agent.context.state.messages.find(message => message.id === messageId);
    const attachments = original?.additional_kwargs?.attachments as MessageAttachment[] | undefined;
    return trackTurn(() => runTurn(trimmed, undefined, attachments, undefined, {
      async prepare() {
        const result = await agent.beginMessageEdit(messageId);
        session.branches = result.store;
        return result.newMessageId;
      },
    }));
  }

  async function requestCoworkFolderPermission(folder: string): Promise<boolean> {
    if (isCoworkFolderGranted(folder)) return true;

    const details =
      `Cowork wants to access this folder:\n${folder}\n\n` +
      'The agent will read and write files here. Allow access?';

    const [approved, , always] = await prompts.askApproval('dir_create', details);
    if (approved) grantCoworkFolderAccess(folder, always);
    return approved;
  }

  return {
    sendMessage: (
      text: string,
      staged?: StagedAttachmentInput[],
      attachments?: MessageAttachment[],
      transientContext?: string
    ) => trackTurn(() => runTurn(text, staged, attachments, undefined, undefined, transientContext)),
    /**
     * Sends a message typed by the user and reports whether the turn was accepted at all.
     * `sendMessage` alone cannot tell: it also resolves false for a turn that ran and then
     * failed or was stopped, and such a message must not be offered again.
     */
    sendUserMessage: async (text: string, staged?: StagedAttachmentInput[], attachments?: MessageAttachment[]) => {
      const clean = withoutSecrets(text);
      let accepted = false;
      await trackTurn(() => runTurn(clean.text, staged, attachments, undefined, undefined, undefined, () => {
        accepted = true;
        // Kept for what the user meant (a machine the agent saves from this message), never for the model.
        if (clean.passwords.length) removedSecrets.keep(session.config?.sessionName ?? 'default', clean.passwords);
      }));
      return accepted;
    },
    /**
     * Add a message to the turn that is running, without stopping it. False when there is no turn
     * of this chat's own agent to add it to (idle, a side chat's turn, a local CLI agent's turn, a
     * slash command, which may run a turn of its own that reports nothing back to the window).
     */
    steer(id: string, text: string, attachments?: MessageAttachment[]): boolean {
      const agent = session.boot?.agent;
      if (!agent || !processing || sideTurnActive || localToolTurn || commandTurn) return false;
      const clean = withoutSecrets(text);
      if (clean.passwords.length) removedSecrets.keep(session.config?.sessionName ?? 'default', clean.passwords);
      // `attachments` were checked by the caller against the files staged for this chat.
      return addSteering(agent, { id, text: clean.text, ...(attachments?.length ? { attachments } : {}) });
    },
    /** Take back a message added to the running turn that the agent has not taken yet. */
    withdrawSteer(id: string): boolean {
      const agent = session.boot?.agent;
      return !!agent && withdrawSteering(agent, id);
    },
    sendSideMessage: (text: string, side: SideTurn, attachments?: MessageAttachment[]) => {
      // A side chat never saves machines: what is taken out is only dropped.
      return runTurn(withoutSecrets(text).text, undefined, attachments, side);
    },
    editMessage,
    interruptAgent,
    requestCoworkFolderPermission,
    resolveApproval,
    allowSuggestion,
    allowReadOnlyAlways,
    resolveQA,
    cancelQA,
    resetInteractions,
    installHandlers: () => installHandlers(),
    /** A window has just started showing this chat: its next states carry what the running turn did so far. */
    markShown(): void {
      shownAt = Date.now();
    },
    /**
     * What the running turn has shown so far, for a window that has just started showing the chat.
     * Only for a short while after `markShown`: a window that already shows the chat gets the items
     * as events, and sending them with every state would repeat a long turn's output over and over.
     */
    liveTurnForNewViewer(): { items: ChatMessage[]; streaming: string } | undefined {
      return processing && !sideTurnActive && Date.now() - shownAt < NEW_VIEWER_MS ? liveTurn.snapshot() : undefined;
    },
    pendingInteractions: prompts.list,
    replayPendingInteractions: prompts.replay,
    get processing() {
      return processing;
    },
    get localToolTurn() {
      return localToolTurn;
    },
    get sideTurnActive() {
      return sideTurnActive;
    },
    setIdle() {
      processing = false;
    },
  };
}

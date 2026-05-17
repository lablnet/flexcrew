import { isLocalAgent, localAgentSupportsTools } from '@flexcrew/core/services/settings/types.js';
import { openTurnToolServer } from '@flexcrew/core/services/mcp/turnServer.js';
import { localAgentToolEndpoint } from '../localAgents/runner.js';
import { loadDesignDocument } from './state.js';
import { formatAssistantContent,toolActivityLabel,projectToolResult,saveLocalToolActivity } from './messages.js';
import { createDesktopModelCallbacks } from '../agentStreamCallbacks.js';
import { desktopSettings } from '../settings/settingsService.js';
import { dataHubBrowser } from '../browser/datahubBrowser.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { setApprovalProjectRoot,setGlobalApprovalHandler } from '@flexcrew/core/services/agent/approval.js';
import {
applyApprovalChoice,
createApprovalSessionState,
shouldAutoApprove,
} from '@flexcrew/core/services/agent/approvalChoice.js';
import { setQAHandler } from '@flexcrew/core/services/agent/qa.js';
import type { Question } from '@flexcrew/core/types/qa.js';
import { abortRun,createRunSignal,clearRunSignal,isRunAborted } from '@flexcrew/core/services/agent/interrupt.js';
import { ApprovalType } from '@flexcrew/core/types/core.js';
import {
normalizeToolName,
normalizeToolResult,
toolInputLabel,
toolActionLabel
} from '@flexcrew/core/utils/toolResult.js';
import type { ChatMessage } from '../../shared/types.js';
import type { MessageAttachment,StagedAttachmentInput } from '@flexcrew/core/types/attachment.js';
import { stageAttachments } from '@flexcrew/core/services/attachment/attachmentStore.js';
import { ingestAttachmentsForAgent } from '@flexcrew/core/services/attachment/ingestAttachments.js';
import { buildCommandContext } from '../commandBridge.js';
import {
isCoworkFolderGranted,
grantCoworkFolderAccess
} from '@flexcrew/core/services/workspace/coworkWorkspace.js';
import { getDesktopAppRoot } from '../desktopPaths.js';
import { resolve } from 'node:path';

import type { DesktopSessionState } from './session.js';

interface TurnDependencies {
  session: DesktopSessionState;
  emit(channel: string, payload: unknown): void;
  pushState(): void;
  hasWorkspaceFolder(mode: AgentMode): boolean;
  isReloadingSettings(): boolean;
}

export function createDesktopTurns({ session, emit, pushState, hasWorkspaceFolder, isReloadingSettings }: TurnDependencies) {
  let processing = false;
  let localToolTurn = false;
  let interactionListener: ((waiting: boolean) => void) | undefined;
  let approvalSession = createApprovalSessionState();
  const sessionStoreRoot = getDesktopAppRoot;

  function msgId(): string {
    return Date.now() + '-' + Math.random().toString(36).slice(2, 9);
  }

  function appendLiveMessage(message: ChatMessage): void {
    emit('agent:append-message', message);
  }

  function cancelPendingInteractions(): void {
    for (const pending of pendingApprovals.values()) pending.resolve([false, 'interrupted', false]);
    for (const pending of pendingQA.values()) pending.resolve({});
    pendingApprovals.clear();
    pendingQA.clear();
    notifyInteractionChange();
  }

  function resetInteractions(projectRoot: string): void {
    cancelPendingInteractions();
    setApprovalProjectRoot(projectRoot);
    approvalSession = createApprovalSessionState();

    setQAHandler(async (questions: Question[]) => {
      const qaId = msgId();
      return new Promise<Record<string, string>>((resolve) => {
        pendingQA.set(qaId, { resolve });
        notifyInteractionChange();
        emit('agent:qa-needed', { id: qaId, questions });
      });
    });

    setGlobalApprovalHandler(async (type: ApprovalType, details: string) => {
      if (session.config?.permissionMode === 'act' && type !== 'file_delete') {
        return [true, 'act-without-asking', false];
      }
      if (session.config && shouldAutoApprove(type, session.config, approvalSession)) {
        return [true, 'auto-approved', false];
      }

      const approvalId = msgId();
      return new Promise<[boolean, string, boolean]>((resolve) => {
        pendingApprovals.set(approvalId, { type, details, resolve });
        notifyInteractionChange();
        emit('agent:approval-needed', { id: approvalId, type, details });
      });
    });
  }

  const pendingApprovals = new Map<string, {
    type: ApprovalType;
    details: string;
    resolve: (value: [boolean, string, boolean]) => void;
  }>();

  const pendingQA = new Map<string, {
    resolve: (answers: Record<string, string>) => void;
  }>();

  function notifyInteractionChange(): void {
    interactionListener?.(pendingApprovals.size > 0 || pendingQA.size > 0);
  }

  function resolveMessageAttachments(
    staged?: StagedAttachmentInput[],
    existing?: MessageAttachment[],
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

  function resolveApproval(id: string, choice: 'once' | 'always' | 'deny'): void {
    const pending = pendingApprovals.get(id);
    if (!pending || !session.config) return;
    pendingApprovals.delete(id);
    notifyInteractionChange();

    const result = applyApprovalChoice(
      choice,
      pending.type,
      pending.details,
      session.config,
      approvalSession,
      session.config.projectRoot
    );
    pending.resolve(result);
  }

  function resolveQA(id: string, answers: Record<string, string>): void {
    const pending = pendingQA.get(id);
    if (!pending) return;
    pendingQA.delete(id);
    notifyInteractionChange();
    pending.resolve(answers);
  }

  function cancelQA(id: string): void {
    resolveQA(id, {});
  }

  async function sendMessage(
    text: string,
    attachmentInputs?: StagedAttachmentInput[],
    existingAttachments?: MessageAttachment[],
  ): Promise<boolean> {
    if (!session.boot || !session.config || processing || isReloadingSettings()) return false;
    if (desktopSettings.snapshot().needsSetup) {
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
      emit('agent:error', { message: 'Select Codex CLI, Claude Code, an API provider, or Ollama for Finance and DataHub.' });
      return false;
    }
    if ((!localAgent || bridgeTools) && !hasWorkspaceFolder(mode)) {
      emit('agent:folder-required', { mode });
      return false;
    }

    processing = true;
    emit('agent:turn-start', {});
    emit('agent:processing', { processing: true, status: 'thinking...' });

    appendLiveMessage({
      id: msgId(),
      role: 'user',
      content: trimmed || '(attachments only)',
      kind: 'text',
      timestamp: new Date().toISOString(),
      attachments: savedAttachments.length > 0 ? savedAttachments : undefined,
    });

    const startTime = Date.now();

    if (trimmed.startsWith('/')) {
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
        emit('agent:error', { message });
      } finally {
        session.boot.agent.saveHistory();
        processing = false;
        emit('agent:processing', { processing: false });
        pushState();
        emit('agent:turn-end', {});
      }
      return true;
    }

    const agent = session.boot.agent;
    const signal = createRunSignal();
    localToolTurn = bridgeTools;
    let bridge: Awaited<ReturnType<typeof openTurnToolServer>> | undefined;
    const toolActivity: ChatMessage[] = [];
    const appendToolMessage = (message: ChatMessage) => {
      if (bridgeTools) toolActivity.push(message);
      appendLiveMessage(message);
    };

    try {
      const attachedContext = savedAttachments.length ? ingestAttachmentsForAgent(agent, savedAttachments) : undefined;
      let lastToolLabel = '';

      agent.onToolStart = (name: unknown, input: unknown) => {
        // Clear any partial streamed tokens from before the tool call so stale text doesn't linger
        emit('agent:stream-end', { text: '' });

        const toolName = normalizeToolName(name);
        const label = toolActivityLabel(toolName, input);
        lastToolLabel = label;
        appendToolMessage({
          id: msgId(),
          role: 'activity',
          content: label,
          kind: 'text',
          timestamp: new Date().toISOString(),
        });
        const target = toolInputLabel(input);
        emit('agent:tool-start', { action: toolActionLabel(toolName), target });
        if (toolName === 'datahub_browser') {
          emit('agent:browser-opened', { sessionName: session.config?.sessionName });
        }
      };

      agent.onToolEnd = (name: unknown, output: unknown) => {
        const toolName = normalizeToolName(name);
        const content = normalizeToolResult(output);
        const result = projectToolResult({
          toolName, content, rawOutput: output, label: lastToolLabel,
          sessionRoot: sessionStoreRoot(),
          sessionName: session.config?.sessionName || 'default',
        });
        if (result) appendToolMessage({ ...result, id: msgId(), timestamp: new Date().toISOString() });
        emit('agent:tool-end', { name: toolName, output: content.slice(0, 500) });
        if (toolName === 'plan_task' || toolName === 'update_todos' || DESIGN_CANVAS_TOOLS.has(toolName)) {
          pushState();
          if (DESIGN_CANVAS_TOOLS.has(toolName)) {
            emit('agent:canvas-updated', { designDocument: loadDesignDocument(session.config, sessionStoreRoot()) });
          }
        }
      };

      const callbacks = [createDesktopModelCallbacks(agent.config.stream, emit, (content, outputAttachments) => {
        const formatted = formatAssistantContent(content);
        const attachments = localAgent ? outputAttachments : undefined;
        if (formatted || attachments?.length) appendLiveMessage({ id: msgId(), role: 'assistant', content: formatted, attachments,
          model: agent.config.model, kind: 'markdown', timestamp: new Date().toISOString() });
      })];

      const invoke = () => agent.invoke(trimmed || 'Please review the attached files.', attachedContext, undefined, {
        callbacks,
        signal,
        invokeOptions: savedAttachments.length > 0 ? { attachments: savedAttachments } : undefined,
      });
      if (bridgeTools) {
        const workspaceFreeChat = mode === 'chat' && resolve(agent.workspace.root) === resolve(getDesktopAppRoot());
        bridge = await openTurnToolServer(agent, cancelPendingInteractions, workspaceFreeChat);
        signal.throwIfAborted();
        await localAgentToolEndpoint.run({
          url: bridge.url,
          watchInteractions(listener) {
            interactionListener = listener;
            notifyInteractionChange();
            return () => { if (interactionListener === listener) interactionListener = undefined; };
          },
        }, invoke);
      } else {
        await invoke();
      }

      if (agent.lastAutoCompact) {
        appendLiveMessage({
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
      emit('agent:turn-complete', { duration });
      return true;
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      if (!isRunAborted(signal) && message !== 'Interrupted') {
        emit('agent:error', { message });
      } else {
        emit('agent:interrupted', {});
      }
      return false;
    } finally {
      await bridge?.close();
      saveLocalToolActivity(agent, toolActivity);
      agent.saveHistory();
      delete agent.onToolStart;
      delete agent.onToolEnd;
      clearRunSignal();
      localToolTurn = false;
      processing = false;
      emit('agent:processing', { processing: false });
      pushState();
      emit('agent:turn-end', {});
    }
  }

  function interruptAgent(): void {
    if (session.config?.sessionName) dataHubBrowser.pause(session.config.sessionName,'interrupted');
    abortRun();
    cancelPendingInteractions();
    if (localToolTurn) return;
    processing = false;
    emit('agent:processing', { processing: false });
    emit('agent:turn-end', {});
    emit('agent:interrupted', {});
  }

  async function requestCoworkFolderPermission(folder: string): Promise<boolean> {
    if (isCoworkFolderGranted(folder)) return true;

    const approvalId = msgId();
    const details =
      `Cowork wants to access this folder:\n${folder}\n\n` +
      'The agent will read and write files here. Allow access?';

    return new Promise<boolean>((resolve) => {
      pendingApprovals.set(approvalId, {
        type: 'dir_create',
        details,
        resolve: ([approved, , always]) => {
          if (approved) grantCoworkFolderAccess(folder, always);
          resolve(approved);
        },
      });
      notifyInteractionChange();
      emit('agent:approval-needed', { id: approvalId, type: 'dir_create', details });
    });
  }

  return { sendMessage, interruptAgent, requestCoworkFolderPermission, resolveApproval, resolveQA, cancelQA,
    resetInteractions, get processing() { return processing; }, get localToolTurn() { return localToolTurn; },
    setIdle() { processing = false; } };
}

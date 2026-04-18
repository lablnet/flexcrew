import { BrowserWindow } from 'electron';
import { CodingAgent } from '@agentbuild/core/agent/CodingAgent.js';
import { ConfigManager } from '@agentbuild/core/config/loader.js';
import { bootstrapAgent, type BootstrappedAgent } from '@agentbuild/core/services/bootstrap/agentBootstrap.js';
import { SessionStore } from '@agentbuild/core/services/sessionStore.js';
import { setApprovalProjectRoot, setGlobalApprovalHandler } from '@agentbuild/core/services/approval.js';
import { extractTextMessageContent } from '@agentbuild/client/utils/messageContent.js';
import { abortRun, createRunSignal, clearRunSignal, isRunAborted } from '@agentbuild/core/services/interrupt.js';
import { AgentConfig, ApprovalType } from '@agentbuild/core/types/core.js';
import { SessionMeta } from '@agentbuild/core/types/session.js';
import type { ChatMessage, DesktopAgentState } from '../shared/types.js';

export type { ChatMessage, DesktopAgentState };

let boot: BootstrappedAgent | null = null;
let config: AgentConfig | null = null;
let sessionStore: SessionStore | null = null;
let processing = false;

const pendingApprovals = new Map<string, {
  resolve: (value: [boolean, string, boolean]) => void;
}>();

function getWindow(): BrowserWindow | null {
  const wins = BrowserWindow.getAllWindows();
  return wins.find((w) => !w.isDestroyed()) ?? null;
}

function emit(channel: string, payload: unknown): void {
  const win = getWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
}

function msgId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function messagesFromAgent(agent: CodingAgent): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const m of agent.context.state.messages) {
    const type = m.getType();
    if (type === 'human') {
      out.push({
        id: msgId(),
        role: 'user',
        content: String(m.content).trim(),
        timestamp: new Date().toISOString(),
      });
    } else if (type === 'ai') {
      const text = extractTextMessageContent(m.content).trim();
      if (text) {
        out.push({
          id: msgId(),
          role: 'assistant',
          content: text,
          timestamp: new Date().toISOString(),
        });
      }
    }
  }
  return out;
}

function pushState(): void {
  if (!boot || !config) return;
  emit('agent:state', {
    projectRoot: config.projectRoot,
    sessionName: config.sessionName || 'default',
    model: config.model,
    messages: messagesFromAgent(boot.agent),
    processing,
  } satisfies DesktopAgentState);
}

async function shutdownBoot(): Promise<void> {
  if (boot) {
    await boot.mcpHost.shutdown();
    boot = null;
  }
}

export async function initAgent(projectRoot?: string, sessionName?: string): Promise<DesktopAgentState> {
  await shutdownBoot();

  config = ConfigManager.loadFromEnv(projectRoot);
  if (sessionName) config.sessionName = sessionName;
  if (!config.sessionName) config.sessionName = `session-${Date.now()}`;

  setApprovalProjectRoot(config.projectRoot);
  sessionStore = new SessionStore(config.projectRoot);

  setGlobalApprovalHandler(async (type: ApprovalType, details: string) => {
    const approvalId = msgId();
    return new Promise<[boolean, string, boolean]>((resolve) => {
      pendingApprovals.set(approvalId, { resolve });
      emit('agent:approval-needed', { id: approvalId, type, details });
    });
  });

  boot = await bootstrapAgent(config);
  processing = false;
  pushState();
  return {
    projectRoot: config.projectRoot,
    sessionName: config.sessionName,
    model: config.model,
    messages: messagesFromAgent(boot.agent),
    processing,
  };
}

export function listSessions(): SessionMeta[] {
  if (!sessionStore && config) {
    sessionStore = new SessionStore(config.projectRoot);
  }
  if (!sessionStore) return [];
  return sessionStore.list();
}

export async function switchSession(name: string): Promise<DesktopAgentState> {
  const root = config?.projectRoot || process.cwd();
  return initAgent(root, name);
}

export async function createSession(name?: string): Promise<DesktopAgentState> {
  const root = config?.projectRoot || process.cwd();
  const session = name || `chat-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}`;
  return initAgent(root, session);
}

export function resolveApproval(id: string, choice: 'once' | 'always' | 'deny'): void {
  const pending = pendingApprovals.get(id);
  if (!pending) return;
  pendingApprovals.delete(id);
  const approved = choice !== 'deny';
  const always = choice === 'always';
  pending.resolve([approved, choice, always]);
}

export async function sendMessage(text: string): Promise<void> {
  if (!boot || !config || processing) return;
  const trimmed = text.trim();
  if (!trimmed) return;

  processing = true;
  emit('agent:processing', { processing: true, status: 'thinking...' });

  const agent = boot.agent;
  const signal = createRunSignal();
  const startTime = Date.now();

  try {
    let streamedText = '';

    (agent as any).onToolStart = (name: string, input: Record<string, unknown>) => {
      let action = name || 'Tool';
      let target = '';
      if (input.path) target = String(input.path);
      else if (input.command) target = String(input.command);
      else if (input.query) target = String(input.query);
      else target = JSON.stringify(input).slice(0, 120);

      emit('agent:tool-start', { action, target });
    };

    (agent as any).onToolEnd = (name: string, output: unknown) => {
      emit('agent:tool-end', { name, output: String(output).slice(0, 500) });
    };

    const callbacks = [
      {
        handleLLMStart() {
          streamedText = '';
          emit('agent:stream-start', {});
        },
        handleLLMNewToken(token: string) {
          streamedText += token;
          emit('agent:stream-token', { token, full: streamedText });
        },
        handleLLMEnd() {
          emit('agent:stream-end', { text: streamedText });
          streamedText = '';
        },
      },
    ];

    await agent.invoke(trimmed, undefined, undefined, { callbacks, signal });
    agent.saveHistory();

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    emit('agent:turn-complete', { duration });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    if (!isRunAborted(signal) && message !== 'Interrupted') {
      emit('agent:error', { message });
    } else {
      emit('agent:interrupted', {});
    }
  } finally {
    delete (agent as any).onToolStart;
    delete (agent as any).onToolEnd;
    clearRunSignal();
    processing = false;
    emit('agent:processing', { processing: false });
    pushState();
  }
}

export function interruptAgent(): void {
  abortRun();
  processing = false;
  emit('agent:processing', { processing: false });
  emit('agent:interrupted', {});
}

export function getCurrentState(): DesktopAgentState | null {
  if (!boot || !config) return null;
  return {
    projectRoot: config.projectRoot,
    sessionName: config.sessionName || 'default',
    model: config.model,
    messages: messagesFromAgent(boot.agent),
    processing,
  };
}
import { chatCardBlockIn } from '@flexcrew/core/services/cards/chatCards.js';
import { removedSecretNoticeFor } from '@flexcrew/core/services/server/passwordShare.js';
import type { AgentInstance } from '@flexcrew/core/types/agent_instance.js';
import { isLocalAgent, stageAttachment } from '@flexcrew/core';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import { normalizeToolName,normalizeToolResult,toolActivityLabel,shouldShowFileDiff,shouldShowToolOutput } from '@flexcrew/core/utils/toolResult.js';
import { parseMessageContent } from '@flexcrew/client/utils/messageContent.js';
import { parseFileChange } from '@flexcrew/client/utils/formatFileChange.js';
import type { ChatMessage } from '../../shared/types.js';
import { branchInfo, emptyBranchStore, type BranchStore } from '@flexcrew/core/services/session/conversationBranches.js';
import { extractTextContent } from '@flexcrew/core/utils/messageContent.js';
import { automaticMessageSummary } from '@flexcrew/core/services/agent/automaticMessages.js';
import { transientPngAttachment } from '../transientAttachment.js';

export { toolActivityLabel };

export function formatAssistantContent(content: unknown): string {
  const { thoughts, text } = parseMessageContent(content);
  if (thoughts && text) {
    return `> *Thinking:* ${thoughts}\n\n${text}`;
  }
  if (thoughts) return `> *Thinking:* ${thoughts}`;
  return text;
}

function toolCallArgsForResult(
  messages: Array<{ getType(): string }>,
  toolIndex: number,
  toolCallId?: string,
  toolName?: string,
): Record<string, unknown> {
  for (let i = toolIndex - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.getType() !== 'ai') continue;
    const calls = (m as { tool_calls?: Array<{ id?: string; name?: string; args?: unknown }> }).tool_calls;
    if (!calls?.length) continue;
    if (toolCallId) {
      const match = calls.find((c) => c.id === toolCallId);
      if (match?.args && typeof match.args === 'object' && !Array.isArray(match.args)) {
        return match.args as Record<string, unknown>;
      }
    }
    const byName = calls.find((c) => c.name === toolName);
    if (byName?.args && typeof byName.args === 'object' && !Array.isArray(byName.args)) {
      return byName.args as Record<string, unknown>;
    }
  }
  return {};
}

const LOCAL_TOOL_ACTIVITY = 'flexcrew_local_tool_activity';

/** MCP calls run inside the CLI turn, so store their UI entries with the user's message. */
export function saveLocalToolActivity(agent: AgentInstance, activity: ChatMessage[]): void {
  if (!activity.length) return;
  const user = agent.context.state.messages.findLast(message => message.getType() === 'human');
  if (user) user.additional_kwargs[LOCAL_TOOL_ACTIVITY] = activity;
}

function extractScreenshotAttachments(
  sessionRoot: string,
  sessionName: string,
  rawOutput: unknown,
  transient: boolean,
): MessageAttachment[] {
  const attachments: MessageAttachment[] = [];
  const findDataUrls = (val: unknown): string[] => {
    const urls: string[] = [];
    if (!val) return urls;
    if (typeof val === 'string') {
      const matches = val.match(/data:image\/png;base64,[A-Za-z0-9+/=]+/g);
      if (matches) urls.push(...matches);
    } else if (Array.isArray(val)) {
      for (const item of val) urls.push(...findDataUrls(item));
    } else if (typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      if (typeof obj.dataUrl === 'string' && obj.dataUrl.startsWith('data:image/png;base64,')) {
        urls.push(obj.dataUrl);
      }
      if (obj.image_url && typeof obj.image_url === 'object') {
        const u = (obj.image_url as { url?: string }).url;
        if (typeof u === 'string' && u.startsWith('data:image/png;base64,')) {
          urls.push(u);
        }
      }
      for (const k of Object.keys(obj)) {
        if (k !== 'dataUrl' && k !== 'image_url') {
          urls.push(...findDataUrls(obj[k]));
        }
      }
    }
    return urls;
  };

  const dataUrls = findDataUrls(rawOutput);
  for (let i = 0; i < dataUrls.length; i++) {
    const dataUrl = dataUrls[i];
    const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
    const name = `screenshot-${Date.now()}-${i + 1}.png`;
    if (transient) {
      attachments.push(transientPngAttachment(name, base64Data));
      continue;
    }
    try {
      const attachment = stageAttachment(sessionRoot, sessionName, {
        name,
        mimeType: 'image/png',
        kind: 'image',
        data: base64Data,
      });
      attachments.push(attachment);
    } catch {
      // Ignore attachment staging errors
    }
  }
  return attachments;
}

interface ToolResultProjection {
  toolName: string;
  content: string;
  rawOutput: unknown;
  label: string;
  sessionRoot: string;
  sessionName: string;
  transient?: boolean;
}

/** Tools whose result ends with a card meant for the user. */
const CARD_TOOLS: ReadonlySet<string> = new Set(['report_findings', 'suggest_task', 'run_tests', 'compare_to_design', 'start_session']);

/** Use the same display rules for a live tool result and restored history. */
export function projectToolResult({
  toolName, content, rawOutput, label, sessionRoot, sessionName, transient = false,
}: ToolResultProjection): Omit<ChatMessage, 'id' | 'timestamp'> | undefined {
  if (/^\[(?:DENIED BY USER|ERROR)\]/.test(content)) {
    const interrupted = content.startsWith('[DENIED BY USER]') && content.trimEnd().endsWith(': interrupted');
    return {
      role: 'tool',
      kind: 'output',
      content: interrupted ? 'Tool interrupted before it could run.' : content,
      meta: label,
    };
  }
  // The few tools whose result is a card for the user: draw the card, not the raw text. Other
  // tools never get this, so a file that merely contains a card block stays plain output.
  const cardBlock = CARD_TOOLS.has(toolName) ? chatCardBlockIn(content) : null;
  if (cardBlock) return { role: 'assistant', kind: 'markdown', content: cardBlock };
  if (shouldShowFileDiff(toolName, content)) {
    return { role: 'tool', kind: 'diff', content, meta: parseFileChange(content).filePath };
  }
  if (shouldShowToolOutput(toolName, content)) {
    const attachments = extractScreenshotAttachments(sessionRoot, sessionName, rawOutput, transient);
    return {
      role: 'tool',
      kind: 'output',
      content,
      meta: label,
      attachments: attachments.length ? attachments : undefined,
    };
  }
  return undefined;
}

export function messagesFromAgent(agent: AgentInstance, sessionRoot: string, branches: BranchStore = emptyBranchStore()): ChatMessage[] {
  const out: ChatMessage[] = [];
  let index = 0;
  const rawMessages = agent.context.state.messages;
  const versions = branchInfo(rawMessages, branches);

  for (let msgIndex = 0; msgIndex < rawMessages.length; msgIndex++) {
    const m = rawMessages[msgIndex];
    const type = m.getType();
    const timestamp =
      (m as { additional_kwargs?: { timestamp?: string } }).additional_kwargs?.timestamp ||
      new Date().toISOString();
    if (type === 'human') {
      const attachments = (m as { additional_kwargs?: { attachments?: MessageAttachment[] } })
        .additional_kwargs?.attachments;
      const fallbackId = `hist-${index++}`;
      // A message FlexCrew sent itself (finished background work, a finish check) is shown as one line, never as
      // something the user wrote (and so it cannot be edited); the agent's answer follows it.
      const humanText = extractTextContent(m.content).trim();
      const automatic = automaticMessageSummary(humanText);
      if (automatic) {
        out.push({ id: m.id ?? fallbackId, role: 'system', content: automatic, kind: 'text', timestamp });
        continue;
      }
      out.push({
        id: m.id ?? fallbackId,
        role: 'user',
        // Text only: a message with pictures stores them as content blocks, shown through `attachments`.
        content: humanText,
        kind: 'text',
        timestamp,
        attachments,
        // Slash commands run actions and are not editable messages.
        ...(m.id && !extractTextContent(m.content).trim().startsWith('/') ? { sourceId: m.id } : {}),
        ...(m.id && versions.has(m.id) ? { branch: versions.get(m.id) } : {}),
      });
      // A password or key was taken out of this message when it was sent (`withoutSecrets` in turns.ts).
      const removedNotice = removedSecretNoticeFor(humanText);
      if (removedNotice) out.push({ id: `${m.id ?? fallbackId}-secret`, role: 'system', content: removedNotice, kind: 'text', timestamp });
      const activity = m.additional_kwargs?.[LOCAL_TOOL_ACTIVITY];
      if (Array.isArray(activity)) out.push(...activity as ChatMessage[]);
    } else if (type === 'tool') {
      const toolName = normalizeToolName((m as { name?: string }).name);
      const content = normalizeToolResult(m.content);
      const toolCallId = (m as { tool_call_id?: string }).tool_call_id;
      const args = toolCallArgsForResult(rawMessages, msgIndex, toolCallId, toolName);
      const label = toolActivityLabel(toolName, args);
      const result = projectToolResult({
        toolName, content, rawOutput: m.content, label, sessionRoot,
        sessionName: agent.config.sessionName || 'default',
      });
      if (result) {
        out.push({
          id: `hist-${index++}`,
          role: 'activity',
          content: label,
          kind: 'text',
          timestamp,
        });
        out.push({ ...result, id: `hist-${index++}`, timestamp });
      }
    } else if (type === 'ai') {
      const text = formatAssistantContent(m.content).trim();
      const model = typeof m.additional_kwargs?.flexcrew_model === 'string' ? m.additional_kwargs.flexcrew_model : undefined;
      const attachments = model && isLocalAgent(model.split(':', 1)[0]) && Array.isArray(m.additional_kwargs?.attachments)
        ? m.additional_kwargs.attachments as MessageAttachment[]
        : undefined;
      const meta = typeof m.additional_kwargs?.flexcrew_output_meta === 'string'
        ? m.additional_kwargs.flexcrew_output_meta
        : undefined;
      const kind = m.additional_kwargs?.flexcrew_kind === 'output' ? 'output' : 'markdown';
      if (text || attachments?.length) {
        out.push({
          attachments,
          id: `hist-${index++}`,
          role: 'assistant',
          content: text,
          model,
          kind,
          meta,
          timestamp,
        });
      }
    } else if (type === 'system') {
      const content = extractTextContent(m.content).trim();
      if (content) {
        out.push({
          id: `hist-${index++}`,
          role: 'system',
          content,
          kind: 'markdown',
          timestamp,
        });
      }
    }
  }
  return out;
}


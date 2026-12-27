import type { LocalAgentId } from '@flexcrew/core/services/settings/types.js';
import { CLI_TOOL_TIMEOUT_MS } from './deadline.js';
import type { EffortLevel } from '@flexcrew/core/types/core.js';
import { cliEffortArgs } from '@flexcrew/core/services/llm/effort.js';

export interface ImageInput { path: string; mime: string; data: string }

export function cliInvocation(id: LocalAgentId, prompt: string, images: ImageInput[], toolUrl?: string, model?: string, effort?: EffortLevel): { args: string[]; stdin: string } {
  const explicitModel = model && model !== 'default' ? model : undefined;
  switch (id) {
    case 'codex-cli': {
      // FlexCrew handles approvals after dispatch. Codex exec has no interactive MCP prompt.
      const mcpConfig = toolUrl
        ? ['-c', `mcp_servers={flexcrew={url=${JSON.stringify(toolUrl)},required=true,tool_timeout_sec=${CLI_TOOL_TIMEOUT_MS / 1000},default_tools_approval_mode="approve"}}`]
        : [];
      return {
        args: ['-a', 'never', ...(explicitModel ? ['-m', explicitModel] : []), ...mcpConfig,
          'exec', '--json', '--sandbox', 'read-only', '--ephemeral', '--skip-git-repo-check',
          ...images.flatMap(image => ['--image', image.path]), '--', '-'],
        stdin: prompt,
      };
    }
    case 'claude-cli':
      return {
        args: ['--print', '--verbose', ...(explicitModel ? ['--model', explicitModel] : []), ...cliEffortArgs(id, effort),
          '--input-format', 'stream-json', '--output-format', 'stream-json',
          '--include-partial-messages', '--tools', '', '--strict-mcp-config', '--mcp-config',
          JSON.stringify({ mcpServers: toolUrl ? { flexcrew: { type: 'http', url: toolUrl } } : {} }),
          ...(toolUrl ? ['--allowedTools', 'mcp__flexcrew__*'] : []),
          '--setting-sources', '', '--no-session-persistence', '--disable-slash-commands'],
        stdin: JSON.stringify({
          type: 'user', parent_tool_use_id: null, session_id: '',
          message: { role: 'user', content: [
            { type: 'text', text: prompt },
            ...images.map(image => ({
              type: 'image', source: { type: 'base64', media_type: image.mime, data: image.data },
            })),
          ] },
        }) + '\n',
      };
    case 'cursor-cli':
      return { args: ['--print', ...(explicitModel ? ['--model', explicitModel] : []), '--output-format', 'stream-json', '--mode', 'ask', '--', prompt], stdin: '' };
    case 'antigravity-cli':
      return { args: ['--sandbox', '--disable-slash-commands', ...(explicitModel ? ['--model', explicitModel] : []), '--input-format', 'stream-json', '--output-format', 'stream-json'],
        stdin: JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n' };
    case 'grok-cli':
      return {
        args: ['-p', prompt, ...(explicitModel ? ['--model', explicitModel] : []), '--output-format', 'streaming-json', '--no-alt-screen'],
        stdin: '',
      };
  }
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

/** Keep machine events separate from conversation text and ignore tool output and reasoning. */
export function parseCliLine(id: LocalAgentId, line: string): { delta?: string; final?: string; failed?: boolean } {
  let event: Record<string, unknown>;
  try { event = record(JSON.parse(line)); } catch { return {}; }
  const item = record(event.item);
  if (id === 'codex-cli') {
    if (event.type === 'turn.failed') return { failed: true };
    if (event.type === 'item.completed' && item.type === 'agent_message' && typeof item.text === 'string') {
      return { final: item.text };
    }
  } else if (id === 'antigravity-cli') {
    const step = record(event.step_update);
    const result = record(event.result);
    if (event.event === 'result') {
      return { failed: result.status !== 'SUCCESS', final: typeof result.response === 'string' ? result.response : undefined };
    }
    if (step.step_type === 'agent_response' && typeof step.text_delta === 'string') return { delta: step.text_delta };
  } else if (id === 'grok-cli') {
    if (event.type === 'error') return { failed: true };
    if (event.type === 'text' && typeof event.data === 'string') return { delta: event.data };
    const part = record(event.part);
    if (event.type === 'text' && typeof part.text === 'string') return { delta: part.text };
    if (event.type === 'text' && typeof event.text === 'string') return { delta: event.text };
  } else {
    if (event.type === 'result') {
      return { failed: event.is_error === true || (typeof event.subtype === 'string' && event.subtype.startsWith('error')),
        final: typeof event.result === 'string' ? event.result : undefined };
    }
    const stream = record(event.event);
    const delta = record(stream.delta);
    if (id === 'claude-cli' && stream.type === 'content_block_delta' && delta.type === 'text_delta' && typeof delta.text === 'string') {
      return { delta: delta.text };
    }
  }
  return {};
}

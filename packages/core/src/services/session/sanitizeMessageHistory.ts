import { AIMessage, BaseMessage, ToolMessage } from '@langchain/core/messages';

const STUB_TOOL_RESULT =
  '[Tool execution incomplete — result was not recorded. The agent may retry if needed.]';

/**
 * Ensure every AI message with tool_calls is followed by a ToolMessage for each tool_call_id.
 * Anthropic (and LangChain) reject histories where tool_use blocks lack matching tool_result blocks.
 *
 * This repairs histories corrupted by mid-turn saves, interrupts, or parallel tool execution.
 */
export function sanitizeMessageHistory(messages: BaseMessage[]): BaseMessage[] {
  const out: BaseMessage[] = [];
  let i = 0;

  while (i < messages.length) {
    const msg = messages[i]!;

    if (msg.getType() !== 'ai') {
      out.push(msg);
      i++;
      continue;
    }

    const ai = msg as AIMessage;
    const toolCalls = ai.tool_calls ?? [];
    const requiredIds = toolCalls
      .map((tc) => tc.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    if (requiredIds.length === 0) {
      out.push(msg);
      i++;
      continue;
    }

    const toolMsgs: ToolMessage[] = [];
    let j = i + 1;
    while (j < messages.length && messages[j]!.getType() === 'tool') {
      toolMsgs.push(messages[j] as ToolMessage);
      j++;
    }

    const foundIds = new Set(
      toolMsgs.map((t) => t.tool_call_id).filter((id): id is string => !!id)
    );
    const missing = requiredIds.filter((id) => !foundIds.has(id));

    out.push(msg);
    for (const tm of toolMsgs) {
      out.push(tm);
    }

    for (const id of missing) {
      const call = toolCalls.find((tc) => tc.id === id);
      out.push(
        new ToolMessage({
          content: STUB_TOOL_RESULT,
          tool_call_id: id,
          name: typeof call?.name === 'string' ? call.name : 'unknown',
        })
      );
    }

    i = j;
  }

  return out;
}
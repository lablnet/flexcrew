import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, HumanMessage, SystemMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';

export interface AgentTool {
  tool: StructuredToolInterface;
  /** Short human label shown in the transcript, e.g. "Read notes.md". */
  describe(input: Record<string, unknown>): string;
  /**
   * Present on tools that change something outside the conversation. Returns what the user is shown to approve
   * the call. Callers that cannot ask (scheduled runs) must not offer such tools.
   */
  approval?(input: Record<string, unknown>): string;
}

export interface AgentLoopHooks {
  onDelta(text: string): void;
  /** Assistant text the model produced before calling tools (not the final answer). */
  onInterimText(text: string): void;
  onToolStart(call: { id: string; name: string; label: string }): void;
  onToolEnd(call: { id: string; name: string; label: string; content: string }): void;
  /** Text the user added while the turn runs; asked before every model call. Each message is returned once. */
  takeSteering?(): Promise<string[]>;
  /**
   * Decides whether a tool that has `approval` may run. Fails closed: without it such tools are denied, so a
   * caller that wants them to run unasked must opt in explicitly with `confirm: async () => true`.
   */
  confirm?(call: { name: string; label: string; details: string; input: Record<string, unknown> }): Promise<boolean>;
}

export interface AgentLoopInput {
  model: BaseChatModel;
  tools: readonly AgentTool[];
  system: string;
  history: BaseMessage[];
  signal: AbortSignal;
  maxSteps: number;
  hooks: AgentLoopHooks;
}

export interface AgentLoopResult {
  /** The final assistant answer (may be empty if the model produced none). */
  text: string;
  /** True when the loop ended because it ran out of steps while the model still wanted tools. */
  exhausted: boolean;
  /** Tokens used across every model call of the loop, when the provider reported them. */
  usage?: { input: number; output: number };
}

/** Flattens LangChain content (string or blocks) to plain text. */
export function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((block) => (typeof block === 'string' ? block : (block as { type?: string; text?: string }).type === 'text' ? (block as { text: string }).text : '')).join('');
}

/**
 * Streams a model turn, executes any tool calls it makes, feeds results back, and repeats until the
 * model answers without tools or the step budget runs out. Tool failures become `[ERROR] ...` results
 * the model can react to; they never abort the run.
 */
export async function runAgentLoop(input: AgentLoopInput): Promise<AgentLoopResult> {
  const { model, tools, signal, hooks } = input;
  const runnable = tools.length && model.bindTools ? model.bindTools(tools.map((entry) => entry.tool)) : model;
  const byName = new Map(tools.map((entry) => [entry.tool.name, entry]));
  const messages: BaseMessage[] = [new SystemMessage(input.system), ...input.history];

  const used = { input: 0, output: 0 };
  const result = (text: string, exhausted: boolean): AgentLoopResult => ({ text, exhausted, ...(used.input || used.output ? { usage: { ...used } } : {}) });

  for (let step = 0; step < input.maxSteps; step += 1) {
    signal.throwIfAborted();

    for (const note of (await hooks.takeSteering?.()) ?? []) messages.push(new HumanMessage(note));

    let aggregate: Awaited<ReturnType<typeof runnable.invoke>> | undefined;
    for await (const chunk of await runnable.stream(messages, { signal })) {
      aggregate = aggregate ? (aggregate as typeof chunk).concat(chunk) : chunk;
      const text = textOf(chunk.content);
      if (text) hooks.onDelta(text);
    }
    if (!aggregate) return result('', false);
    const reported = (aggregate as AIMessage).usage_metadata;
    used.input += reported?.input_tokens ?? 0;
    used.output += reported?.output_tokens ?? 0;

    const text = textOf(aggregate.content);
    const calls = (aggregate as AIMessage).tool_calls ?? [];
    if (!calls.length) return result(text, false);

    if (text.trim()) hooks.onInterimText(text);
    messages.push(new AIMessage({ content: aggregate.content, tool_calls: calls }));

    for (const call of calls) {
      signal.throwIfAborted();
      const id = call.id ?? `${call.name}-${step}`;
      const entry = byName.get(call.name);
      const args = (call.args ?? {}) as Record<string, unknown>;
      const label = entry ? entry.describe(args) : call.name;
      hooks.onToolStart({ id, name: call.name, label });

      let content: string;
      if (!entry) content = `[ERROR] Unknown tool "${call.name}"`;
      else if (entry.approval && !(hooks.confirm && (await hooks.confirm({ name: call.name, label, details: entry.approval(args), input: args })))) {
        content = '[DENIED] The user did not allow this action. Do not retry it; ask what they would like instead.';
      } else {
        try { content = String(await entry.tool.invoke(args)); }
        catch (error) { content = `[ERROR] ${error instanceof Error ? error.message : 'Tool failed'}`; }
      }
      hooks.onToolEnd({ id, name: call.name, label, content });
      messages.push(new ToolMessage({ content, tool_call_id: id, name: call.name }));
    }
  }
  return result('', true);
}

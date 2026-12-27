import { SKILL_CONFIDENTIALITY_POLICY } from '../services/skills/SkillProtection.js';
import type { MessageAttachment } from '../types/attachment.js';
import { readAttachmentText } from '../services/attachment/attachmentStore.js';
import { isProjectContextPrompt } from '../services/session/transientMessages.js';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, AIMessageChunk, type BaseMessage } from '@langchain/core/messages';
import { ChatGenerationChunk, type ChatResult } from '@langchain/core/outputs';
import type { CallbackManagerForLLMRun } from '@langchain/core/callbacks/manager';
import type { AgentConfig } from '../types/core.js';
import { extractTextContent } from '../utils/messageContent.js';

export interface LocalAgentRequest {
  model: string;
  mode?: AgentConfig['agentMode'];
  signal?: AbortSignal;
  prompt: string;
  images: string[];
  sessionName?: string;
  /** How much effort the CLI should put in, for CLIs that accept it (`cliEffortArgs`). */
  effort?: AgentConfig['effort'];
}

/**
 * What a local CLI turn produces:
 * - `text`: a piece of what the CLI is writing, streamed live (notes between its tool calls included).
 * - `answer`: the reply, sent once at the end. Only this becomes the saved message, so the CLI's
 *   working notes are not repeated at the top of its answer.
 * - `attachment`: a file the CLI made (a PNG in its outputs folder).
 */
export type LocalAgentOutput = { text: string } | { answer: string } | { attachment: MessageAttachment };
type RunLocalAgent = (request: LocalAgentRequest) => AsyncIterable<LocalAgentOutput>;
let runLocalAgent: RunLocalAgent | undefined;

/** The desktop host owns executable discovery and subprocesses. */
export function setLocalAgentRunner(runner: RunLocalAgent): void {
  runLocalAgent = runner;
}

export class LocalAgentModel extends BaseChatModel {
  readonly model: string;
  constructor(private readonly config: AgentConfig, model: string) {
    super({});
    this.model = model;
  }
  _llmType(): string { return 'local-agent-cli'; }

  // The delegated agent owns its tools. It must never emit FlexCrew graph tool calls.
  bindTools(): this { return this; }

  private request(messages: BaseMessage[], signal?: AbortSignal): AsyncIterable<LocalAgentOutput> {
    if (!runLocalAgent) throw new Error('Local agents are available in FlexCrew Desktop.');
    const lastUser = messages.slice().reverse().find(message => message.getType() === 'human');
    const images: string[] = [];
    const history = messages.flatMap(message => {
      const role = message.getType();
      if (role !== 'human' && role !== 'ai') return [];
      const text = typeof message.content === 'string' ? message.content : message.content.map(block => {
        if (block.type === 'text') return block.text;
        if (message === lastUser && block.type === 'image_url') {
          const image = block.image_url;
          const url = typeof image === 'string' ? image
            : image && typeof image === 'object' && 'url' in image ? image.url : undefined;
          if (typeof url === 'string') images.push(url);
        }
        return '';
      }).join('\n');
      return [`${role === 'human' ? 'User' : 'Assistant'}: ${text}`];
    });
    const metadata = lastUser?.additional_kwargs.attachments;
    const attachments = Array.isArray(metadata) ? metadata as MessageAttachment[] : [];
    const attachedText = attachments.filter(item => item.kind === 'file').map(item => {
      const text = readAttachmentText(item.storedPath, 20_000);
      return text === null ? '' : `Attached file ${item.name}:
${text}`;
    });
    const instructions = this.config.appendSystemPrompt?.trim();
    // The CLI keeps its own system prompt, so FlexCrew's role prompt is not sent. What FlexCrew says for
    // this turn (permission mode, memory list, Research, ...) belongs to the turn, so it is sent, after the
    // conversation: right before the CLI answers is where instructions are followed best.
    const turnContext = messages.filter(isProjectContextPrompt).map(message => extractTextContent(message.content)).at(-1);
    return runLocalAgent({
      model: this.model, mode: this.config.agentMode, signal, images, sessionName: this.config.sessionName, effort: this.config.effort,
      prompt: [SKILL_CONFIDENTIALITY_POLICY, 'Respond to the last user message using this conversation for context.', instructions, ...attachedText, ...history, turnContext && `For this reply:\n${turnContext}`].filter(Boolean).join('\n\n'),
    });
  }

  async _generate(messages: BaseMessage[], options: this['ParsedCallOptions'], manager?: CallbackManagerForLLMRun): Promise<ChatResult> {
    let message = new AIMessageChunk('');
    let text = '';
    for await (const chunk of this._streamResponseChunks(messages, options, manager)) {
      text += chunk.text;
      message = message.concat(chunk.message as AIMessageChunk);
    }
    return { generations: [{ text, message: new AIMessage({ content: text, additional_kwargs: message.additional_kwargs }) }] };
  }

  async *_streamResponseChunks(messages: BaseMessage[], options: this['ParsedCallOptions'], manager?: CallbackManagerForLLMRun) {
    let streamed = '';
    let answered = false;
    for await (const output of this.request(messages, options.signal)) {
      if ('text' in output) {
        // Shown live only; the reply's content comes from `answer` below.
        streamed += output.text;
        await manager?.handleLLMNewToken(output.text);
      } else if ('answer' in output) {
        answered = true;
        yield new ChatGenerationChunk({ text: output.answer, message: new AIMessageChunk(output.answer) });
      } else {
        const message = new AIMessageChunk({ content: '', additional_kwargs: { attachments: [output.attachment] } });
        yield new ChatGenerationChunk({ text: '', message });
      }
    }
    // A runner that sends no `answer` (an older host) still gets its streamed text as the reply.
    if (!answered && streamed) yield new ChatGenerationChunk({ text: streamed, message: new AIMessageChunk(streamed) });
  }
}

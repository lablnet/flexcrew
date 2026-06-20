import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';

const privateFields = new Set([
  'reasoning', 'reasoning_content', 'reasoning_details', 'thinking', 'signature',
  'thoughtSignature', 'thought_signature', '__gemini_function_call_thought_signatures__',
]);

const MAX_RETAINED_TOOL_IMAGES = 3;

function isImageBlock(block: unknown): block is Record<string, unknown> {
  if (!block || typeof block !== 'object') return false;
  const type = (block as { type?: unknown }).type;
  return type === 'image_url' || type === 'image';
}

function toolMessageHasImage(msg: BaseMessage): boolean {
  if (msg.getType() !== 'tool' || !Array.isArray(msg.content)) return false;
  return msg.content.some(isImageBlock);
}

function requiresStringToolContent(targetModel: string): boolean {
  return targetModel.startsWith('ollama:') || targetModel.startsWith('compatible:');
}

/**
 * Prepare an outgoing copy:
 * 1. Strip foreign reasoning signatures on AIMessages.
 * 2. Prune older tool screenshots (keep only the latest 3) to control vision token cost.
 * 3. For providers that reject multimodal ToolMessages (Ollama, OpenAI-compatible),
 *    convert ToolMessage content to text and append a synthetic HumanMessage with the images
 *    after each consecutive ToolMessage group.
 */
export function prepareModelHistory(messages: BaseMessage[], targetModel: string): BaseMessage[] {
  const imageToolIndices: number[] = [];
  for (let i = 0; i < messages.length; i++) {
    if (toolMessageHasImage(messages[i]!)) imageToolIndices.push(i);
  }
  const keepImageIndices = new Set(imageToolIndices.slice(-MAX_RETAINED_TOOL_IMAGES));
  const stringOnlyTools = requiresStringToolContent(targetModel);

  const prepared: BaseMessage[] = [];
  let pendingImages: Array<Record<string, unknown>> = [];

  const flushPendingImages = () => {
    if (!pendingImages.length) return;
    prepared.push(
      new HumanMessage({
        content: [
          { type: 'text', text: '[Visual screenshot output from the preceding tool call(s)]' },
          ...pendingImages,
        ] as any,
      })
    );
    pendingImages = [];
  };

  for (let i = 0; i < messages.length; i++) {
    const message = messages[i]!;
    const type = message.getType();

    if (type !== 'tool') {
      flushPendingImages();
    }

    if (type === 'tool') {
      if (!Array.isArray(message.content)) {
        prepared.push(message);
        continue;
      }
      const keepImages = keepImageIndices.has(i);
      const tm = message as ToolMessage;
      const blocks = message.content as Array<Record<string, unknown> | string>;

      if (!keepImages) {
        const pruned = blocks.map((b) =>
          isImageBlock(b) ? { type: 'text', text: '[Earlier screenshot omitted to preserve context]' } : b
        );
        const content = stringOnlyTools
          ? pruned.map((b) => (typeof b === 'string' ? b : String((b as { text?: string }).text ?? ''))).join('\n')
          : pruned;
        prepared.push(
          new ToolMessage({
            content: content as any,
            tool_call_id: tm.tool_call_id,
            name: tm.name,
            additional_kwargs: tm.additional_kwargs,
          })
        );
        continue;
      }

      if (stringOnlyTools) {
        const textParts: string[] = [];
        for (const b of blocks) {
          if (typeof b === 'string') {
            textParts.push(b);
          } else if (isImageBlock(b)) {
            pendingImages.push(b);
          } else if (typeof (b as { text?: unknown }).text === 'string') {
            textParts.push((b as { text: string }).text);
          }
        }
        prepared.push(
          new ToolMessage({
            content: textParts.join('\n') || '[Screenshot captured]',
            tool_call_id: tm.tool_call_id,
            name: tm.name,
            additional_kwargs: tm.additional_kwargs,
          })
        );
        continue;
      }

      prepared.push(message);
      continue;
    }

    if (type !== 'ai') {
      prepared.push(message);
      continue;
    }

    const ai = message as AIMessage;
    const sameModel = ai.additional_kwargs.flexcrew_model === targetModel;
    const anthropic = targetModel.startsWith('anthropic:');
    const content = typeof ai.content === 'string' ? ai.content : ai.content.filter(block => {
      if (typeof block === 'string') return true;
      const reasoning = ['thinking', 'redacted_thinking', 'reasoning', 'reasoning_content'].includes(block.type) || block.thought === true;
      if (!reasoning) return true;
      if (!sameModel) return false;
      // An interrupted Claude stream may have visible thinking but no completed signature.
      if (anthropic && block.type === 'thinking') return typeof block.signature === 'string' && block.signature.length > 0;
      return true;
    });
    if (!content.length && !ai.tool_calls?.length) continue;
    if (sameModel && (typeof content === 'string' || content.length === ai.content.length)) {
      prepared.push(message);
      continue;
    }
    const additional_kwargs = { ...ai.additional_kwargs };
    if (!sameModel) for (const field of privateFields) delete additional_kwargs[field];
    prepared.push(new AIMessage({
      ...ai, content, additional_kwargs,
      response_metadata: sameModel ? ai.response_metadata : {},
    }));
  }

  flushPendingImages();
  return prepared;
}

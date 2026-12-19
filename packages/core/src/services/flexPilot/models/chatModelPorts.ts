/**
 * Flex Pilot's model ports (`PlannerModel`, `DecisionModel`) on a LangChain
 * chat model, so any provider FlexCrew supports can plan and decide. Only the
 * message shape lives here; prompts and parsing stay with the planner and
 * the deciders.
 */

import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { extractTextContent } from '../../../utils/messageContent.js';
import { parseVoiceModelId, supportsVisionModel } from '../../voice/voiceModels.js';
import type { DecisionModel } from '../decide/structuredDecider.js';
import type { PlannerImage, PlannerModel } from '../planner/modelPlanner.js';

/** Whether a `provider:model` id names a model that reads images; an unknown provider is assumed not to. */
export function modelCanSee(modelId: string): boolean {
  const { provider, name } = parseVoiceModelId(modelId);
  return provider !== null && supportsVisionModel(provider, name);
}

type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

/** Only data URLs of images go to a model: never a link it would fetch. */
const IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

/** The user message: the text, then each picture after its label. */
export function messageParts(text: string, images: readonly PlannerImage[]): Part[] {
  const parts: Part[] = [{ type: 'text', text }];
  for (const image of images) {
    if (!IMAGE_DATA_URL.test(image.dataUrl)) throw new Error('only image data URLs can be sent to the model');
    parts.push({ type: 'text', text: image.label }, { type: 'image_url', image_url: { url: image.dataUrl } });
  }
  return parts;
}

function messages(system: string, text: string, images: readonly PlannerImage[]) {
  return [new SystemMessage(system), new HumanMessage({ content: messageParts(text, images) })];
}

/**
 * Where a model call is counted: the host runs the call inside the scope whose spending limits,
 * provider limiter and usage totals apply (a chat's `AgentScope`). The call reads the scope when
 * it starts, so only starting it needs to run inside.
 */
export type ModelCallScope = <T>(start: () => T) => T;

/** A planner model streaming from `chat`, its calls started in `scope` when one is given. */
export function chatPlannerModel(chat: BaseChatModel, name: string, vision: boolean, scope?: ModelCallScope): PlannerModel {
  return {
    name,
    vision,
    async *stream(request, signal) {
      const start = () => chat.stream(messages(request.system, request.text, request.images), { signal });
      const stream = await (scope ? scope(start) : start());
      for await (const chunk of stream) {
        const text = extractTextContent(chunk.content);
        if (text) yield text;
      }
    },
  };
}

/**
 * A decision model answering from `chat`, its calls started in `scope` when one is given.
 * Images arrive as frames; `imageOf` turns one into a picture.
 */
export function chatDecisionModel(
  chat: BaseChatModel,
  name: string,
  vision: boolean,
  imageOf: (frame: unknown) => PlannerImage | null,
  scope?: ModelCallScope,
): DecisionModel {
  return {
    name,
    vision,
    // request.maxTokens is not passed on: how a limit is set differs by provider, and the model's own limit applies.
    async ask(request, signal) {
      const images = request.images.map(imageOf).filter((i): i is PlannerImage => i !== null);
      const start = () => chat.invoke(messages(request.system, request.user, images), { signal });
      const reply = await (scope ? scope(start) : start());
      return extractTextContent(reply.content);
    },
  };
}

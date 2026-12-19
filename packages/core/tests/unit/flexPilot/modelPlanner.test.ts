import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { BaseMessage } from '@langchain/core/messages';
import { describe, expect, it } from 'vitest';
import type { DesktopCaptureResult } from '../../../src/types/desktopControl.js';
import { ModelPlanner, PlannerCannotSee, type PlannerModel, type PlannerModelRequest, type PlanRequest } from '../../../src/services/flexPilot/index.js';
import { pilotFrameImage, pilotFrameView, type PilotFrame } from '../../../src/services/flexPilot/desktop/index.js';
import { chatDecisionModel, chatPlannerModel, messageParts, modelCanSee } from '../../../src/services/flexPilot/models/chatModelPorts.js';

const signal = new AbortController().signal;
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function capture(id: string): DesktopCaptureResult {
  return {
    kind: 'desktop_screenshot',
    screenshot_id: id,
    mimeType: 'image/png',
    dataUrl: PNG,
    imageWidth: 1600,
    imageHeight: 1000,
    logicalBounds: { x: 0, y: 0, width: 1600, height: 1000 },
    scaleFactor: 1,
    targetType: 'display',
    capturedAt: 0,
  };
}

const frame: PilotFrame = { capture: capture('s1') };

function fakeModel(name: string, vision = true, reply = ['click 1', '0 20\n']) {
  const asked: PlannerModelRequest[] = [];
  const model: PlannerModel = {
    name,
    vision,
    async *stream(request) {
      asked.push(request);
      yield* reply;
    },
  };
  return { model, asked };
}

const request: PlanRequest = { task: 'find Jev', mode: 'background', frame, turn: 2, maxTurns: 6, feedback: ['last turn failed'], notes: ['search is top right'], confirmed: ['press cmd+f'] };

async function collect(iterable: AsyncIterable<unknown>): Promise<unknown[]> {
  const out: unknown[] = [];
  for await (const x of iterable) out.push(x);
  return out;
}

describe('the model planner', () => {
  it('sends the system prompt, the turn context and the screenshot, and streams the reply', async () => {
    const { model, asked } = fakeModel('openai:gpt-5');
    const planner = new ModelPlanner({ model, platform: 'darwin', view: pilotFrameView, held: () => ['shift'] });
    expect(await collect(planner.plan(request, signal))).toEqual(['click 1', '0 20\n']);
    expect(asked[0].system).toContain('operates a macOS computer');
    expect(asked[0].system).toContain('coordinates are pixels');
    expect(asked[0].system).not.toContain('Marking up the user');
    expect(asked[0].text).toContain('Task: find Jev');
    expect(asked[0].text).toContain('Screenshot: 1600x1000 px');
    expect(asked[0].text).toContain('Held modifiers: shift');
    expect(asked[0].text).toContain('Confirmed commands: press cmd+f');
    expect(asked[0].text).toContain('Feedback: last turn failed');
    expect(asked[0].text).toContain('Your notes: search is top right');
    expect(asked[0].text).toContain('Turn 2 of 6.');
    expect(asked[0].images).toEqual([{ dataUrl: PNG, label: 'Screenshot:' }]);
  });

  it('uses the grid for models that write it, and tells the parser the same', async () => {
    const { model, asked } = fakeModel('google:gemini-3-flash');
    const planner = new ModelPlanner({ model, platform: 'win32', view: pilotFrameView });
    expect(planner.space).toBe('norm1000');
    expect(planner.parserOptions(request)).toEqual({ width: 1600, height: 1000, space: 'norm1000', platform: 'win32' });
    await collect(planner.plan(request, signal));
    expect(asked[0].system).toContain('0-1000 grid');
    expect(asked[0].text).toContain('write every X Y on the 0-1000 grid');
  });

  it('teaches in Guide mode and draws only for a client that can', async () => {
    const { model, asked } = fakeModel('openai:gpt-5');
    await collect(new ModelPlanner({ model, platform: 'darwin', view: pilotFrameView, draw: true }).plan({ ...request, mode: 'guide' }, signal));
    expect(asked[0].system).toContain('Guide mode');
    expect(asked[0].system).toContain('answer "text"');
    expect(asked[0].text).toContain('Mode: guide.');
  });

  it('adds the inspect zoom after the screenshot, labelled', () => {
    const view = pilotFrameView({ capture: capture('s1'), zoom: capture('z1') });
    expect(view?.images.map((i) => i.label)).toEqual(['Screenshot:', expect.stringContaining('Zoom of the region you inspected')]);
    expect(pilotFrameView({ capture: { kind: 'other' } })).toBeNull();
    expect(pilotFrameImage(frame)).toEqual({ dataUrl: PNG, label: 'Screenshot:' });
    expect(pilotFrameImage('frame')).toBeNull();
  });

  it('refuses to plan blind', async () => {
    const blind = new ModelPlanner({ model: fakeModel('ollama:llama3', false).model, platform: 'darwin', view: pilotFrameView });
    await expect(collect(blind.plan(request, signal))).rejects.toThrow(PlannerCannotSee);
    const noFrame = new ModelPlanner({ model: fakeModel('openai:gpt-5').model, platform: 'darwin', view: pilotFrameView });
    await expect(collect(noFrame.plan({ ...request, frame: undefined }, signal))).rejects.toThrow('no screenshot');
    expect(noFrame.parserOptions({ ...request, frame: undefined })).toMatchObject({ space: 'pixels', width: undefined });
  });
});

describe('Flex Pilot model ports on a chat model', () => {
  it('knows which models can see the screen', () => {
    expect(modelCanSee('openai:gpt-5')).toBe(true);
    expect(modelCanSee('anthropic:claude-opus-5-5')).toBe(true);
    expect(modelCanSee('google:gemini-3-flash')).toBe(true);
    expect(modelCanSee('ollama:llama3')).toBe(false);
    expect(modelCanSee('gpt-5')).toBe(false);
    expect(modelCanSee('madeup:vision-model')).toBe(false);
  });

  it('builds the user message as text, then each labelled picture', () => {
    expect(messageParts('hi', [{ dataUrl: PNG, label: 'Screenshot:' }])).toEqual([
      { type: 'text', text: 'hi' },
      { type: 'text', text: 'Screenshot:' },
      { type: 'image_url', image_url: { url: PNG } },
    ]);
  });

  it('never sends a link or another kind of data as a picture', () => {
    for (const url of ['https://example.com/a.png', 'data:text/html;base64,PGh0bWw+', 'data:image/svg+xml;base64,PHN2Zz4=', `${PNG}"onerror`]) {
      expect(() => messageParts('x', [{ dataUrl: url, label: 'x' }]), url).toThrow('only image data URLs');
    }
  });

  it('streams a planner reply and answers a decision through the chat model', async () => {
    const sent: BaseMessage[][] = [];
    const chat = {
      async stream(messages: BaseMessage[]) {
        sent.push(messages);
        return (async function* () {
          yield { content: 'click 1 1\n' };
          yield { content: '' };
          yield { content: [{ type: 'text', text: 'done "ok"\n' }] };
        })();
      },
      async invoke(messages: BaseMessage[]) {
        sent.push(messages);
        return { content: '{"answers":[]}' };
      },
    } as unknown as BaseChatModel;
    const planner = chatPlannerModel(chat, 'openai:gpt-5', true);
    expect(await collect(planner.stream({ system: 'sys', text: 'ctx', images: [{ dataUrl: PNG, label: 'Screenshot:' }] }, signal))).toEqual([
      'click 1 1\n',
      'done "ok"\n',
    ]);
    expect(sent[0][0].content).toBe('sys');
    expect(sent[0][1].content).toHaveLength(3);
    const decider = chatDecisionModel(chat, 'openai:gpt-5-mini', true, pilotFrameImage);
    expect(await decider.ask({ system: 's', user: 'u', images: [frame, 'not a frame'], maxTokens: 800 }, signal)).toBe('{"answers":[]}');
    expect(sent[1][1].content).toHaveLength(3);
  });

  it('starts each planner call inside the scope the host gives, so its usage and limits count', async () => {
    const seen: string[] = [];
    let inScope = false;
    const chat = {
      async stream() {
        seen.push(inScope ? 'in scope' : 'outside');
        return (async function* () {
          yield { content: 'done "ok"\n' };
        })();
      },
    } as unknown as BaseChatModel;
    const scope = <T,>(start: () => T): T => {
      inScope = true;
      try {
        return start();
      } finally {
        inScope = false;
      }
    };
    await collect(chatPlannerModel(chat, 'openai:gpt-5', true, scope).stream({ system: 's', text: 't', images: [] }, signal));
    await collect(chatPlannerModel(chat, 'openai:gpt-5', true).stream({ system: 's', text: 't', images: [] }, signal));
    expect(seen).toEqual(['in scope', 'outside']);
  });

  it('starts each check of a finished task inside the scope it was given', async () => {
    const seen: string[] = [];
    let inScope = false;
    const chat = {
      invoke: async () => {
        seen.push(inScope ? 'in scope' : 'outside');
        return { content: '{"answers":[]}' };
      },
    } as unknown as BaseChatModel;
    const scope = <T,>(start: () => T): T => {
      inScope = true;
      try {
        return start();
      } finally {
        inScope = false;
      }
    };
    const request = { system: 's', user: 'u', images: [], maxTokens: 10 };
    await chatDecisionModel(chat, 'openai:gpt-5', true, pilotFrameImage, scope).ask(request, signal);
    await chatDecisionModel(chat, 'openai:gpt-5', true, pilotFrameImage).ask(request, signal);
    expect(seen).toEqual(['in scope', 'outside']);
  });
});

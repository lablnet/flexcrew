/**
 * The planner on a chat model: each turn sends the system prompt
 * (`pilotSystemPrompt`), the turn context (`buildTurnContext`) and the
 * screenshots, and streams the reply back as it is written. The model is
 * reached through the small `PlannerModel` port; the LangChain adapter is in
 * `models/chatModelPorts.ts`.
 */

import type { DesktopPlatform } from '../../../types/desktopControl.js';
import { pilotSystemPrompt } from '../../../prompts/flexPilot/plannerPrompt.js';
import { coordinateSpaceForModel, type CoordinateSpace, type LineParserOptions } from '../grammar/lineParser.js';
import type { PlannerPort, PlanRequest } from './planRunner.js';
import type { StreamChunk } from './streamGuard.js';
import { buildTurnContext } from './turnContext.js';
import { elementLines, type PilotElements } from '../desktop/elementTable.js';
import type { PilotGuidance } from '../notes/pilotNotes.js';

/** One picture for the model, with what it shows. */
export interface PlannerImage {
  dataUrl: string;
  label: string;
}

export interface PlannerModelRequest {
  system: string;
  text: string;
  images: readonly PlannerImage[];
}

export interface PlannerModel {
  /** The model id, e.g. `openai:gpt-5`; it decides the coordinate space. */
  readonly name: string;
  /** False: the model cannot see screenshots, so it cannot plan. */
  readonly vision: boolean;
  stream(request: PlannerModelRequest, signal: AbortSignal): AsyncIterable<string>;
}

/** What the planner needs from an observed frame: its size and its pictures. */
export interface FrameView {
  width: number;
  height: number;
  images: readonly PlannerImage[];
  /** The numbered controls on this screenshot, when the host read them. */
  elements?: PilotElements;
}

export interface ModelPlannerDeps {
  model: PlannerModel;
  platform: DesktopPlatform;
  /** Reads a frame from the observer; null when it holds no screenshot. */
  view(frame: unknown): FrameView | null;
  /** Modifiers held from earlier turns. */
  held?: () => readonly string[];
  /** The client draws on the overlay. */
  draw?: boolean;
  /** The user's language, as a display name. */
  language?: string;
  /** The user's standing instructions and their notes for the run's app. */
  guidance?: PilotGuidance;
}

export class PlannerCannotSee extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlannerCannotSee';
  }
}

export class ModelPlanner implements PlannerPort {
  /** The space this model writes coordinates in; the line parser must read the same. */
  readonly space: CoordinateSpace;

  constructor(private readonly deps: ModelPlannerDeps) {
    this.space = coordinateSpaceForModel(deps.model.name);
  }

  /** Line parser options for a turn: the frame's size, this model's space, the platform. */
  parserOptions(request: PlanRequest): LineParserOptions {
    const view = this.deps.view(request.frame);
    return { width: view?.width, height: view?.height, space: view ? this.space : 'pixels', platform: this.deps.platform, elements: view?.elements };
  }

  async *plan(request: PlanRequest, signal: AbortSignal): AsyncIterable<StreamChunk> {
    const { model, platform } = this.deps;
    if (!model.vision) throw new PlannerCannotSee(`${model.name} cannot see screenshots; choose a model that can`);
    const view = this.deps.view(request.frame);
    if (!view) throw new PlannerCannotSee('no screenshot for this turn');
    const grid = this.space === 'norm1000';
    const system = pilotSystemPrompt({ platform, guide: request.mode === 'guide', grid, draw: this.deps.draw ?? false, language: this.deps.language ?? '' });
    const text = buildTurnContext({
      task: request.task,
      mode: request.mode,
      turn: request.turn ?? 1,
      maxTurns: request.maxTurns ?? 1,
      frame: { width: view.width, height: view.height },
      grid,
      held: this.deps.held?.(),
      confirmed: request.confirmed,
      feedback: request.feedback,
      notes: request.notes,
      instructions: this.deps.guidance?.instructions,
      appNotes: this.deps.guidance?.appNotes,
      memory: this.deps.guidance?.memory,
      elements: view.elements ? { lines: elementLines(view.elements, view, grid), truncated: view.elements.truncated } : undefined,
    });
    yield* model.stream({ system, text, images: view.images }, signal);
  }
}

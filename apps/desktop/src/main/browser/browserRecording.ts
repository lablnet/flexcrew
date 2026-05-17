import { randomUUID } from 'node:crypto';
import type { StepWrightStep } from '@flexcrew/core/types/datahub.js';
import type { BrowserSession } from './datahubBrowserSession.js';
import { runBrowserDom } from './datahubDocument.js';

/** Append a bounded recording step, coalescing consecutive edits to the same input. */
export function recordBrowserStep(entry: BrowserSession, step: Omit<StepWrightStep, 'id'>): void {
  if (
    !entry.state.recording ||
    entry.state.handoff ||
    entry.state.builder?.picking ||
    entry.builderNavigation ||
    entry.steps.length >= 200
  )
    return;
  const previous = entry.steps.at(-1);
  if (
    step.action === 'input' &&
    previous?.action === 'input' &&
    previous.object === step.object
  ) {
    previous.value = step.value;
    return;
  }
  entry.steps.push({ id: `recorded-${randomUUID()}`, ...step });
}

/** Consume trusted user interactions and pause automation before recording eligible actions. */
export async function drainBrowserRecording(
  entry: BrowserSession,
  pauseIfSelected: () => void,
  publish: () => void
): Promise<void> {
  if (!entry.view.webContents.getURL()) return;
  const events = (await runBrowserDom(entry.view.webContents, 'drain')) as Array<
    { manual?: boolean } & Partial<StepWrightStep>
  >;
  if (events.some(event => event.manual)) pauseIfSelected();
  for (const event of events) {
    if (event.action === 'click' || event.action === 'input')
      recordBrowserStep(entry, {
        action: event.action,
        object_type: 'css',
        object: event.object,
        value: event.value,
        wait: event.wait,
      });
  }
  if (events.length) publish();
}

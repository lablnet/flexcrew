import { BuilderActionSchema, BuilderTemplateRequestSchema } from '@flexcrew/core/types/datahubBuilder.js';
import type { BrowserSession } from './datahubBrowserSession.js';

interface BuilderNavigation {
  pause(): void;
  resume(): Promise<unknown>;
  navigate(url: string): Promise<unknown>;
}

/** Coordinate the human builder through the owning browser's navigation and pause guards. */
export async function applyBuilderAction(entry: BrowserSession, input: unknown, { pause, resume, navigate }: BuilderNavigation) {
  const parsed = BuilderActionSchema.safeParse(input);
  if (!parsed.success)
    throw new Error(
      'This builder action is not supported. Restart the desktop app after updating, then try again.'
    );
  const action = parsed.data;
  if (action.action === 'open-link' || action.action === 'return-source') {
    if (entry.running || entry.state.handoff)
      throw new Error('Finish the current workflow before opening a builder page.');
    const target =
      action.action === 'open-link' ? entry.builder!.linkTarget(action.fieldId) : undefined;
    const url = target?.url ?? entry.state.builder?.sourceUrl;
    if (!url) throw new Error('Select a source-page field first.');
    await entry.builder!.stop();
    // Inspecting the sample is editor activity, not source-page setup to replay for every record.
    entry.builderNavigation = true;
    try {
      await resume();
      await navigate(url);
      entry.builder!.editDetail(
        target ? { ...target, url: entry.view.webContents.getURL() } : undefined
      );
      return;
    } finally {
      entry.builderNavigation = false;
    }
  }
  if (action.action === 'start') {
    if (entry.running || entry.state.handoff)
      throw new Error('Finish or cancel the current workflow before selecting fields.');
    pause();
  }
  await entry.builder!.action(action);
}

export async function prepareBuilderTemplate(entry: BrowserSession, input: unknown, resume: () => Promise<unknown>) {
  const request = BuilderTemplateRequestSchema.parse(input);
  const compiled = entry.builder!.compile(request);
  await entry.builder!.stop();
  await resume();
  entry.builder!.editDetail();
  return { ...compiled, name: request.name };
}

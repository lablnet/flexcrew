import type { createDomPicker } from './picker.js';
import type { createPickerTargets } from './pickerTargets.js';
import type { detectAccessGate } from './accessGate.js';
import type { createDomSelectors } from './selectors.js';
import type { createDomRecording } from './recording.js';
import type { createDomActions } from './actions.js';
import type { DomRuntime, DomWorld } from './types.js';

/**
 * Install the DOM API once per isolated document world.
 * All executable dependencies arrive as factory arguments, not captured module imports.
 */
export function installDataHubDom(
  selectorsFactory: typeof createDomSelectors,
  recordingFactory: typeof createDomRecording,
  actionsFactory: typeof createDomActions,
  accessGate: typeof detectAccessGate,
  pickerTargetsFactory: typeof createPickerTargets,
  pickerFactory: typeof createDomPicker
): void {
  const world = globalThis as DomWorld;
  if (world.__datahub) return;
  const api: DomRuntime = {
    refs: new Map(),
    snapshot: '',
    events: [],
    recording: false,
    run: () => {
      throw new Error('Browser DOM API is not initialized.');
    },
  };
  const selectors = selectorsFactory(api);
  const recording = recordingFactory(api, selectors);
  const run = actionsFactory(api, selectors, recording);
  const picker = pickerFactory(pickerTargetsFactory(selectors));
  api.run = (action, argument) =>
    action.startsWith('picker_')
      ? picker.run(action, argument)
      : action === 'access_gate'
        ? accessGate(Boolean(argument?.includeOffscreen))
        : run(action, argument);
  world.__datahub = api;
}

/** Return serializable operation results/errors from the already-installed page API. */
export function dispatchDomOperation(action: string, argument: unknown = {}) {
  try {
    const api = (globalThis as DomWorld).__datahub;
    if (!api) throw new Error('Browser DOM API is not initialized.');
    return { ok: true, value: api.run(action, argument as Parameters<DomRuntime['run']>[1]) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

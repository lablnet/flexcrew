import { createDomPicker } from './dom/picker.js';
import { createPickerTargets } from './dom/pickerTargets.js';
import { detectAccessGate } from './dom/accessGate.js';
import { createDomSelectors } from './dom/selectors.js';
import { createDomRecording } from './dom/recording.js';
import { createDomActions } from './dom/actions.js';
import { installDataHubDom, dispatchDomOperation } from './dom/runtime.js';

/**
 * Serialize compiled, self-contained factories for Electron's isolated document world.
 * Browser behavior is authored/type-checked as TypeScript; only this transport boundary emits text.
 */
export const DATAHUB_DOM = `(${installDataHubDom.toString()})(${createDomSelectors.toString()},${createDomRecording.toString()},${createDomActions.toString()},${detectAccessGate.toString()},${createPickerTargets.toString()},${createDomPicker.toString()});`;

/** Serialize request arguments as data; callers cannot supply executable browser code. */
export function domOperation(action: string, argument: unknown = {}): string {
  return `${DATAHUB_DOM}\n(${dispatchDomOperation.toString()})(${JSON.stringify(action)},${JSON.stringify(argument)})`;
}

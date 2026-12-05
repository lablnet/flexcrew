/**
 * The Flex Pilot functions offered to live voice models (OpenAI Realtime, Gemini Live): start a
 * desktop task and stop it. Like `run_flexcrew_task` they are not `CoreTool`s; the host runs them
 * through the same Flex Pilot controller as the app's dialog, with its safety checks and questions.
 */
import { PILOT_NAME } from '../../../services/flexPilot/product.js';

export const FLEX_PILOT_TOOL = {
  name: 'flex_pilot',
  description:
    `Ask ${PILOT_NAME} to do something on the user's computer by looking at the screen and using the mouse and keyboard in an app (open a menu, fill in a form, find a setting). It works without taking over the user's pointer, asks the user in the app before anything risky, and refuses password managers and system settings. It returns when the task ends, as JSON: {"ok":true,"status":...,"summary":...} or {"ok":false,"error":...}. Use run_flexcrew_task instead for work on files, code or connected apps.`,
  taskDescription: 'What to do on the screen, in the user\'s own words, complete enough to act on.',
  appDescription: 'The app to work in, e.g. "Notes". Leave it out to work on the whole screen.',
  modeDescription:
    'How it may act: "background" works in the app (the default); "guide" only points at what the user should do; "dry-run" lists the steps and does nothing. It never takes over the user\'s pointer from a call.',
} as const;

export const FLEX_PILOT_STOP_TOOL = {
  name: 'flex_pilot_stop',
  description: `Stop the ${PILOT_NAME} task at once, when the user says stop, wait or cancel. Returns JSON {"ok":true}.`,
} as const;

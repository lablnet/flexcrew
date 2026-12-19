/**
 * What an AI agent is told about Flex Pilot's MCP tools (`flexcrew pilot mcp`). Kept here so the
 * words a model reads live with the other prompts.
 */

export const FLEX_PILOT_MCP_INSTRUCTIONS =
  'Flex Pilot does tasks on the user\'s computer by looking at the screen and using apps, inside the FlexCrew app. ' +
  'Give it one concrete task at a time. It cannot take over the user\'s own pointer from here, it asks the user in FlexCrew before ' +
  'anything risky (sending, deleting, paying), and you cannot answer those questions for the user.';

export const FLEX_PILOT_RUN_TOOL = {
  name: 'flex_pilot_run',
  description:
    'Do a task on this computer with Flex Pilot and return how it ended. Modes: "background" (default) works inside one app ' +
    'without moving the user\'s pointer; "guide" only points and draws on the screen for the user; "dry-run" only plans. ' +
    'Name the app to work in when you know it. Waits up to wait_seconds for the task to end (default 120); if it is still ' +
    'running then, poll flex_pilot_status with the returned id. When the result says waitingForYou, the user must answer a ' +
    'question in FlexCrew. The summary is written by Flex Pilot\'s own model from what it saw on the screen: check it before relying on it.',
  task: 'The task, in plain words, as the user would say it.',
  mode: 'How Flex Pilot may act: background, guide or dry-run.',
  app: 'The app to work in, for example "Notes". Leave out to use the whole screen.',
  waitSeconds: 'How long to wait for the task to end, 0 to 600 seconds.',
} as const;

export const FLEX_PILOT_STATUS_TOOL = {
  name: 'flex_pilot_status',
  description: 'How a Flex Pilot task is going: running (with its phase and steps), finished (with its result) or unknown. Without an id: the task running now, if any.',
  id: 'The id flex_pilot_run returned.',
} as const;

export const FLEX_PILOT_STOP_TOOL_MCP = {
  name: 'flex_pilot_stop',
  description: 'Stop the task Flex Pilot is doing now. Nothing more is clicked or typed.',
} as const;

/** Prompt text for Plan mode and `present_plan`. */

export const PRESENT_PLAN_TOOL_DESCRIPTION =
  'Show the user your plan and ask them to approve it. Use it only in Plan mode, once you have read enough to plan the work. ' +
  'Write "plan" as Markdown the user can act on: what you will change (files and why), in what order, how you will check it, and anything risky or uncertain. Be concrete; do not include code dumps. ' +
  'If the user approves, Plan mode ends and you carry out the plan. If they do not, stay in Plan mode: ask what to change or revise the plan and present it again. ' +
  'Never treat a plan as approved unless this tool says so.';

/** Added to the per-turn context while the chat is in Plan mode. */
export const PLAN_MODE_NOTE =
  'Plan mode is ON for this chat. You may read files, search, browse and ask questions, but you cannot change files or run commands: those are blocked until the user approves a plan. ' +
  'Investigate first, then call present_plan with a concrete plan. Do not ask the user to switch modes and do not try to work around the block.';

/** Added to the per-turn context while file edits are approved automatically. */
export const ACCEPT_EDITS_MODE_NOTE =
  'Accept edits is ON for this chat: file edits are applied without asking the user each time. Commands and other actions still ask. Keep edits within what the user asked for.';

/** Added to the per-turn context in Auto mode. */
export const AUTO_MODE_NOTE =
  'Auto mode is ON for this chat: file edits are applied without asking, and each shell command is checked before it runs. Low-risk commands run at once; others ask the user first. ' +
  'Run one plain command at a time (no chained installs-and-deploys), stay inside the project folder, and never try to phrase a command so that it avoids the check.';

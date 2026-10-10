/** What the model is told about asking to be woken later. */
import { WAKE_UP_LIMITS } from '../../../services/agent/wakeUps.js';

/** Tool description for wake_me_later. */
export const WAKE_ME_LATER_TOOL_DESCRIPTION =
  `Ask to be woken after some minutes (${WAKE_UP_LIMITS.minMinutes} to ${WAKE_UP_LIMITS.maxMinutes}) to continue something that is not ready yet: a deploy still rolling out, a CI run, a review you were told to look at again. ` +
  'You are woken with a message that starts with "[Background work finished]" and carries your note, so write the note for a reader with no memory of now: what to check, how, and what to do with each result. ' +
  'After calling it, tell the user what you are waiting for and end your turn; do not sleep or poll meanwhile. ' +
  'A chat has one wake-up: setting another replaces it. It is cancelled when the user presses Stop. If the user has sent you somewhere else by the time you are woken, say what the check found in a line and carry on with what they asked. ' +
  'Do not use it for a command you started yourself: you are told when a background command ends, and watch_background_task tells you when it prints something.';

/** Tool description for watch_background_task. */
export const WATCH_BACKGROUND_TASK_TOOL_DESCRIPTION =
  'Ask to be woken when a background command prints a given text, without waiting for it to end: a dev server printing that it is ready, a build reaching a stage, a log line with an error. ' +
  `Give the task id, the exact text (case matters, up to ${WAKE_UP_LIMITS.watchTextChars} characters) and a time limit in seconds (default ${WAKE_UP_LIMITS.defaultWatchSeconds}). ` +
  'You are woken with a message that starts with "[Background work finished]" either when the text appears or when the time runs out. If the command ends first you are told about that instead. ' +
  'After calling it, carry on with other work or end your turn; do not poll the output yourself.';

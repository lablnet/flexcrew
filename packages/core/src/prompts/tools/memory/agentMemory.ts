/** What the model is told about its own memory. */
import { MEMORY_LIMITS, MEMORY_TYPES } from '../../../services/memory/agentMemory.js';

/** Tool description for save_memory. */
export const SAVE_MEMORY_TOOL_DESCRIPTION =
  'Save one small note to your memory, so a later chat starts knowing it. Save only what would change how you work next time and stays true across tasks:\n' +
  '- feedback: an approach the user corrected or steered you away from, or a way of working they confirmed. Include the why.\n' +
  '- user: who the user is and what they prefer (their role, how they like answers).\n' +
  '- project: a goal, constraint or decision that the code and the Git history do not show.\n' +
  '- reference: where something lives outside the project (a dashboard, a ticket, a document).\n' +
  'Do not save what the repository already records (code structure, past fixes), the status of the current task, a summary of what you just did, or anything you are unsure will hold. Never save passwords, keys or tokens. ' +
  `One fact per note, up to ${MEMORY_LIMITS.contentChars} characters. Before saving, check your memory list: update the note that covers it (same name) instead of adding a second one. Types: ${MEMORY_TYPES.join(', ')}. A note is kept for this project unless you give scope "user": use that for what is about the person and holds in every project. A chat that works in no project keeps only user notes.`;

/** Tool description for read_memory. */
export const READ_MEMORY_TOOL_DESCRIPTION =
  'Read one note from your memory by its name (the names are listed in the context). The note is your own earlier writing: it was true when written, so check anything it names (a file, a command) before relying on it.';

/** Tool description for delete_memory. */
export const DELETE_MEMORY_TOOL_DESCRIPTION =
  'Delete a note from your memory: one that turned out to be wrong, that the user asked you to forget, or that no longer applies.';

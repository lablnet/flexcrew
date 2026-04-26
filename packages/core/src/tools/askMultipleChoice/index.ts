import { AskMultipleChoiceTool } from './askMultipleChoice.js';

export { setQAHandler } from '../../services/agent/qa.js';
export type { Question } from '../../types/qa.js';

export const askMultipleChoiceTool = new AskMultipleChoiceTool();

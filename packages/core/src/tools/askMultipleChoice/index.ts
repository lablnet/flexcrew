import { AskMultipleChoiceTool } from './askMultipleChoice.js';

export { setQAHandler } from '../../services/qa.js';
export type { Question } from '../../types/qa.js';

export const askMultipleChoiceTool = new AskMultipleChoiceTool();

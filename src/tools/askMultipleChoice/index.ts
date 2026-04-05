import { AskMultipleChoiceTool, setQAHandler } from './askMultipleChoice.js';

export { setQAHandler };
export type { Question } from '../../types/qa.js';

export const askMultipleChoiceTool = new AskMultipleChoiceTool();

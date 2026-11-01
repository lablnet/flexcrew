import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getQAHandler } from '../../services/agent/qa.js';

const askMultipleChoiceSchema = z.object({
  questions: z.array(
    z.object({
      id: z.string().describe('Unique identifier for this question'),
      question: z.string().describe('The clarifying question text'),
      options: z
        .array(z.string())
        .optional()
        .describe('List of options the user can select. Omit or leave empty for a free-text input question.'),
      inputType: z
        .enum(['text', 'file'])
        .optional()
        .describe('For free-text questions: "text" (default) or "file" (adds a Browse button to select a local file path, e.g. an SSH key file).'),
      placeholder: z
        .string()
        .optional()
        .describe('Short example or hint shown inside the input for free-text questions.'),
      optional: z
        .boolean()
        .optional()
        .describe('Set true for free-text questions the user may leave blank (e.g. default port or optional jump host).'),
    })
  ).describe('The list of questions to ask the user')
});

export class AskMultipleChoiceTool extends CoreTool<typeof askMultipleChoiceSchema> {
  name = 'ask_multiple_choice';
  description =
    'Ask the user interactive clarifying questions (multiple-choice, short free-text, or local file-path picker) before proceeding. ' +
    'Provide `options` for multiple-choice questions, or omit `options` for a free-text input (use `inputType: "file"` when asking for a local file path so the UI offers a Browse picker, plus optional `placeholder` and `optional: true`). ' +
    'Never ask for passwords or private key contents through this tool. ' +
    'Returns a JSON string mapping each question ID to the user\'s answer (empty string if skipped).';
  schema = askMultipleChoiceSchema;

  async _call({ questions }: z.infer<typeof askMultipleChoiceSchema>): Promise<string> {
    const qaHandler = getQAHandler();
    if (!qaHandler) {
      return (
        '[ERROR] ask_multiple_choice requires an interactive UI (desktop or TUI). ' +
        'No Q&A handler is registered — ask the user in plain text instead of using this tool.'
      );
    }

    try {
      const answers = await qaHandler(questions);
      return JSON.stringify(answers);
    } catch (e: any) {
      return `[ERROR] Q&A session failed: ${e.message || e}`;
    }
  }
}

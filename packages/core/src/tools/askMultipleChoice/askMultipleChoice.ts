import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getQAHandler } from '../../services/agent/qa.js';

const askMultipleChoiceSchema = z.object({
  questions: z.array(
    z.object({
      id: z.string().describe('Unique identifier for this question'),
      question: z.string().describe('The clarifying question text'),
      options: z.array(z.string()).describe('List of options the user can select')
    })
  ).describe('The list of questions to ask the user')
});

export class AskMultipleChoiceTool extends CoreTool<typeof askMultipleChoiceSchema> {
  name = 'ask_multiple_choice';
  description = 'Ask the user multiple-choice clarifying questions before proceeding to build the plan. Returns the selected answers as a JSON string mapping question ID to selected option.';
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

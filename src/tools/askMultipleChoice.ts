import { tool } from '@langchain/core/tools';
import { z } from 'zod';

export interface Question {
  id: string;
  question: string;
  options: string[];
}

export type QAResolvers = (questions: Question[]) => Promise<Record<string, string>>;

let _qaHandler: QAResolvers | null = null;

export function setQAHandler(handler: QAResolvers): void {
  _qaHandler = handler;
}

export const askMultipleChoiceTool = tool(
  async ({ questions }) => {
    if (!_qaHandler) {
      // Fallback if no TUI handler is registered (e.g. headless)
      // We just pick the first option for each question
      const fallbackAnswers: Record<string, string> = {};
      for (const q of questions) {
        fallbackAnswers[q.id] = q.options[0] || '';
      }
      return JSON.stringify(fallbackAnswers);
    }

    try {
      const answers = await _qaHandler(questions);
      return JSON.stringify(answers);
    } catch (e: any) {
      return `[ERROR] Q&A session failed: ${e.message || e}`;
    }
  },
  {
    name: 'ask_multiple_choice',
    description: 'Ask the user multiple-choice clarifying questions before proceeding to build the plan. Returns the selected answers as a JSON string mapping question ID to selected option.',
    schema: z.object({
      questions: z.array(
        z.object({
          id: z.string().describe('Unique identifier for this question'),
          question: z.string().describe('The clarifying question text'),
          options: z.array(z.string()).describe('List of options the user can select')
        })
      ).describe('The list of questions to ask the user')
    })
  }
);

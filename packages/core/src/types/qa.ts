export interface Question {
  id: string;
  question: string;
  /** Optional longer text shown above the options (Markdown), such as a plan to approve. */
  detail?: string;
  options: string[];
}

export type QAResolvers = (questions: Question[]) => Promise<Record<string, string>>;
export interface Question {
  id: string;
  question: string;
  options: string[];
}

export type QAResolvers = (questions: Question[]) => Promise<Record<string, string>>;
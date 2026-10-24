export interface Question {
  id: string;
  question: string;
  /** Optional longer text shown above the options (Markdown), such as a plan to approve. */
  detail?: string;
  /** Choices to pick from. Omit or leave empty for a free-text input question. */
  options?: string[];
  /** Input control for free-text questions: 'text' (default) or 'file' (shows a Browse file picker). */
  inputType?: 'text' | 'file';
  /** Example or hint shown in the input for free-text questions. */
  placeholder?: string;
  /** When true, the user can skip a free-text question and leave it blank. */
  optional?: boolean;
}

export type QAResolvers = (questions: Question[]) => Promise<Record<string, string>>;
const NAMES: Record<string, string> = { write_file: 'Write files in a workspace' };

/** Plain-language name of a remembered tool. */
export const approvalRuleLabel = (tool: string): string => NAMES[tool] ?? tool;

export const APPROVAL_MODES: ReadonlyArray<{ value: 'ask' | 'smart' | 'auto'; label: string; hint: string }> = [
  { value: 'ask', label: 'Ask first', hint: 'Confirm file writes and deletes, sandbox commands and connector calls in the chat.' },
  { value: 'smart', label: 'Smart', hint: 'Run file writes and read-only commands (ls, cat, grep, git status…) without asking; still ask for deletes, other commands and connector calls.' },
  { value: 'auto', label: 'Never ask', hint: 'Let the agent run everything without asking. Use only in workspaces you can afford to lose.' },
];

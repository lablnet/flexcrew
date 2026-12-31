export const EDIT_TOOLS = [
  'write_file',
  'edit_file',
  'apply_proposed_edit',
  'apply_search_replace',
] as const;

/** The model used when neither settings, `.env` nor `--model` names one. */
export const DEFAULT_MODEL = 'anthropic:claude-sonnet-5-6';

export const DEFAULT_AGENT_CONFIG = {
  model: DEFAULT_MODEL,
  temperature: 0.2,
  projectRoot: process.cwd(),
  contextWindow: 128000,
  autoApproveEdits: false,
  autoApproveShell: false,
  respectGitignore: true,
  maxFileReadLines: 2000,
  stream: true,
  showTokenUsage: true,
  persistHistory: false,
  headless: false,
  theme: 'classic' as const,
  autoCompact: true,
  autoCompactThreshold: 0.85,
};

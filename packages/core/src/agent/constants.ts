export const EDIT_TOOLS = [
  'write_file',
  'edit_file',
  'apply_proposed_edit',
  'apply_search_replace',
] as const;

export const DEFAULT_AGENT_CONFIG = {
  model: 'anthropic:claude-3-5-sonnet-20241022',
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

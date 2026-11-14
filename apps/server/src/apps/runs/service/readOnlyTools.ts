import type { AgentTool } from './agentLoop.js';

/** Tools that only read or search, never change the user's data. Shared by sub-agents and unattended scheduled runs. */
export const READ_ONLY_TOOLS: ReadonlySet<string> = new Set(['list_files', 'read_file', 'web_search', 'read_url', 'list_skills', 'use_skill', 'read_memory', 'list_diagrams', 'read_diagram', 'list_designs', 'read_design', 'list_datasets', 'read_dataset', 'list_holdings']);

/** The tools from `available` that are on the read-only list and need no approval. */
export const readOnlyTools = (available: readonly AgentTool[]): AgentTool[] => available.filter((entry) => READ_ONLY_TOOLS.has(entry.tool.name) && !entry.approval);

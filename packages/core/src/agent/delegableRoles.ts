import type { AgentRole } from '../types/agent.js';

/**
 * Roles that can run as isolated subagents. Finance/DataHub/Design depend on
 * desktop-owned bindings (workspace snapshot, browser, canvas) and are excluded.
 * Kept in a dependency-free module so tool schemas can use it during import.
 */
export const DELEGABLE_ROLES = [
  'coding',
  'cowork',
  'research',
  'explore',
  'review',
  'test-runner',
  'chat',
  'integration',
  'email',
  'calendar',
  'meetings',
  'crm',
] as const satisfies readonly AgentRole[];
export type DelegableRole = (typeof DELEGABLE_ROLES)[number];

/** How many subagents of one chat work at the same time; further ones wait for a free slot. */
export const MAX_PARALLEL_SUBAGENTS = 4;

/**
 * What each role is for, in the words the delegating model reads when it picks one. A role
 * without a clear "use me when" line does not get picked, so every delegable role must have one.
 */
export const DELEGABLE_ROLE_GUIDE: Record<DelegableRole, string> = {
  explore:
    'read-only search and reading across many files or folders. Returns where things are and how they work, with file paths. Cannot edit, run commands or use the web.',
  review:
    'read-only audit of code or documents for defects, gaps and risks. Returns findings by severity, each with file evidence.',
  research: 'web research plus reading local files. Returns a report with sources.',
  'test-runner': 'runs tests, type checks, linters and scripts. Reports what failed. Does not edit files.',
  coding: 'changes code, runs commands and uses git.',
  cowork: 'documents, spreadsheets, slide decks and file organization.',
  chat: 'answers a question from read-only tools. Rarely the right choice; prefer explore or research.',
  integration: 'work in connected apps that fits no single helper below.',
  email: 'reading and drafting email through the connected mail app.',
  calendar: 'calendar events and availability through the connected calendar.',
  meetings: 'meeting notes and recordings through the connected meeting app.',
  crm: 'contacts, deals and records through the connected CRM.',
};

/** The tools that start or continue a subagent. A subagent never gets them (one level only). */
export const SUBAGENT_TOOL_NAMES = ['spawn_subagent', 'message_subagent'] as const;

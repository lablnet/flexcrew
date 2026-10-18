/**
 * Agent role presets: tool allowlists, system prompts, and policy application.
 */
import { AgentConfig } from '../types/core.js';
import { AgentMode, AgentRole } from '../types/agent.js';
import { RolePolicy } from '../types/role.js';
import { SKILL_READ_TOOL_NAMES } from '../services/skills/SkillToolNames.js';
import {
  INTEGRATION_ROLES,
  INTEGRATION_TOOLS,
  integrationPrompt,
  coworkConnectorPrompt,
} from '../services/connectors/agentPolicy.js';
import {
  getChatRolePrompt,
  getCodingRolePrompt,
  getCoworkRolePrompt,
  getDesignRolePrompt,
  getDiagramRolePrompt,
  getDatahubRolePrompt,
  getFinanceRolePrompt,
  getResearchRolePrompt,
  getExploreRolePrompt,
  getReviewRolePrompt,
  getTestRunnerRolePrompt,
  getServerRolePrompt,
} from '../prompts/tools/roles/index.js';
import { SERVER_TOOL_NAMES } from '../tools/server/serverToolNames.js';

const GIT_TOOLS = [
  'git_status',
  'git_diff',
  'git_add',
  'git_commit',
  'git_push',
  'git_branch',
  'git_checkout',
  'git_stash',
  'git_stash_pop',
  'git_show',
  'git_blame',
  'git_log',
  'git_diff_staged',
];

const CODE_EDIT_TOOLS = [
  'edit_file',
  'write_file',
  'propose_edit',
  'apply_proposed_edit',
  'undo_shell_edit',
  'apply_search_replace',
  'delete_path',
  'move_path',
  'rename_symbol',
];

const CODE_INTEL_WRITE = ['rename_symbol'];

const DATAHUB_TEMPLATE_TOOLS = [
  'validate_template',
  'discover_and_extract',
  'save_template',
  'get_template',
  'run_template',
  'list_datasets',
  'diff_datasets',
  'export_dataset',
];

const DIAGRAM_STUDIO_TOOLS = [
  'read_diagram', 'update_diagram', 'validate_mermaid', 'export_diagram',
];

const DESIGN_STUDIO_TOOLS = [
  'update_design_canvas', 'read_design_canvas', 'validate_design', 'find_design_overlaps', 'export_design', 'place_reference_image',
];

const COWORK_DISALLOWED = [
  'mcp_call',
  ...GIT_TOOLS,
  ...CODE_EDIT_TOOLS,
  ...CODE_INTEL_WRITE,
  ...DATAHUB_TEMPLATE_TOOLS,
  ...DIAGRAM_STUDIO_TOOLS,
  ...DESIGN_STUDIO_TOOLS,
  'run_tests',
  'typecheck',
  'lint',
  'run_project_script',
];

const DESIGN_ALLOWED = [
  ...DESIGN_STUDIO_TOOLS,
  'web_search',
  'read_url',
  'read_file',
  'list_files',
  'file_info',
  'read_project_memory',
  'write_project_memory',
  'ask_multiple_choice',
  'plan_task',
  'update_todos',
  ...SKILL_READ_TOOL_NAMES,
];

const DIAGRAM_ALLOWED = [
  ...DIAGRAM_STUDIO_TOOLS,
  'web_search', 'read_url', 'read_file', 'list_files', 'project_tree', 'file_info',
  'text_search', 'filename_search', 'symbol_search', 'glob_find',
  'read_project_memory', 'write_project_memory', 'ask_multiple_choice',
  'plan_task', 'update_todos', ...SKILL_READ_TOOL_NAMES,
];

const CHAT_ALLOWED = [
  'web_search',
  'read_url',
  'read_file',
  'text_search',
  'filename_search',
  'symbol_search',
  'glob_find',
  'list_files',
  'project_tree',
  'file_info',
  'read_env_example',
  'read_project_memory',
  // Its own notes about the user (`services/memory/`); a plain Chat has no project memory.
  'save_memory',
  'read_memory',
  'delete_memory',
  'list_mcp_servers',
  'system_info',
  'detect_project_type',
  'list_project_scripts',
  'parse_diagnostics',
  'git_status',
  'git_diff',
  'git_diff_staged',
  'git_log',
  'git_show',
  'git_blame',
  'ask_multiple_choice',
  'delegate_to_agent',
  ...SKILL_READ_TOOL_NAMES,
];

const RESEARCH_ALLOWED = [
  'web_search',
  'read_url',
  'read_file',
  'text_search',
  'filename_search',
  'list_files',
  'project_tree',
  'read_project_memory',
  'ask_multiple_choice',
  ...SKILL_READ_TOOL_NAMES,
];

/** Read-only navigation: find and read, never write, run or reach the network. */
const EXPLORE_ALLOWED = [
  'code_index',
  'read_file',
  'text_search',
  'filename_search',
  'symbol_search',
  'glob_find',
  'list_files',
  'project_tree',
  'file_info',
  'git_status',
  'git_diff',
  'git_log',
  'git_show',
  'git_blame',
  'read_project_memory',
];

/**
 * Tool rounds a read-only specialist gets. Reviewing or mapping a whole app needs far more than
 * a dozen reads; the chat's own spending limits still apply to every model call it makes.
 */
const READ_ONLY_SPECIALIST_ROUNDS = 40;

const REVIEW_ALLOWED = [
  'code_index',
  'report_findings',
  'read_file',
  'text_search',
  'filename_search',
  'symbol_search',
  'glob_find',
  'list_files',
  'project_tree',
  'git_diff',
  'git_status',
  'git_log',
  'git_show',
  'parse_diagnostics',
  'read_project_memory',
  'ask_multiple_choice',
];

const TEST_RUNNER_ALLOWED = [
  'run_shell',
  'sandboxed_run',
  'run_tests',
  'typecheck',
  'lint',
  'list_project_scripts',
  'run_project_script',
  'read_file',
  'text_search',
  'get_background_task_output',
  'list_background_tasks',
];

/**
 * The Server agent's whole toolset: its own server tools (given only to it, `agent/graph/builder.ts`),
 * `run_shell` on the machine, web lookups, questions, planning and its notes about this machine. No
 * tool reaches this computer's files, Git, connectors, plugins or other agents.
 */
export const SERVER_ALLOWED = [
  ...SERVER_TOOL_NAMES,
  'run_shell',
  'web_search',
  'read_url',
  'ask_multiple_choice',
  'plan_task',
  'update_todos',
  'read_project_memory',
  'write_project_memory',
];

/**
 * Relative capability of each role (higher = more powerful). Handing work to a
 * higher-privilege role than the caller's needs explicit user approval.
 *
 * @since 0.1.0
 */
export const ROLE_PRIVILEGE: Record<AgentRole, number> = {
  integration: 2,
  email: 2,
  calendar: 2,
  meetings: 2,
  crm: 2,
  chat: 1,
  research: 1,
  explore: 1,
  review: 1,
  finance: 1,
  datahub: 2,
  design: 2,
  diagram: 2,
  'test-runner': 2,
  cowork: 3,
  coding: 4,
  // It changes machines other people may depend on, so handing work to it always asks (`delegate_to_server`).
  server: 4,
};

/**
 * Default policies for each specialist role.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export const ROLE_POLICIES: Record<AgentRole, RolePolicy> = {
  ...(Object.fromEntries(
    INTEGRATION_ROLES.map((role) => [
      role,
      {
        role,
        allowedTools: INTEGRATION_TOOLS,
        appendSystemPrompt: integrationPrompt(role),
        maxToolCalls: 20,
      },
    ])
  ) as Record<'integration' | 'email' | 'calendar' | 'meetings' | 'crm', RolePolicy>),
  coding: {
    role: 'coding',
    appendSystemPrompt: getCodingRolePrompt(),
    disallowedTools: ['delegate_to_coding', ...DATAHUB_TEMPLATE_TOOLS, ...DIAGRAM_STUDIO_TOOLS, ...DESIGN_STUDIO_TOOLS],
  },
  chat: {
    role: 'chat',
    appendSystemPrompt: getChatRolePrompt(),
    allowedTools: CHAT_ALLOWED,
    disallowedTools: [
      ...GIT_TOOLS.filter((t) => !CHAT_ALLOWED.includes(t)),
      ...CODE_EDIT_TOOLS,
      ...CODE_INTEL_WRITE,
      'run_shell',
      'sandboxed_run',
      'run_tests',
      'typecheck',
      'lint',
      'run_project_script',
      'spawn_subagent',
      'message_subagent',
      'delegate_to_coding',
      'delegate_to_cowork',
      'delegate_to_server',
      'write_project_memory',
      'organize_folder',
      'export_deliverable',
      'create_spreadsheet',
      'create_document',
      'create_presentation',
      'http_request',
      'open_url',
      'copy_to_clipboard',
      'desktop_notify',
      'mcp_call',
      'plan_task',
      'update_todos',
    ],
    maxToolCalls: 15,
  },
  cowork: {
    role: 'cowork',
    appendSystemPrompt: [getCoworkRolePrompt(), coworkConnectorPrompt()].join('\n\n'),
    disallowedTools: [...COWORK_DISALLOWED, 'delegate_to_cowork', 'run_shell'],
  },
  design: {
    role: 'design',
    appendSystemPrompt: getDesignRolePrompt(),
    allowedTools: DESIGN_ALLOWED,
    disallowedTools: [
      ...GIT_TOOLS,
      ...CODE_EDIT_TOOLS,
      ...CODE_INTEL_WRITE,
      ...DIAGRAM_STUDIO_TOOLS,
      'run_shell',
      'sandboxed_run',
      'spawn_subagent',
      'message_subagent',
      'delegate_to_coding',
      'delegate_to_cowork',
      'delegate_to_server',
      'organize_folder',
      'export_deliverable',
      'create_spreadsheet',
      'create_document',
      'create_presentation',
    ],
    maxToolCalls: 25,
  },
  diagram: {
    role: 'diagram',
    appendSystemPrompt: getDiagramRolePrompt(),
    allowedTools: DIAGRAM_ALLOWED,
    disallowedTools: [
      ...GIT_TOOLS,
      ...CODE_EDIT_TOOLS,
      ...CODE_INTEL_WRITE,
      ...DESIGN_STUDIO_TOOLS,
      'run_shell',
      'sandboxed_run',
      'spawn_subagent',
      'message_subagent',
      'delegate_to_coding',
      'delegate_to_cowork',
      'delegate_to_server',
      'organize_folder',
      'export_deliverable',
      'create_spreadsheet',
      'create_document',
      'create_presentation',
    ],
    maxToolCalls: 25,
  },
  research: {
    role: 'research',
    appendSystemPrompt: getResearchRolePrompt(),
    allowedTools: RESEARCH_ALLOWED,
    maxToolCalls: READ_ONLY_SPECIALIST_ROUNDS,
  },
  explore: {
    role: 'explore',
    appendSystemPrompt: getExploreRolePrompt(),
    allowedTools: EXPLORE_ALLOWED,
    maxToolCalls: READ_ONLY_SPECIALIST_ROUNDS,
  },
  review: {
    role: 'review',
    appendSystemPrompt: getReviewRolePrompt(),
    allowedTools: REVIEW_ALLOWED,
    maxToolCalls: READ_ONLY_SPECIALIST_ROUNDS,
  },
  'test-runner': {
    role: 'test-runner',
    appendSystemPrompt: getTestRunnerRolePrompt(),
    allowedTools: TEST_RUNNER_ALLOWED,
    maxToolCalls: 25,
  },
  finance: {
    role: 'finance',
    appendSystemPrompt: getFinanceRolePrompt(),
    allowedTools: ['finance_analyze', 'finance_propose_edit', 'finance_market', 'ask_multiple_choice'],
    maxToolCalls: 25,
  },
  datahub: {
    role: 'datahub',
    appendSystemPrompt: getDatahubRolePrompt(),
    allowedTools: [
      'validate_template',
      'datahub_browser',
      'discover_and_extract',
      'save_template',
      'get_template',
      'run_template',
      'list_datasets',
      'diff_datasets',
      'export_dataset',
      'web_search',
      'read_url',
      'ask_multiple_choice',
      // Hand a task on a saved machine (say, the server that hosts the scraped data) to the Server agent.
      'delegate_to_server',
    ],
    disallowedTools: [
      ...GIT_TOOLS,
      ...CODE_EDIT_TOOLS,
      ...CODE_INTEL_WRITE,
      'run_shell',
      'sandboxed_run',
    ],
    maxToolCalls: 25,
  },
  server: {
    role: 'server',
    appendSystemPrompt: getServerRolePrompt(),
    allowedTools: SERVER_ALLOWED,
    maxToolCalls: 60,
  },
};

/**
 * Map UI agent mode to the default specialist role.
 *
 * @param mode Agent mode (build, cowork, chat, design, or datahub)
 * @returns Corresponding agent role
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function inferRoleFromMode(mode: AgentMode): AgentRole {
  if (mode === 'cowork') return 'cowork';
  if (mode === 'chat') return 'chat';
  if (mode === 'design') return 'design';
  if (mode === 'diagram') return 'diagram';
  if (mode === 'datahub') return 'datahub';
  if (mode === 'finance') return 'finance';
  if (mode === 'server') return 'server';
  return 'coding';
}

/**
 * Merge role policy into an agent config (tools, prompts, history flags).
 *
 * @param role Specialist role to apply
 * @param config Base agent configuration
 * @returns Config with role policy merged
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function applyRolePolicy(role: AgentRole, config: AgentConfig): AgentConfig {
  const policy = ROLE_POLICIES[role];
  const disallowed = new Set([
    ...(config.disallowedTools ?? []).map((t) => t.toLowerCase()),
    ...(policy.disallowedTools ?? []).map((t) => t.toLowerCase()),
  ]);

  const parts = [config.appendSystemPrompt, policy.appendSystemPrompt].filter(Boolean);

  return {
    ...config,
    role,
    // Connector names are discovered dynamically. Retain user limits separately from the host baseline.
    allowedTools: INTEGRATION_ROLES.includes(role)
      ? config.allowedTools
      : (policy.allowedTools ?? config.allowedTools),
    disallowedTools: [...disallowed],
    appendSystemPrompt: parts.join('\n\n') || undefined,
    persistHistory: config.isSubagent ? false : config.persistHistory,
  };
}

/**
 * Build an isolated subagent config from a parent config and role.
 *
 * @param parent Parent agent configuration
 * @param role Specialist role for the subagent
 * @returns Subagent configuration with ephemeral session
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function createSubagentConfig(parent: AgentConfig, role: AgentRole): AgentConfig {
  const id = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return applyRolePolicy(role, {
    ...parent,
    sessionName: id,
    isSubagent: true,
    persistHistory: false,
    role,
  });
}

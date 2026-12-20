import { SKILL_CONFIDENTIALITY_POLICY } from './SkillProtection.js';
import { ROLE_POLICIES, ROLE_PRIVILEGE } from '../../agent/roles.js';
import { getAllTools } from '../../tools/registry.js';
import type { AgentRole } from '../../types/agent.js';

/** One-line purpose of each agent. `Record<AgentRole, …>` forces an entry for every new role. */
const ROLE_PURPOSE: Record<AgentRole, string> = {
  integration: 'Cowork helper for SaaS connector workflows with inherited access limits.',
  email: 'Cowork connector helper for email workflows; inherits the parent access limits.',
  calendar: 'Cowork connector helper for calendar workflows; inherits the parent access limits.',
  meetings: 'Cowork connector helper for meeting workflows; inherits the parent access limits.',
  crm: 'Cowork connector helper for CRM workflows; inherits the parent access limits.',
  coding: 'Full software engineering: edit code, run git/tests/shell, delegate.',
  cowork:
    'Knowledge work: documents, files, research, and connected email/calendar/meeting/CRM workflows; no code edits or git.',
  chat: 'Read-only conversation and research over the workspace; cannot write files or run commands.',
  design: 'Design canvas, layout and visual assets.',
  diagram: 'Mermaid diagram studio: architecture, flowcharts, sequence, ER, and state diagrams.',
  research: 'Read-only web/file research subagent.',
  explore: 'Read-only subagent that finds and reads code and files and reports where things are.',
  review: 'Read-only code-review subagent (diffs, history, diagnostics).',
  'test-runner': 'Runs tests, lint and typecheck; cannot edit files.',
  datahub: 'Structured web data extraction through the isolated browser; no filesystem or shell.',
  finance: 'Read-only cash analysis over the saved finance workspace snapshot.',
};

const HANDOFF_TOOLS = [
  'delegate_to_agent',
  'switch_agent',
  'delegate_to_coding',
  'delegate_to_cowork',
  'spawn_subagent',
  'message_subagent',
];
const SKILL_TOOLS = ['use_skill', 'read_skill_resource', 'search_skills', 'run_skill_script'];
/** The built-in skill that describes the app (`packages/core/skills/flexcrew-app`). */
export const APP_GUIDE_SKILL = 'flexcrew-app';

/**
 * Generate the always-loaded `flexcrew` global skill for one agent role.
 *
 * It is derived from the live role policies and tool registry so it cannot
 * drift from the code. The active agent gets its exact tool list; other agents
 * appear only as a purpose line, preserving per-agent isolation.
 *
 * @param role Active agent role
 * @param compact Leave out the tool name list (a small context window already gets the schemas
 *   and the "Tools you can load" catalog), which would only repeat them
 */
export function buildFlexCrewGlobalSkill(role: AgentRole, compact = false): string {
  const policy = ROLE_POLICIES[role];
  const tools = getAllTools(policy.allowedTools, policy.disallowedTools)
    .map((t) => t.name)
    .sort();
  const has = (name: string) => tools.includes(name);

  const agentLines = (Object.keys(ROLE_PURPOSE) as AgentRole[]).map(
    (r) =>
      `- ${r}${r === role ? ' (you)' : ''} [privilege ${ROLE_PRIVILEGE[r]}]: ${ROLE_PURPOSE[r]}`
  );

  const handoffs = HANDOFF_TOOLS.filter(has);
  const handoffSection = handoffs.length
    ? [
        '### Handing work to another agent',
        `Available: ${handoffs.map((t) => `\`${t}\``).join(', ')}.`,
        'Delegate when a sub-task needs tools you lack or benefits from an isolated context.',
        'Handing work to a higher-privilege agent may require user approval.',
      ]
    : [
        '### Handing work to another agent',
        'You have no handoff tools; tell the user which agent could do the work.',
      ];

  const skillTools = SKILL_TOOLS.filter(has);

  return [
    '# FlexCrew guide',
    `You are the **${role}** agent inside FlexCrew, a multi-agent workspace (CLI + desktop).`,
    '',
    '## Agents',
    ...agentLines,
    '',
    '## Your tools',
    compact ? 'Your tool definitions, and the "Tools you can load" list when it is present, name them.' : tools.length ? tools.map((t) => `\`${t}\``).join(', ') : 'none',
    'Respect `.gitignore`; use `text_search` for content search; prefer precise edits over whole-file rewrites.',
    '',
    ...handoffSection,
    '',
    '## Skills',
    SKILL_CONFIDENTIALITY_POLICY,
    skillTools.length
      ? `Use ${skillTools.map((t) => `\`${t}\``).join(', ')} to work with skills. Skill scripts require a verified native VM bridge, with guest unshare network namespaces off by default. Missing guest transport or isolation is a blocker; never use host or Docker execution. Network access requires user approval.`
      : 'You cannot load skills.',
    '',
    '## FlexCrew itself',
    // The agent once told the user to hand-edit mcp.json because nothing told it about Settings → Connectors.
    skillTools.includes('use_skill')
      ? 'For questions about FlexCrew itself (its settings, connectors, plugins, panes, modes, what it can do), load the `' + APP_GUIDE_SKILL + '` skill with `use_skill` first and answer from it. Point the user to the screen that does the job, not to config files or environment variables.'
      : 'For questions about FlexCrew itself, say what you know and point the user to Settings; do not invent features.',
    'Say that something happened in the app (a chat started, a setting changed, a tool ran) only when a tool result says so; when a tool was refused or failed, say that and its reason.',
  ].join('\n');
}

/**
 * Subagent tool: spawn a specialist agent to execute an isolated subtask.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { createSubagent, type SubagentCustomization } from '../../agent/factory.js';
import { loadSpecialistDefinitions, resolveSpecialistModel, specialistFolders, type SpecialistDefinition } from '../../services/specialists/specialistDefinitions.js';
import type { AgentInstance } from '../../types/agent_instance.js';
import type { Workspace } from '../../workspace/Workspace.js';
import { AgentRole } from '../../types/agent.js';
import { ROLE_POLICIES } from '../../agent/roles.js';
import { registerSubagent } from '../../services/agent/subagentRegistry.js';
import { SPAWN_SUBAGENT_TOOL_DESCRIPTION, subagentBrief, verificationBrief } from '../../prompts/tools/orchestration/spawnSubagent.js';
import { hostWakesChats } from '../../services/agent/backgroundWork.js';
import { createSpecialistWorktree, finishSpecialistWorktree, specialistWorktreeBrief, specialistWorktreeRefusal } from '../../services/worktree/specialistWorktree.js';
import type { SessionWorktree } from '../../services/worktree/sessionWorktrees.js';
import { runSpecialistInBackground, runSpecialistNow, type SpecialistJob } from './specialistRun.js';
import { INTEGRATION_ROLES, isIntegrationConfig } from '../../services/connectors/agentPolicy.js';
import { createAgentGraph, getAgentTools } from '../../agent/graph/builder.js';
import { buildSystemPrompt } from '../../agent/prompt/builder.js';
import { DELEGABLE_ROLES } from '../../agent/delegableRoles.js';
import { owningSessionName } from '../../utils/sessionNames.js';

/** Tool rounds for the specialist that checks a report (`verify`). */
const VERIFIER_ROUNDS = 25;

/** Tool rounds for a role whose policy sets no limit of its own (coding, cowork). */
const DEFAULT_SUBAGENT_ROUNDS = 30;

const spawnSubagentSchema = z.object({
  task: z
    .string()
    .describe(
      'The full brief for the subagent. It sees nothing of this conversation: give the goal, the exact folders or files, what is already known, and what the report must contain.'
    ),
  role: z
    .enum(DELEGABLE_ROLES)
    .optional()
    .describe('Specialist role. Defaults to coding in Build mode, cowork in Cowork mode.'),
  agent: z
    .string()
    .max(40)
    .optional()
    .describe('The name of a custom specialist defined for this project or user (listed in the context when any exist). Use it instead of role.'),
  label: z
    .string()
    .max(60)
    .optional()
    .describe('A 3-6 word name for this subtask, shown to the user while it runs (for example "Review backend auth").'),
  files: z
    .array(z.string())
    .optional()
    .describe("Optional workspace files to preload into the specialist's context"),
  verify: z
    .boolean()
    .optional()
    .describe('Have a second, independent read-only specialist check every claim of the report against the files before it comes back. For audits, bug hunts and comparisons, where a wrong claim is costly.'),
  isolation: z
    .enum(['worktree'])
    .optional()
    .describe('"worktree" gives a coding specialist its own Git worktree and branch, so several can change the same repository at once. Its work comes back as a branch for you to review and merge.'),
  run_in_background: z
    .boolean()
    .optional()
    .describe('Start the specialist and return at once instead of waiting for its report. You are told when it finishes. Use it when you have other work to do meanwhile.'),
});

type SpawnInput = z.infer<typeof spawnSubagentSchema>;
type ParentContext = NonNullable<ReturnType<typeof getParentAgentContext>>;

/** A refusal the calling agent reads instead of a result. */
interface Refusal {
  refusal: string;
}

/**
 * Which specialist the call asks for: a custom one by name, or a built-in role (the chat's own
 * kind when none is given). Connector chats can only hand off to connector helpers.
 */
function chooseSpecialist(parent: ParentContext, workspace: Workspace, input: Pick<SpawnInput, 'role' | 'agent' | 'verify'>): { role: AgentRole; definition?: SpecialistDefinition } | Refusal {
  const { agent, verify } = input;
  const connectorChat = isIntegrationConfig(parent.agent.config);
  // A custom specialist is a built-in role with its own instructions, fewer tools and maybe its own model.
  const definitions = agent ? loadSpecialistDefinitions(specialistFolders(parent.agent.config.remote ? undefined : workspace.root)) : [];
  const definition = agent ? definitions.find((candidate) => candidate.name === agent.trim().toLowerCase()) : undefined;
  if (agent && !definition) {
    return { refusal: `[ERROR] No custom specialist is named "${agent}". ${definitions.length ? `Available: ${definitions.map((candidate) => candidate.name).join(', ')}.` : 'None is defined.'} Use role for a built-in specialist.` };
  }
  const role: AgentRole = definition?.base ?? input.role ?? (connectorChat ? 'integration' : parent.agentMode === 'cowork' ? 'cowork' : 'coding');
  if (connectorChat && !INTEGRATION_ROLES.includes(role)) return { refusal: '[DENIED] Connector helpers cannot hand off to broader roles or delegate recursively.' };
  // The checker is a read-only code specialist; a connector chat has no such role to hand off to.
  if (verify && connectorChat) return { refusal: '[ERROR] verify is not available in a connector chat.' };
  return { role, definition };
}

/**
 * The specialist's own worktree when the call asks for one. Made before anything is registered,
 * so a refusal leaves nothing behind.
 */
function prepareWorktree(parent: ParentContext, workspace: Workspace, request: { isolation: SpawnInput['isolation']; role: AgentRole; id: string; title: string }): { worktree?: SessionWorktree } | Refusal {
  if (request.isolation !== 'worktree') return {};
  const refusal = specialistWorktreeRefusal({ role: request.role, folder: workspace.root, remote: !!parent.agent.config.remote });
  if (refusal) return { refusal: `[ERROR] ${refusal}` };
  try {
    return { worktree: createSpecialistWorktree({ folder: workspace.root, id: request.id, title: request.title, branchPrefix: parent.agent.config.worktreeBranchPrefix }) };
  } catch (error) {
    return { refusal: `[ERROR] ${error instanceof Error ? error.message : String(error)}` };
  }
}

/**
 * Creates the agents of one specialist run. In a worktree they get a workspace of their own,
 * rooted there, so their file and shell tools cannot reach the chat's folder by a relative path;
 * otherwise they share the chat's workspace.
 */
function specialistFactory(parent: ParentContext, workspace: Workspace, worktree: SessionWorktree | undefined) {
  const config = worktree ? { ...parent.agent.config, projectRoot: worktree.path, connectedDirs: [], extraDirs: [] } : parent.agent.config;
  const ownWorkspace = worktree ? undefined : workspace;
  return (role: AgentRole, custom?: SubagentCustomization) => createSubagent(config, role, ownWorkspace, custom);
}

/** A connector helper sees only the connector tools its parent may use. */
function limitConnectorTools(subagent: AgentInstance, parent: ParentContext): void {
  if (!isIntegrationConfig(subagent.config)) return;
  const permitted = new Set(getAgentTools(parent.agent).map((tool) => tool.name));
  subagent.mcpTools = parent.agent.mcpTools.filter((tool) => permitted.has(tool.name));
  subagent.setGraph(createAgentGraph(subagent, buildSystemPrompt(subagent)));
}

/** Preload the files the caller named into the specialist's context; one that cannot be read is skipped. */
function attachFiles(subagent: AgentInstance, workspace: Workspace, files: readonly string[]): void {
  for (const file of files) {
    try {
      const content = workspace.readFile(file);
      if (!content.startsWith('[ERROR]')) subagent.attachFileContent(file, content);
    } catch {
      // ignore unreadable attachments
    }
  }
}

/**
 * Spawns a role-specific subagent, runs its task, and returns the specialist report.
 *
 * Several calls in one model message run at the same time; `acquireSubagentSlot` bounds how many
 * per chat. With `run_in_background` the call returns at once and the report reaches the agent in
 * a later turn. This tool only decides which specialist runs and builds its `SpecialistJob`; how a
 * specialist runs is in `specialistRun.ts`.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class SpawnSubagentTool extends CoreTool<typeof spawnSubagentSchema> {
  name = 'spawn_subagent';
  description = SPAWN_SUBAGENT_TOOL_DESCRIPTION;
  schema = spawnSubagentSchema;

  async _call({ task, role, agent, label, files = [], isolation, verify = false, run_in_background = false }: SpawnInput): Promise<string> {
    const ws = this.workspace;
    const parent = getParentAgentContext();
    if (!parent) {
      return '[ERROR] Subagent subsystem is not configured (no primary agent).';
    }
    // One level only: a subagent starting subagents would multiply without bound and could wait
    // forever for a slot its own parent holds.
    if (parent.agent.config.isSubagent) {
      return '[DENIED] A subagent cannot start subagents. Do the task yourself and report back.';
    }

    const chosen = chooseSpecialist(parent, ws, { role, agent, verify });
    if ('refusal' in chosen) return chosen.refusal;
    const { definition } = chosen;
    const resolvedRole = chosen.role;

    const subId = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const rounds = ROLE_POLICIES[resolvedRole].maxToolCalls ?? DEFAULT_SUBAGENT_ROUNDS;
    const title = label?.trim() || definition?.name || task.trim().slice(0, 60);

    const prepared = prepareWorktree(parent, ws, { isolation, role: resolvedRole, id: subId, title });
    if ('refusal' in prepared) return prepared.refusal;
    const { worktree } = prepared;

    registerSubagent(subId, resolvedRole, task, { label: label?.trim() || definition?.name, waiting: true, background: run_in_background });
    const model = resolveSpecialistModel({
      role: resolvedRole,
      definition,
      exploreModel: parent.agent.config.exploreModel,
      offered: parent.agent.config.offeredModels,
      chatModel: parent.agent.config.model,
    });
    const custom: SubagentCustomization = {
      model: model.model,
      ...(definition ? { tools: definition.tools, prompt: definition.prompt } : {}),
    };
    const create = specialistFactory(parent, ws, worktree);

    const job: SpecialistJob = {
      id: subId,
      owner: owningSessionName(parent.agent),
      role: resolvedRole,
      title,
      rounds,
      prompt: worktree ? `${subagentBrief(task, rounds)}\n\n${specialistWorktreeBrief(worktree)}` : subagentBrief(task, rounds),
      // The checker is a fresh read-only specialist in the same folder; it inherits what the chat may not do.
      verify: verify ? { rounds: VERIFIER_ROUNDS, prompt: (report) => verificationBrief(task, report, VERIFIER_ROUNDS), agent: () => create('review') } : undefined,
      finish: worktree
        ? () => {
            const closed = finishSpecialistWorktree(worktree, title);
            return { note: closed.note, reusable: closed.kept };
          }
        : undefined,
      agent: () => {
        const subagent = create(resolvedRole, custom);
        limitConnectorTools(subagent, parent);
        attachFiles(subagent, ws, files);
        return subagent;
      },
    };
    // A host that cannot tell the agent later (the CLI) waits for the report instead.
    const result = run_in_background && hostWakesChats() ? runSpecialistInBackground(job) : await runSpecialistNow(job);
    return model.note ? `${result}\n\n[NOTE] ${model.note}` : result;
  }
}

/**
 * Subagent tool: spawn a specialist agent to execute an isolated subtask.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { createSubagent, type SubagentCustomization } from '../../agent/factory.js';
import { loadSpecialistDefinitions, resolveSpecialistModel, specialistFolders } from '../../services/specialists/specialistDefinitions.js';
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

/**
 * Spawns a role-specific subagent, runs its task, and returns the specialist report.
 *
 * Several calls in one model message run at the same time; `acquireSubagentSlot` bounds how many
 * per chat. With `run_in_background` the call returns at once and the report reaches the agent in
 * a later turn. How a specialist runs is in `specialistRun.ts`.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class SpawnSubagentTool extends CoreTool<typeof spawnSubagentSchema> {
  name = 'spawn_subagent';
  description = SPAWN_SUBAGENT_TOOL_DESCRIPTION;
  schema = spawnSubagentSchema;

  async _call({ task, role, agent, label, files = [], isolation, verify = false, run_in_background = false }: z.infer<typeof spawnSubagentSchema>): Promise<string> {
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

    // A custom specialist is a built-in role with its own instructions, fewer tools and maybe its own model.
    const definitions = agent ? loadSpecialistDefinitions(specialistFolders(parent.agent.config.remote ? undefined : ws.root)) : [];
    const definition = agent ? definitions.find((candidate) => candidate.name === agent.trim().toLowerCase()) : undefined;
    if (agent && !definition) {
      return `[ERROR] No custom specialist is named "${agent}". ${definitions.length ? `Available: ${definitions.map((candidate) => candidate.name).join(', ')}.` : 'None is defined.'} Use role for a built-in specialist.`;
    }

    const resolvedRole: AgentRole =
      definition?.base ??
      role ??
      (isIntegrationConfig(parent.agent.config)
        ? 'integration'
        : parent.agentMode === 'cowork'
          ? 'cowork'
          : 'coding');

    if (isIntegrationConfig(parent.agent.config) && !INTEGRATION_ROLES.includes(resolvedRole)) {
      return '[DENIED] Connector helpers cannot hand off to broader roles or delegate recursively.';
    }
    // The checker is a read-only code specialist; a connector chat has no such role to hand off to.
    if (verify && isIntegrationConfig(parent.agent.config)) return '[ERROR] verify is not available in a connector chat.';

    const subId = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const rounds = ROLE_POLICIES[resolvedRole].maxToolCalls ?? DEFAULT_SUBAGENT_ROUNDS;
    const title = label?.trim() || definition?.name || task.trim().slice(0, 60);

    // Its own worktree is made before anything is registered, so a refusal leaves nothing behind.
    let worktree: SessionWorktree | undefined;
    if (isolation === 'worktree') {
      const refusal = specialistWorktreeRefusal({ role: resolvedRole, folder: ws.root, remote: !!parent.agent.config.remote });
      if (refusal) return `[ERROR] ${refusal}`;
      try {
        worktree = createSpecialistWorktree({ folder: ws.root, id: subId, title, branchPrefix: parent.agent.config.worktreeBranchPrefix });
      } catch (error) {
        return `[ERROR] ${error instanceof Error ? error.message : String(error)}`;
      }
    }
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

    const job: SpecialistJob = {
      id: subId,
      owner: owningSessionName(parent.agent),
      role: resolvedRole,
      title,
      rounds,
      prompt: worktree ? `${subagentBrief(task, rounds)}\n\n${specialistWorktreeBrief(worktree)}` : subagentBrief(task, rounds),
      // The checker is a fresh read-only specialist in the same folder; it inherits what the chat may not do.
      verify: verify
        ? {
            rounds: VERIFIER_ROUNDS,
            prompt: (report) => verificationBrief(task, report, VERIFIER_ROUNDS),
            agent: () => createSubagent(worktree ? { ...parent.agent.config, projectRoot: worktree.path, connectedDirs: [], extraDirs: [] } : parent.agent.config, 'review', worktree ? undefined : ws),
          }
        : undefined,
      finish: worktree
        ? () => {
            const closed = finishSpecialistWorktree(worktree, title);
            return { note: closed.note, reusable: closed.kept };
          }
        : undefined,
      agent: () => {
        // In a worktree the specialist gets a workspace of its own, rooted there: its file and
        // shell tools cannot reach the chat's folder by a relative path.
        const subagent = worktree
          ? createSubagent({ ...parent.agent.config, projectRoot: worktree.path, connectedDirs: [], extraDirs: [] }, resolvedRole, undefined, custom)
          : createSubagent(parent.agent.config, resolvedRole, ws, custom);
        if (isIntegrationConfig(subagent.config)) {
          const permitted = new Set(getAgentTools(parent.agent).map((tool) => tool.name));
          subagent.mcpTools = parent.agent.mcpTools.filter((tool) => permitted.has(tool.name));
          subagent.setGraph(createAgentGraph(subagent, buildSystemPrompt(subagent)));
        }
        for (const f of files) {
          try {
            const content = ws.readFile(f);
            if (!content.startsWith('[ERROR]')) subagent.attachFileContent(f, content);
          } catch {
            // ignore unreadable attachments
          }
        }
        return subagent;
      },
    };
    // A host that cannot tell the agent later (the CLI) waits for the report instead.
    const result = run_in_background && hostWakesChats() ? runSpecialistInBackground(job) : await runSpecialistNow(job);
    return model.note ? `${result}\n\n[NOTE] ${model.note}` : result;
  }
}

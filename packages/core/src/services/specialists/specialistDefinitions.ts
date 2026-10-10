/**
 * Custom specialists: subagent types a user or a project defines in a Markdown file.
 *
 *   <project>/.flexcrew/agents/<name>.md      (project; wins over a user file of the same name)
 *   ~/.flexcrew/agents/<name>.md              (user)
 *
 *   ---
 *   description: Reviews SQL migrations for locking and data loss.
 *   base: review            # the built-in role it starts from (default: explore, read only)
 *   tools: read_file, text_search
 *   model: anthropic:claude-haiku-4-5
 *   ---
 *   What the specialist is told, in addition to its role's own instructions.
 *
 * A definition can only narrow what its base role may do: `tools` is intersected with the role's
 * own list, and everything the calling chat is not allowed stays not allowed. The model is used
 * only when the host offers it (see `resolveSpecialistModel`). Files are read fresh for every
 * turn, so an edit applies at once; everything is bounded and a bad file is skipped, never fatal.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { DELEGABLE_ROLES, type DelegableRole } from '../../agent/delegableRoles.js';
import { getFlexCrewHome, getProjectFlexCrewDir } from '../../paths/flexcrewPaths.js';
import { asList, asString, readFrontmatter } from '../skills/SkillParser.js';

export type SpecialistTier = 'project' | 'user';

export interface SpecialistDefinition {
  /** What `spawn_subagent` is given as `agent`. */
  name: string;
  /** One line telling the agent when to use it. */
  description: string;
  /** The built-in role it starts from. */
  base: DelegableRole;
  /** Tools it may use, lower case; empty means everything its base role allows. */
  tools: string[];
  /** A `provider:model` id, or undefined for the default. */
  model?: string;
  /** Instructions added to the base role's own. */
  prompt: string;
  tier: SpecialistTier;
}

export const SPECIALIST_DEFINITION_LIMITS = {
  /** Definitions read per folder. */
  perFolder: 30,
  fileBytes: 20_000,
  descriptionChars: 300,
  tools: 60,
} as const;

/** Lower-case letters, digits and dashes; never a built-in role's name. */
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MODEL_ID = /^[A-Za-z0-9._-]+:[A-Za-z0-9._:\/-]+$/;
const TOOL_NAME = /^[a-z0-9_.-]{1,80}$/;
/** The role a definition gets when it names none: finding and reading, nothing that changes things. */
const DEFAULT_BASE: DelegableRole = 'explore';

function isRole(value: string): value is DelegableRole {
  return (DELEGABLE_ROLES as readonly string[]).includes(value);
}

/**
 * Read one definition. Returns null for a file that is not a usable definition (bad name, no
 * description, a name that would hide a built-in role).
 *
 * @param fileName The file's name, for the specialist's name when the front matter gives none
 * @param content Raw file contents
 * @param tier Where the file was found
 */
export function parseSpecialistDefinition(fileName: string, content: string, tier: SpecialistTier): SpecialistDefinition | null {
  const parsed = readFrontmatter(content);
  if (!parsed) return null;
  const { fields, body } = parsed;
  const name = (asString(fields.get('name')) ?? fileName.replace(/\.md$/i, '')).trim().toLowerCase();
  const description = (asString(fields.get('description')) ?? '').replace(/\s+/g, ' ').trim();
  if (!NAME.test(name) || isRole(name) || !description) return null;
  const base = (asString(fields.get('base')) ?? '').trim().toLowerCase();
  const model = (asString(fields.get('model')) ?? '').trim();
  const tools = [...new Set(asList(fields.get('tools')).map((tool) => tool.trim().toLowerCase()).filter((tool) => TOOL_NAME.test(tool)))];
  return {
    name,
    description: description.slice(0, SPECIALIST_DEFINITION_LIMITS.descriptionChars),
    base: isRole(base) ? base : DEFAULT_BASE,
    tools: tools.slice(0, SPECIALIST_DEFINITION_LIMITS.tools),
    ...(MODEL_ID.test(model) ? { model } : {}),
    prompt: body,
    tier,
  };
}

/** The definitions of one folder. A missing folder, a symlink, a large or unreadable file is skipped. */
function readFolder(dir: string, tier: SpecialistTier): SpecialistDefinition[] {
  let names: string[];
  try {
    names = fs.readdirSync(dir).filter((name) => name.toLowerCase().endsWith('.md')).sort();
  } catch {
    return [];
  }
  const found: SpecialistDefinition[] = [];
  for (const name of names) {
    if (found.length >= SPECIALIST_DEFINITION_LIMITS.perFolder) break;
    try {
      const file = path.join(dir, name);
      const stat = fs.lstatSync(file);
      // A link could point at any file on the computer; only real files in the folder are read.
      if (!stat.isFile() || stat.size > SPECIALIST_DEFINITION_LIMITS.fileBytes) continue;
      const definition = parseSpecialistDefinition(name, fs.readFileSync(file, 'utf8'), tier);
      if (definition && !found.some((other) => other.name === definition.name)) found.push(definition);
    } catch {
      // One unreadable file must not hide the others.
    }
  }
  return found;
}

export interface SpecialistFolders {
  /** `<project>/.flexcrew/agents`, or undefined when the chat has no local project folder. */
  project?: string;
  user: string;
}

/** Where definitions live for a project. A chat on another machine has no project folder here. */
export function specialistFolders(projectRoot: string | undefined): SpecialistFolders {
  return {
    ...(projectRoot ? { project: path.join(getProjectFlexCrewDir(projectRoot), 'agents') } : {}),
    user: path.join(getFlexCrewHome(), 'agents'),
  };
}

/**
 * Every custom specialist available, project definitions first. A project definition replaces a
 * user definition of the same name.
 *
 * @param folders Where to look
 */
export function loadSpecialistDefinitions(folders: SpecialistFolders): SpecialistDefinition[] {
  const project = folders.project ? readFolder(folders.project, 'project') : [];
  const user = readFolder(folders.user, 'user').filter((definition) => !project.some((other) => other.name === definition.name));
  return [...project, ...user];
}

/**
 * The tools a custom specialist may use: its own list, cut down to what its base role allows.
 * Undefined means "no further limit": the definition names no tools, or none its role allows. It
 * is never an empty list, because an empty allow list means "everything" to the tool registry and
 * would give the specialist more than its role.
 *
 * @param definition The custom specialist
 * @param roleAllowed The base role's own allow list, when it has one
 */
export function specialistTools(definition: Pick<SpecialistDefinition, 'tools'>, roleAllowed: readonly string[] | undefined): string[] | undefined {
  if (definition.tools.length === 0) return undefined;
  if (!roleAllowed) return definition.tools;
  const allowed = new Set(roleAllowed.map((tool) => tool.toLowerCase()));
  const narrowed = definition.tools.filter((tool) => allowed.has(tool));
  return narrowed.length > 0 ? narrowed : undefined;
}

export interface SpecialistModelChoice {
  /** The model to run with; undefined means the chat's own. */
  model?: string;
  /** Why a requested model was not used, for the calling agent. */
  note?: string;
}

/**
 * Which model a specialist runs with.
 *
 * - A definition's `model` is used only when the host offers it (`offered`). Where the host gives
 *   no list (the CLI), only a user's own definition may choose a model: a project file comes with
 *   the repository and must not pick what the user pays for.
 * - Otherwise the "model for explore specialists" setting applies to the find-and-read roles.
 * - Otherwise the chat's own model.
 *
 * @param input The request: the base role, the definition (if any), the setting and what the host offers
 */
export function resolveSpecialistModel(input: {
  role: string;
  definition?: Pick<SpecialistDefinition, 'model' | 'tier' | 'name'>;
  exploreModel?: string;
  offered?: readonly string[];
  chatModel: string;
}): SpecialistModelChoice {
  const { definition, offered } = input;
  const usable = (model: string) => (offered ? offered.includes(model) : true);
  if (definition?.model) {
    const allowed = offered ? offered.includes(definition.model) : definition.tier === 'user';
    if (allowed) return definition.model === input.chatModel ? {} : { model: definition.model };
    return { note: `The specialist "${definition.name}" asks for the model ${definition.model}, which is not enabled in Settings, so it used the chat's model.` };
  }
  const setting = input.exploreModel?.trim();
  if (setting && EXPLORE_MODEL_ROLES.has(input.role) && setting !== input.chatModel && usable(setting)) return { model: setting };
  return {};
}

/** Roles that only find and read; the cheaper "explore" model setting applies to them. */
const EXPLORE_MODEL_ROLES: ReadonlySet<string> = new Set(['explore', 'research']);

/** Whether an agent is told about custom specialists: primary Code and Cowork agents, the ones that can start a specialist. */
export function canStartSubagents(agent: { role?: string; agentMode?: string; config: { isSubagent?: boolean } }): boolean {
  if (agent.config.isSubagent) return false;
  return agent.role === 'coding' || agent.role === 'cowork' || agent.agentMode === 'build' || agent.agentMode === 'cowork';
}

/**
 * The per-turn note that tells the agent which custom specialists exist. Empty when there are none.
 *
 * @param definitions The available definitions
 */
export function specialistCatalogNote(definitions: readonly SpecialistDefinition[]): string {
  if (definitions.length === 0) return '';
  const lines = definitions.map((definition) => `- ${definition.name}: ${definition.description} (${definition.base})`);
  return ['Custom specialists defined for this project or user. Start one with spawn_subagent and its name as `agent` (instead of `role`):', ...lines].join('\n');
}

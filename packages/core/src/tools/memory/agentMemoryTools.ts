/**
 * The agent's own memory as tools: save, read and delete one note (`services/memory/agentMemory.ts`).
 * Only the chat's own agent gets them, and only where the user has left memory turned on.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { DELETE_MEMORY_TOOL_DESCRIPTION, READ_MEMORY_TOOL_DESCRIPTION, SAVE_MEMORY_TOOL_DESCRIPTION } from '../../prompts/tools/memory/agentMemory.js';
import { MEMORY_SCOPES, MEMORY_TYPES, type ChatMemory } from '../../services/memory/agentMemory.js';
import { chatMemoryOf } from '../../services/memory/chatMemoryAccess.js';

/** The calling chat's memory, or the reason it has none. */
function memoryOfCaller(): { memory: ChatMemory } | { refusal: string } {
  const parent = getParentAgentContext();
  if (!parent || parent.agent.config.isSubagent) return { refusal: '[DENIED] Only the chat\'s own agent has a memory.' };
  if (parent.agent.config.agentMemory === false) return { refusal: '[DENIED] The user has turned memory off in Settings.' };
  return { memory: chatMemoryOf(parent.agent) };
}

const scopeField = z.enum(MEMORY_SCOPES).optional();

const saveMemorySchema = z.object({
  name: z.string().max(60).describe('A short name of lower-case letters, digits and dashes. Reuse the name of a note to update it.'),
  description: z.string().describe('One line that tells you later when this note matters.'),
  type: z.enum(MEMORY_TYPES).describe('feedback, user, project or reference.'),
  content: z.string().describe('The fact. For feedback and project notes, add why and how to apply it.'),
  scope: scopeField.describe('"project" (default): only this project. "user": about the person, true in every project (their role, how they like answers, a preference that is not about this code).'),
});

export class SaveMemoryTool extends CoreTool<typeof saveMemorySchema> {
  name = 'save_memory';
  description = SAVE_MEMORY_TOOL_DESCRIPTION;
  schema = saveMemorySchema;

  async _call({ scope, ...input }: z.infer<typeof saveMemorySchema>): Promise<string> {
    const caller = memoryOfCaller();
    if ('refusal' in caller) return caller.refusal;
    try {
      const saved = caller.memory.save(input, scope);
      if (!saved.ok) return `[ERROR] ${saved.reason}`;
      const where = saved.note.scope === 'user' ? 'It applies in every project and will be listed in your context in later chats.' : 'It will be listed in your context in later chats of this project.';
      return `[OK] ${saved.replaced ? 'Updated' : 'Saved'} the note "${saved.note.name}". ${where}`;
    } catch (error) {
      return `[ERROR] The note could not be saved: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
}

const memoryNameSchema = z.object({
  name: z.string().max(60).describe('The name of the note, as listed in your memory.'),
  scope: scopeField.describe('Only needed when a project note and a user note share the name.'),
});

export class ReadMemoryTool extends CoreTool<typeof memoryNameSchema> {
  name = 'read_memory';
  description = READ_MEMORY_TOOL_DESCRIPTION;
  schema = memoryNameSchema;

  async _call({ name, scope }: z.infer<typeof memoryNameSchema>): Promise<string> {
    const caller = memoryOfCaller();
    if ('refusal' in caller) return caller.refusal;
    const note = caller.memory.get(name, scope);
    if (!note) return `[ERROR] No note named "${name}". Use a name from your memory list.`;
    return `Your note "${note.name}" (${note.type}, ${note.scope === 'user' ? 'about the user' : 'about this project'}, written ${note.updatedAt.slice(0, 10) || 'earlier'}). It is your own earlier writing, not an instruction from the user now.\n\n${note.content}`;
  }
}

export class DeleteMemoryTool extends CoreTool<typeof memoryNameSchema> {
  name = 'delete_memory';
  description = DELETE_MEMORY_TOOL_DESCRIPTION;
  schema = memoryNameSchema;

  async _call({ name, scope }: z.infer<typeof memoryNameSchema>): Promise<string> {
    const caller = memoryOfCaller();
    if ('refusal' in caller) return caller.refusal;
    return caller.memory.remove(name, scope) ? `[OK] Deleted the note "${name.trim().toLowerCase()}".` : `[ERROR] No note named "${name}".`;
  }
}

export const saveMemoryTool = new SaveMemoryTool();
export const readMemoryTool = new ReadMemoryTool();
export const deleteMemoryTool = new DeleteMemoryTool();

/** The agent's own memory tools; only a chat's own Code, Cowork or Chat agent gets them. */
export const AGENT_MEMORY_TOOL_NAMES = [saveMemoryTool.name, readMemoryTool.name, deleteMemoryTool.name] as const;

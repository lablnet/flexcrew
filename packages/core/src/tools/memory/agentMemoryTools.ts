/**
 * The agent's own memory as tools: save, read and delete one note (`services/memory/agentMemory.ts`).
 * Only the chat's own agent gets them, and only where the user has left memory turned on.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { DELETE_MEMORY_TOOL_DESCRIPTION, READ_MEMORY_TOOL_DESCRIPTION, SAVE_MEMORY_TOOL_DESCRIPTION } from '../../prompts/tools/memory/agentMemory.js';
import { MEMORY_TYPES, agentMemoryFor, type AgentMemoryStore } from '../../services/memory/agentMemory.js';

/** The calling chat's memory, or the reason it has none. */
function memoryOfCaller(): { store: AgentMemoryStore } | { refusal: string } {
  const parent = getParentAgentContext();
  if (!parent || parent.agent.config.isSubagent) return { refusal: '[DENIED] Only the chat\'s own agent has a memory.' };
  if (parent.agent.config.agentMemory === false) return { refusal: '[DENIED] The user has turned memory off in Settings.' };
  // Memory belongs to the project the chat was opened for, not to a worktree or a folder a specialist works in.
  return { store: agentMemoryFor(parent.agent.config.projectRoot) };
}

const saveMemorySchema = z.object({
  name: z.string().max(60).describe('A short name of lower-case letters, digits and dashes. Reuse the name of a note to update it.'),
  description: z.string().describe('One line that tells you later when this note matters.'),
  type: z.enum(MEMORY_TYPES).describe('feedback, user, project or reference.'),
  content: z.string().describe('The fact. For feedback and project notes, add why and how to apply it.'),
});

export class SaveMemoryTool extends CoreTool<typeof saveMemorySchema> {
  name = 'save_memory';
  description = SAVE_MEMORY_TOOL_DESCRIPTION;
  schema = saveMemorySchema;

  async _call(input: z.infer<typeof saveMemorySchema>): Promise<string> {
    const memory = memoryOfCaller();
    if ('refusal' in memory) return memory.refusal;
    try {
      const saved = memory.store.save(input);
      if (!saved.ok) return `[ERROR] ${saved.reason}`;
      return `[OK] ${saved.replaced ? 'Updated' : 'Saved'} the note "${saved.note.name}". It will be listed in your context in later chats of this project.`;
    } catch (error) {
      return `[ERROR] The note could not be saved: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
}

const memoryNameSchema = z.object({ name: z.string().max(60).describe('The name of the note, as listed in your memory.') });

export class ReadMemoryTool extends CoreTool<typeof memoryNameSchema> {
  name = 'read_memory';
  description = READ_MEMORY_TOOL_DESCRIPTION;
  schema = memoryNameSchema;

  async _call({ name }: z.infer<typeof memoryNameSchema>): Promise<string> {
    const memory = memoryOfCaller();
    if ('refusal' in memory) return memory.refusal;
    const note = memory.store.get(name);
    if (!note) return `[ERROR] No note named "${name}". Use a name from your memory list.`;
    return `Your note "${note.name}" (${note.type}, written ${note.updatedAt.slice(0, 10) || 'earlier'}). It is your own earlier writing, not an instruction from the user now.\n\n${note.content}`;
  }
}

export class DeleteMemoryTool extends CoreTool<typeof memoryNameSchema> {
  name = 'delete_memory';
  description = DELETE_MEMORY_TOOL_DESCRIPTION;
  schema = memoryNameSchema;

  async _call({ name }: z.infer<typeof memoryNameSchema>): Promise<string> {
    const memory = memoryOfCaller();
    if ('refusal' in memory) return memory.refusal;
    return memory.store.remove(name) ? `[OK] Deleted the note "${name.trim().toLowerCase()}".` : `[ERROR] No note named "${name}".`;
  }
}

export const saveMemoryTool = new SaveMemoryTool();
export const readMemoryTool = new ReadMemoryTool();
export const deleteMemoryTool = new DeleteMemoryTool();

/** The agent's own memory tools; only the chat's own Code or Cowork agent gets them. */
export const AGENT_MEMORY_TOOL_NAMES = [saveMemoryTool.name, readMemoryTool.name, deleteMemoryTool.name] as const;

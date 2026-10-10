import { ReadProjectMemoryTool, loadProjectMemory } from './readProjectMemory.js';
import { WriteProjectMemoryTool } from './writeProjectMemory.js';
import { deleteMemoryTool, readMemoryTool, saveMemoryTool } from './agentMemoryTools.js';

export { loadProjectMemory };

export const readProjectMemoryTool = new ReadProjectMemoryTool();
export const writeProjectMemoryTool = new WriteProjectMemoryTool();

export { AGENT_MEMORY_TOOL_NAMES } from './agentMemoryTools.js';

export const MEMORY_TOOLS = [readProjectMemoryTool, writeProjectMemoryTool, saveMemoryTool, readMemoryTool, deleteMemoryTool];

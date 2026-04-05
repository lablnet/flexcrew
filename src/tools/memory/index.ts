import { ReadProjectMemoryTool, loadProjectMemory } from './readProjectMemory.js';
import { WriteProjectMemoryTool } from './writeProjectMemory.js';

export { loadProjectMemory };

export const readProjectMemoryTool = new ReadProjectMemoryTool();
export const writeProjectMemoryTool = new WriteProjectMemoryTool();

export const MEMORY_TOOLS = [readProjectMemoryTool, writeProjectMemoryTool];

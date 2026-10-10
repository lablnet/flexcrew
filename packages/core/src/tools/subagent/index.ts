import { MessageSubagentTool } from './messageSubagent.js';
import { SpawnSubagentTool } from './spawnSubagent.js';

export const spawnSubagentTool = new SpawnSubagentTool();
export const messageSubagentTool = new MessageSubagentTool();

export const SUBAGENT_TOOLS = [spawnSubagentTool, messageSubagentTool];

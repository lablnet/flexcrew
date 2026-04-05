import { SpawnSubagentTool, setParentAgent } from './spawnSubagent.js';

export { setParentAgent };

export const spawnSubagentTool = new SpawnSubagentTool();

export const SUBAGENT_TOOLS = [spawnSubagentTool];

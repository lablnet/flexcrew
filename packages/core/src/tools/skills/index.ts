import { ReadSkillResourceTool } from './readSkillResource.js';
import { RunSkillScriptTool } from './runSkillScript.js';
import { SearchSkillsTool } from './searchSkills.js';
import { UseSkillTool } from './useSkill.js';

export const useSkillTool = new UseSkillTool();
export const readSkillResourceTool = new ReadSkillResourceTool();
export const searchSkillsTool = new SearchSkillsTool();
export const runSkillScriptTool = new RunSkillScriptTool();

export const SKILL_TOOLS = [useSkillTool, readSkillResourceTool, searchSkillsTool, runSkillScriptTool];

/** Read-only skill tools safe for every agent that may use skills. */
export const SKILL_READ_TOOL_NAMES = [useSkillTool.name, readSkillResourceTool.name, searchSkillsTool.name];

/** Every skill tool name, including script execution. */
export const SKILL_TOOL_NAMES = SKILL_TOOLS.map((t) => t.name);

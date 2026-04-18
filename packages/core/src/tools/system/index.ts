import { SystemInfoTool } from './systemInfo.js';
import { DetectProjectTypeTool } from './detectProjectType.js';

export const systemInfoTool = new SystemInfoTool();
export const detectProjectTypeTool = new DetectProjectTypeTool();

export const SYSTEM_TOOLS = [
  systemInfoTool,
  detectProjectTypeTool
];

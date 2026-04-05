import { StartBackgroundTaskTool } from './startBackgroundTask.js';
import { ListBackgroundTasksTool } from './listBackgroundTasks.js';
import { GetBackgroundTaskOutputTool } from './getBackgroundTaskOutput.js';
import { StopBackgroundTaskTool } from './stopBackgroundTask.js';

export const startBackgroundTaskTool = new StartBackgroundTaskTool();
export const listBackgroundTasksTool = new ListBackgroundTasksTool();
export const getBackgroundTaskOutputTool = new GetBackgroundTaskOutputTool();
export const stopBackgroundTaskTool = new StopBackgroundTaskTool();

export const TASK_TOOLS = [
  startBackgroundTaskTool,
  listBackgroundTasksTool,
  getBackgroundTaskOutputTool,
  stopBackgroundTaskTool
];

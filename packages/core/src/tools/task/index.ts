import { StartBackgroundTaskTool } from './startBackgroundTask.js';
import { ListBackgroundTasksTool } from './listBackgroundTasks.js';
import { GetBackgroundTaskOutputTool } from './getBackgroundTaskOutput.js';
import { StopBackgroundTaskTool } from './stopBackgroundTask.js';
import { WakeMeLaterTool } from './wakeMeLater.js';
import { WatchBackgroundTaskTool } from './watchBackgroundTask.js';

export const startBackgroundTaskTool = new StartBackgroundTaskTool();
export const listBackgroundTasksTool = new ListBackgroundTasksTool();
export const getBackgroundTaskOutputTool = new GetBackgroundTaskOutputTool();
export const stopBackgroundTaskTool = new StopBackgroundTaskTool();
export const wakeMeLaterTool = new WakeMeLaterTool();
export const watchBackgroundTaskTool = new WatchBackgroundTaskTool();

/** Tools that ask for a later turn of the chat; only the chat's own Code or Cowork agent gets them. */
export const WAKE_TOOL_NAMES = [wakeMeLaterTool.name, watchBackgroundTaskTool.name] as const;

export const TASK_TOOLS = [
  startBackgroundTaskTool,
  listBackgroundTasksTool,
  getBackgroundTaskOutputTool,
  stopBackgroundTaskTool,
  wakeMeLaterTool,
  watchBackgroundTaskTool,
];

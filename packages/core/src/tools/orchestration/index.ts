/**
 * Barrel export for multi-agent orchestration tools.
 */
import { DelegateToCoworkTool } from './delegateToCowork.js';
import { DelegateToCodingTool } from './delegateToCoding.js';
import { DelegateToServerTool } from './delegateToServer.js';
import { DelegateToAgentTool } from './delegateToAgent.js';
import { SwitchAgentTool } from './switchAgent.js';
import { PlanTaskTool } from './planTask.js';
import { UpdateTodosTool } from './updateTodos.js';
import { PresentPlanTool, PRESENT_PLAN_TOOL_NAME } from './presentPlan.js';

export const delegateToCoworkTool = new DelegateToCoworkTool();
export const delegateToCodingTool = new DelegateToCodingTool();
export const delegateToServerTool = new DelegateToServerTool();
export const delegateToAgentTool = new DelegateToAgentTool();
export const switchAgentTool = new SwitchAgentTool();
export const planTaskTool = new PlanTaskTool();
export const updateTodosTool = new UpdateTodosTool();
export const presentPlanTool = new PresentPlanTool();

export { PRESENT_PLAN_TOOL_NAME };

export const ORCHESTRATION_TOOLS = [
  delegateToCoworkTool,
  delegateToCodingTool,
  delegateToServerTool,
  delegateToAgentTool,
  switchAgentTool,
  planTaskTool,
  updateTodosTool,
  presentPlanTool,
];
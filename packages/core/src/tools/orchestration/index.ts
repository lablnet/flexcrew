/**
 * Barrel export for multi-agent orchestration tools.
 */
import { DelegateToCoworkTool } from './delegateToCowork.js';
import { DelegateToCodingTool } from './delegateToCoding.js';
import { PlanTaskTool } from './planTask.js';
import { UpdateTodosTool } from './updateTodos.js';

export const delegateToCoworkTool = new DelegateToCoworkTool();
export const delegateToCodingTool = new DelegateToCodingTool();
export const planTaskTool = new PlanTaskTool();
export const updateTodosTool = new UpdateTodosTool();

export const ORCHESTRATION_TOOLS = [
  delegateToCoworkTool,
  delegateToCodingTool,
  planTaskTool,
  updateTodosTool,
];
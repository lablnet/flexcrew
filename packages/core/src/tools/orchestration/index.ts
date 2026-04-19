/**
 * Barrel export for multi-agent orchestration tools.
 */
import { DelegateToCoworkTool } from './delegateToCowork.js';
import { DelegateToCodingTool } from './delegateToCoding.js';
import { PlanTaskTool } from './planTask.js';

export const delegateToCoworkTool = new DelegateToCoworkTool();
export const delegateToCodingTool = new DelegateToCodingTool();
export const planTaskTool = new PlanTaskTool();

export const ORCHESTRATION_TOOLS = [
  delegateToCoworkTool,
  delegateToCodingTool,
  planTaskTool,
];
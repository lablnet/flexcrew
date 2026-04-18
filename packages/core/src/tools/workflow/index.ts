import { WaitForPortTool } from './waitForPort.js';
import { ListProjectScriptsTool } from './listProjectScripts.js';
import { RunProjectScriptTool } from './runProjectScript.js';
import { RunTestsTool } from './runTests.js';
import { TypecheckTool } from './typecheck.js';
import { LintTool } from './lint.js';
import { DependencyAuditTool } from './dependencyAudit.js';

export const waitForPortTool = new WaitForPortTool();
export const listProjectScriptsTool = new ListProjectScriptsTool();
export const runProjectScriptTool = new RunProjectScriptTool();
export const runTestsTool = new RunTestsTool();
export const typecheckTool = new TypecheckTool();
export const lintTool = new LintTool();
export const dependencyAuditTool = new DependencyAuditTool();

export const WORKFLOW_TOOLS = [
  waitForPortTool,
  listProjectScriptsTool,
  runProjectScriptTool,
  runTestsTool,
  typecheckTool,
  lintTool,
  dependencyAuditTool,
];
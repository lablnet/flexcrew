import { RunShellTool } from './runShell.js';
import { UndoShellEditTool } from './undoShellEdit.js';

export const runShellTool = new RunShellTool();

export const SHELL_TOOLS = [runShellTool, new UndoShellEditTool()];

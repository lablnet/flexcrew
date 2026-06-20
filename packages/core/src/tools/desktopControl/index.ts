import { DesktopObserveTool } from './desktopObserve.js';
import { DesktopAccessibilityTool } from './desktopAccessibility.js';
import { DesktopActTool } from './desktopAct.js';

export const desktopObserveTool = new DesktopObserveTool();
export const desktopAccessibilityTool = new DesktopAccessibilityTool();
export const desktopActTool = new DesktopActTool();

export const DESKTOP_CONTROL_TOOLS = [
  desktopObserveTool,
  desktopAccessibilityTool,
  desktopActTool,
];

export const DESKTOP_CONTROL_TOOL_NAMES = DESKTOP_CONTROL_TOOLS.map((t) => t.name);

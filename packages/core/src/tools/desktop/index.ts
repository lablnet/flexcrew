import { OpenUrlTool } from './openUrl.js';
import { CopyToClipboardTool } from './copyToClipboard.js';
import { DesktopNotifyTool } from './desktopNotify.js';

export const openUrlTool = new OpenUrlTool();
export const copyToClipboardTool = new CopyToClipboardTool();
export const desktopNotifyTool = new DesktopNotifyTool();

export const DESKTOP_TOOLS = [
  openUrlTool,
  copyToClipboardTool,
  desktopNotifyTool,
];
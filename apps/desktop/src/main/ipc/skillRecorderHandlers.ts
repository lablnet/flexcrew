import type { IpcMainInvokeEvent } from 'electron';
import type { SkillRecorderHost } from '../skillRecorder/skillRecorderHost.js';

/** Record-a-skill routes. The renderer only asks; what is captured, and when it ends, is the host's decision. */
export function registerSkillRecorderHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void,
  recorder: SkillRecorderHost
): void {
  handle('skill-recorder:state', () => recorder.view());
  handle('skill-recorder:start', () => recorder.start());
  handle('skill-recorder:narrate', (_event, text: unknown) => recorder.narrate(text));
  handle('skill-recorder:stop', () => recorder.stop());
  handle('skill-recorder:cancel', () => recorder.cancel());
  handle('skill-recorder:save', (_event, name: unknown, content: unknown) => recorder.save(name, content));
}

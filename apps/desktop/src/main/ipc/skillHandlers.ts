import type { IpcHandle } from './ipcTypes.js';
import { DesktopSkillDiagnostics } from '../settings/skillDiagnostics.js';
import { withSettingsRuntimeCheck } from '../agentHost.js';

/** UI-only diagnostics; no agent tool grants access to guest probes or source contents. */
export function registerSkillHandlers(handle: IpcHandle): void {
  const diagnostics = new DesktopSkillDiagnostics();
  handle('skills:catalog', () => diagnostics.catalog());
  handle('skills:inspect', (_event, name: unknown) => diagnostics.inspect(name, false));
  handle('skills:check', (_event, name: unknown) => withSettingsRuntimeCheck(() => diagnostics.inspect(name, true)));
}

import { globalShortcut } from 'electron';

export class EmergencyStopController {
  private registered = false;
  private readonly accelerator =
    process.platform === 'win32' ? 'CommandOrControl+Alt+Shift+Escape' : 'CommandOrControl+Shift+Escape';

  register(onEmergencyStop: () => void): void {
    if (this.registered) return;
    try {
      this.registered = globalShortcut.register(this.accelerator, onEmergencyStop);
    } catch {
      this.registered = false;
    }
  }

  unregister(): void {
    if (!this.registered) return;
    try {
      globalShortcut.unregister(this.accelerator);
    } catch {
      // ignore
    }
    this.registered = false;
  }
}

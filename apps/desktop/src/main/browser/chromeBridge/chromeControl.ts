import type { BrowserCommand, BrowserController } from '@flexcrew/core/types/datahubBrowser.js';
import { BrowserControls, PAGE_DEPENDENT_ACTIONS, controlReturned } from '../browserControl.js';

/** What the user asked for with the buttons the extension draws in the Chrome tab. */
export type ChromeControlRequest = 'take' | 'give-back';

/** The parts of the Chrome bridge this needs. */
export interface ChromeControlBridge {
  /** Show in Chrome who has control. Best effort: an older extension or no connection shows nothing. */
  showControl(owner: BrowserController): void;
  onConnected(listener: () => void): void;
  onControlRequest(listener: (request: ChromeControlRequest) => void): void;
}

/** Chrome's other actions only answer "done", so after them the agent has still not seen the page. */
const SHOWS_PAGE: ReadonlySet<BrowserCommand['action']> = new Set(['navigate', 'snapshot', 'screenshot']);

/**
 * Who controls the agent's tab in the user's own Chrome: the same rules as the app's browser, kept apart
 * from them because a chat can use both. There is one agent tab in Chrome, so one chat uses it at a time.
 */
export class ChromeControl {
  private readonly controls: BrowserControls;
  /** Chats whose control is not `none`. */
  private readonly held = new Map<string, BrowserController>();
  private shown: BrowserController = 'none';

  constructor(
    private readonly bridge: ChromeControlBridge,
    changed: (name: string) => void,
    timeoutMs?: number
  ) {
    this.controls = new BrowserControls((name) => {
      const owner = this.controls.owner(name);
      if (owner === 'none') this.held.delete(name);
      else this.held.set(name, owner);
      this.show();
      changed(name);
    }, timeoutMs);
    // The extension forgets who has control when its connection ends.
    bridge.onConnected(() => {
      this.shown = 'none';
      this.show();
    });
    bridge.onControlRequest((request) => {
      for (const name of [...this.held.keys()]) {
        if (request === 'take') this.take(name);
        else this.giveBack(name);
      }
    });
  }

  private show(): void {
    const owners = [...this.held.values()];
    const owner = owners.includes('user') ? 'user' : owners.includes('agent') ? 'agent' : 'none';
    if (owner === this.shown) return;
    this.shown = owner;
    this.bridge.showControl(owner);
  }

  owner(name: string): BrowserController {
    return this.controls.owner(name);
  }

  beginTurn(name: string): void {
    this.controls.beginTurn(name);
  }

  endTurn(name: string): void {
    this.controls.endTurn(name);
  }

  take(name: string): boolean {
    return this.controls.take(name);
  }

  giveBack(name: string): boolean {
    return this.controls.giveBack(name);
  }

  /** Run one agent command in Chrome once the agent has control. `execute` sends it to the extension. */
  run(
    name: string,
    signal: AbortSignal | undefined,
    command: BrowserCommand,
    execute: (command: BrowserCommand) => Promise<unknown>
  ): Promise<unknown> {
    if ([...this.held.keys()].some((other) => other !== name))
      return Promise.reject(new Error('Another chat is using the agent tab in Chrome. Try again when it has finished.'));
    return this.controls.run(name, signal, async () => {
      if (this.controls.changedByUser(name) && PAGE_DEPENDENT_ACTIONS.has(command.action)) {
        const snapshot = await execute({ action: 'snapshot' });
        this.controls.pageSeen(name);
        return controlReturned(command.action, snapshot);
      }
      const result = await execute(command);
      if (SHOWS_PAGE.has(command.action)) this.controls.pageSeen(name);
      return result;
    });
  }
}

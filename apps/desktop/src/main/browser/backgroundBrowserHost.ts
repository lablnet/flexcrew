import type {
  BackgroundBrowser,
  BackgroundBrowserCommand,
  BackgroundBrowserState,
} from '@flexcrew/core/types/backgroundBrowser.js';
import { dataHubBrowser, type DataHubBrowserService } from './datahubBrowser.js';
import { sendToPrimaryWindow } from '../windowRegistry.js';

/**
 * Lets the agent use a chat's in-app browser page without the browser pane being open. It is the
 * same page the pane shows, or the agent's tab in the user's own Chrome when they chose that: this adapter only runs commands on it out of view, reports whether it
 * is out of view, and asks the app to open the pane when the user should see it.
 */
export class BackgroundBrowserHost implements BackgroundBrowser {
  /** Chats whose sign-in prompt already opened the pane, so it is not reopened on every update. */
  private readonly prompted = new Set<string>();

  constructor(
    private readonly browser: DataHubBrowserService,
    private readonly publishState: (state: BackgroundBrowserState) => void,
    private readonly showPane: (sessionName: string) => void
  ) {
    browser.subscribe((page) => {
      const state = this.state(page.sessionName);
      // A sign-in or CAPTCHA needs the user: open the pane on the page, once per prompt.
      if (state.waitingForUser && !state.inView) {
        if (!this.prompted.has(page.sessionName)) {
          this.prompted.add(page.sessionName);
          this.showPane(page.sessionName);
        }
      } else if (!state.waitingForUser) {
        this.prompted.delete(page.sessionName);
      }
      this.publishState(state);
    });
  }

  state(sessionName: string): BackgroundBrowserState {
    // The user sees their Chrome themselves, so nothing is working out of view and no pane needs to open.
    if (this.browser.usesChrome()) return { sessionName, engine: 'chrome', open: true, url: '', title: '', inView: true, paused: false };
    const page = this.browser.state(sessionName);
    return {
      sessionName,
      engine: 'built-in',
      open: page.open,
      url: page.url,
      title: page.title,
      inView: page.open && !this.browser.isBackground(sessionName),
      controller: page.controller,
      paused: page.paused,
      waitingForUser: page.handoff ? { kind: page.handoff.kind, message: page.handoff.message } : undefined,
    };
  }

  command(sessionName: string, command: BackgroundBrowserCommand, signal?: AbortSignal): Promise<unknown> {
    return this.browser.backgroundCommand(sessionName, command, signal);
  }

  reveal(sessionName: string): void {
    this.showPane(sessionName);
  }
}

/** The application's adapter: state goes to the trusted main window, and Show opens the browser pane. */
export const backgroundBrowserHost = new BackgroundBrowserHost(
  dataHubBrowser,
  (state) => sendToPrimaryWindow('background-browser:state', state),
  (sessionName) => sendToPrimaryWindow('agent:browser-opened', { sessionName })
);

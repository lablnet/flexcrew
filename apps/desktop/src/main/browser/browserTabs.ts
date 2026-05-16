import type { BrowserSession } from './datahubBrowserSession.js';
import type { DataHubBrowserState } from '@flexcrew/core/types/datahubBrowser.js';

/** Create independent page state; a new tab must not inherit another tab's draft, preview, or pause. */
export function emptyBrowserState(sessionName: string): DataHubBrowserState {
  return {
    sessionName,
    protocolVersion: 2,
    open: false,
    url: '',
    title: '',
    loading: false,
    paused: false,
    recording: false,
    canGoBack: false,
    canGoForward: false,
    recordedTemplates: [],
    preview: [],
    tabs: [],
  };
}

/** Track bounded native tabs per chat; lifecycle and active execution remain owned by the browser host. */
export class BrowserTabs {
  private readonly groups = new Map<string, BrowserSession[]>();
  /** Return retained tabs without exposing mutable collection storage. */
  list(name: string): BrowserSession[] {
    return [...(this.groups.get(name) ?? [])];
  }
  /** Register a newly created native page under its owning chat. */
  add(name: string, entry: BrowserSession): void {
    this.groups.set(name, [...this.list(name), entry]);
  }
  /** Locate a retained page by its opaque tab ID. */
  get(name: string, id: string): BrowserSession | undefined {
    return this.groups.get(name)?.find((entry) => entry.tabId === id);
  }
  /** Remove a page reference before the host closes its native web contents. */
  remove(name: string, id: string): void {
    const entries = this.list(name).filter((entry) => entry.tabId !== id);
    if (entries.length) this.groups.set(name, entries);
    else this.groups.delete(name);
  }
  /** Produce metadata for the trusted renderer without exposing remote-page capabilities. */
  metadata(name: string) {
    return this.list(name).map((entry) => ({
      id: entry.tabId,
      title: entry.view.webContents.getTitle() || 'New tab',
      url: entry.view.webContents.getURL() === 'about:blank' ? '' : entry.view.webContents.getURL(),
    }));
  }
}

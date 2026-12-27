import { join } from 'node:path';
import { WebContentsView, type Rectangle, type View } from 'electron';
import { trustApplicationContents } from '../ipcSecurity.js';
import { AGENT_OVERLAY_URL } from './agentOverlayPage.js';
import { travelMs, type CursorPoint, type CursorStep } from './cursorPlan.js';

/**
 * A transparent view stacked directly above one chat's browser page while the agent has control. It
 * draws the agent's cursor and, because it is on top, receives the user's mouse and scrolling, so they
 * never reach the page. The agent's own input is sent to the page itself and is not affected. Being a
 * separate view, it is not in the page's screenshots and outlives the page's navigations.
 */
export class AgentOverlay {
  private readonly view: WebContentsView;
  private readonly ready: Promise<void>;
  private parent: View | null = null;
  private position: CursorPoint | null = null;
  private last: CursorStep | null = null;

  constructor() {
    this.view = new WebContentsView({
      webPreferences: {
        preload: join(import.meta.dirname, '../preload/agentOverlay.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    this.view.setBackgroundColor('#00000000');
    const contents = this.view.webContents;
    trustApplicationContents(contents, 'agent-overlay');
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    this.ready = contents.loadURL(AGENT_OVERLAY_URL).then(() => {
      if (this.last) this.send(this.last);
    });
    // A layer that failed to load still shields the page; the bar keeps its own Take control button.
    this.ready.catch(() => {});
  }

  get contentsId(): number {
    return this.view.webContents.isDestroyed() ? -1 : this.view.webContents.id;
  }

  get shown(): boolean {
    return this.parent !== null;
  }

  /** Put the layer on top of `parent`'s views at the page's bounds. Safe to call repeatedly. */
  attach(parent: View, bounds: Rectangle): void {
    if (this.view.webContents.isDestroyed()) return;
    if (this.parent !== parent) this.detach();
    // Adding a view its parent already holds moves it to the top, so do it only when something is above it.
    if (parent.children.at(-1) !== this.view) parent.addChildView(this.view);
    this.parent = parent;
    const now = this.view.getBounds();
    if (now.x !== bounds.x || now.y !== bounds.y || now.width !== bounds.width || now.height !== bounds.height)
      this.view.setBounds(bounds);
  }

  detach(): void {
    const parent = this.parent;
    this.parent = null;
    if (parent?.children.includes(this.view)) parent.removeChildView(this.view);
  }

  /** Move the cursor. Returns how long the move takes; the caller acts when it has arrived. */
  moveTo(point: CursorPoint, label: string, reducedMotion: boolean, duration?: number): number {
    const travel = reducedMotion ? 0 : duration ?? (this.position ? travelMs(this.position, point, false) : 0);
    this.position = point;
    this.send({ label, point, travelMs: travel });
    return travel;
  }

  label(label: string): void {
    // The first action may have no target; the cursor then waits in the middle of the page.
    const { width, height } = this.view.getBounds();
    if (label && !this.position) this.position = { x: Math.round(width / 2), y: Math.round(height / 2) };
    this.send({ label, point: this.position ?? undefined });
  }

  private send(step: CursorStep): void {
    this.last = step;
    if (!this.view.webContents.isDestroyed()) this.view.webContents.send('agent-overlay:step', step);
  }

  dispose(): void {
    this.detach();
    if (!this.view.webContents.isDestroyed()) this.view.webContents.close();
  }
}

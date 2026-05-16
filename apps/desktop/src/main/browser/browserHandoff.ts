import { runBrowserDom } from './datahubDocument.js';
import { browserDuration } from './browserRun.js';
import type { BrowserSession } from './datahubBrowserSession.js';
import type { DataHubAccessGate } from '@flexcrew/core/types/datahubBrowser.js';
import { DataHubOperationError } from '@flexcrew/core/services/datahub/operationErrors.js';

/** Own a suspended operation while the human signs in; only explicit user continuation releases it. */
export class BrowserHandoff {
  private continuation?: () => void;
  /** Bind the handoff to one browser session and its state publisher. */
  constructor(
    private readonly entry: BrowserSession,
    private readonly publish: () => void
  ) {}

  /** Detect a gate before extraction and retain the in-flight workflow instead of cancelling it. */
  async inspect(): Promise<boolean> {
    const { entry } = this;
    const gate = (await runBrowserDom(
      entry.view.webContents,
      'access_gate'
    )) as DataHubAccessGate | null;
    if (!gate) return false;
    const run = entry.run;
    if (!run) throw new Error('Browser handoff requires an active operation.');
    run.suspend();
    entry.state.handoff = { ...gate, startedAt: Date.now() };
    entry.state.paused = true;
    entry.state.pauseReason = 'handoff';
    entry.capture = undefined;
    entry.state.execution = {
      ...(entry.state.execution?.id === run.id ? entry.state.execution : {}),
      ...run.timing(),
      status: 'waiting',
      message: gate.message,
    };
    this.publish();
    let cleanup = () => {};
    try {
      await new Promise<void>((resolve, reject) => {
        /** Stop waiting promptly on Cancel, Stop, session closure, or handoff timeout. */
        const aborted = () => {
          try {
            run.check();
          } catch (error) {
            reject(error);
          }
        };
        const timer = setTimeout(
          () =>
            reject(
              new DataHubOperationError(
                'TIMEOUT',
                'Sign-in handoff timed out. Retry when you are ready.'
              )
            ),
          browserDuration('DATAHUB_HANDOFF_TIMEOUT_MS', 600_000)
        );
        cleanup = () => {
          clearTimeout(timer);
          run.controller.signal.removeEventListener('abort', aborted);
        };
        this.continuation = resolve;
        run.controller.signal.addEventListener('abort', aborted, { once: true });
        if (run.controller.signal.aborted) aborted();
      });
    } finally {
      cleanup();
      this.continuation = undefined;
      entry.state.handoff = undefined;
      run.resume();
      this.publish();
    }
    run.check();
    return true;
  }

  /** Verify that the gate disappeared; never resume just because the user clicked the button. */
  async complete(): Promise<void> {
    const gate = (await runBrowserDom(this.entry.view.webContents, 'access_gate', {
      includeOffscreen: true,
    })) as DataHubAccessGate | null;
    if (gate)
      throw new Error(
        gate.kind === 'captcha'
          ? 'Verification is still visible. Complete it before continuing.'
          : 'The sign-in form is still visible. Finish signing in before continuing.'
      );
    if (!this.continuation) throw new Error('There is no active sign-in handoff to continue.');
    // Consume human interaction events while still in handoff state; they must not pause the resumed run.
    await runBrowserDom(this.entry.view.webContents, 'drain');
    const continuation = this.continuation;
    if (!continuation || !this.entry.state.handoff)
      throw new Error('The handoff ended before continuation. Start a new request.');
    this.entry.run?.check();
    this.entry.state.paused = false;
    this.entry.state.pauseReason = undefined;
    this.entry.state.error = undefined;
    if (this.entry.state.execution)
      this.entry.state.execution = {
        ...this.entry.state.execution,
        status: 'running',
        message: 'Sign-in completed. Continuing the workflow…',
      };
    continuation();
  }
}

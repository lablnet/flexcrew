/**
 * Ties a run to the one process of its app it first looked at. Every later look and action
 * names that process as well as the app, and the desktop service refuses the request when the
 * process is gone or another app now holds it: a run never moves to a second copy of the app,
 * or to an app that started under a reused process id, after the user quit the first.
 */

/** What a step aims at: the run's app and, once seen, its process. */
export interface BoundTarget {
  appName: string;
  pid?: number;
}

export class AppBinding {
  private bound: { app: string; pid: number } | null = null;

  /** The target for a step of a run aimed at `app`; undefined for the whole screen. */
  target(app: string | null): BoundTarget | undefined {
    if (!app) return undefined;
    return this.bound?.app === app ? { appName: app, pid: this.bound.pid } : { appName: app };
  }

  /** Records the process a look at `app` came from; only the first one counts. */
  saw(app: string | null, pid: number | undefined): void {
    if (!app || pid === undefined || !Number.isInteger(pid) || pid <= 0) return;
    if (this.bound?.app !== app) this.bound = { app, pid };
  }
}

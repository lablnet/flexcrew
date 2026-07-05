/**
 * Shared types for `app_control`: launching an Electron/Chromium app with a debugging port and
 * driving its pages over the Chrome DevTools Protocol (CDP).
 */

/** How the agent asked to start the app: a shell command, or an executable with arguments. */
export interface AppLaunchRequest {
  /** Shell command (e.g. a dev script). Mutually exclusive with `executable`. */
  command?: string;
  /** Path or name of a binary to run without shell expansion. Mutually exclusive with `command`. */
  executable?: string;
  args?: readonly string[];
  /** Absolute working directory, already checked against the workspace by the caller. */
  cwd: string;
  /** Extra environment variables, shown to the user in the approval. */
  env?: Readonly<Record<string, string>>;
  /** Use a throwaway profile and `FLEXCREW_HOME` (default). False runs against the app's real data. */
  isolated: boolean;
}

/** A fully resolved launch, ready to show for approval and then to run. */
export interface AppLaunchPlan {
  /** The exact shell command line that will run. */
  command: string;
  cwd: string;
  /** Variables added on top of the allowlisted base environment. */
  env: Readonly<Record<string, string>>;
  /** Loopback port the app is told to open for CDP. */
  port: number;
  /** Throwaway directory holding the profile and `FLEXCREW_HOME`; absent when not isolated. */
  profileDir?: string;
  /** The app's own Chromium sandbox is turned off because it runs inside FlexCrew's protected shell. */
  chromiumSandboxDisabled: boolean;
}

export type AppSessionKind = 'launched' | 'attached';

/** What the agent and the host UI may know about one controlled app. */
export interface AppSessionInfo {
  id: string;
  kind: AppSessionKind;
  /** Chat that owns the session. */
  owner: string;
  port: number;
  /** Command line for launched apps; a short description for attached ones. */
  command: string;
  pid?: number;
  startedAt: number;
}

export interface AppPageInfo {
  id: string;
  url: string;
  title: string;
}

/** Accessibility snapshot of one page. `refs` are the element references valid until the next snapshot or navigation. */
export interface AppSnapshot {
  url: string;
  title: string;
  /** Accessibility tree with `[ref=…]` markers. */
  tree: string;
  refs: readonly string[];
  /** Visible page text. */
  text: string;
}

/** An element named either by a snapshot ref or by accessible role and name. */
export type AppElementTarget =
  | { ref: string }
  | { role: string; name?: string };

export interface AppScreenshot {
  mimeType: string;
  base64: string;
}

export type AppLogKind = 'console' | 'network';

export interface AppLogEntry {
  kind: AppLogKind;
  pageId: string;
  /** Console level (`log`, `error`, …) or HTTP status / `failed` for network entries. */
  level: string;
  text: string;
  at: number;
}

/** Why a session ended; reported to observers and in errors. */
export type AppSessionEndReason = 'closed' | 'exited' | 'stopped' | 'timeout' | 'disconnected' | 'shutdown';

/** Bounds that keep a controlled app from consuming unbounded host resources. */
export interface AppControlLimits {
  maxSessionsPerOwner: number;
  maxSessions: number;
  /** A session is closed and its process tree killed after this long. */
  maxRuntimeMs: number;
  /** Default time to wait for the debugging port after launch. */
  launchTimeoutMs: number;
  maxLogEntries: number;
  maxLogEntryChars: number;
  maxScreenshotBytes: number;
  maxPageTextChars: number;
  maxSnapshotChars: number;
  maxEvaluateResultChars: number;
  /** Default time an action waits for its element. */
  actionTimeoutMs: number;
}

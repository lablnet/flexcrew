import type { AppLaunchPlan, AppLaunchRequest } from '../../types/appControl.js';
import type { AppProcess, AppProcessLauncher, Clock, DebugPorts, ProfileStore } from './ports.js';
import { AppControlError } from './errors.js';
import { appLaunchEnvironment } from './launchEnvironment.js';
import { buildLaunchPlan } from './launchPlan.js';
import { truncateText } from './pageContent.js';
import { waitForDebugEndpoint } from './readiness.js';

const MAX_LAUNCH_OUTPUT_CHARS = 2_000;

export interface AppLauncherDeps {
  launcher: AppProcessLauncher;
  ports: DebugPorts;
  profiles: ProfileStore;
  clock: Clock;
}

/** A launch error that carries the tail of the app's output, so the agent can see why it failed. */
export function launchFailure(error: unknown, process?: AppProcess): AppControlError {
  const message = error instanceof Error ? error.message : String(error);
  const output = process?.output().trim();
  return new AppControlError(
    output ? `${message}\nApp output:\n${truncateText(output.slice(-MAX_LAUNCH_OUTPUT_CHARS), MAX_LAUNCH_OUTPUT_CHARS)}` : message
  );
}

/**
 * The launch sequence: reserve a port and a throwaway profile for a plan, then start the approved
 * plan and wait for its debugging port. Knows nothing about sessions or who owns them.
 */
export class AppLauncher {
  constructor(private readonly deps: AppLauncherDeps) {}

  /**
   * Resolve a request into the exact plan the user will approve. Creates the throwaway profile
   * directory, so a plan that is not started must be passed to `discard`.
   */
  async plan(request: AppLaunchRequest): Promise<AppLaunchPlan> {
    const unsupported = this.deps.launcher.unsupportedReason();
    if (unsupported) throw new AppControlError(unsupported);
    const port = await this.deps.ports.pickFreePort();
    const profileDir = request.isolated ? this.deps.profiles.create() : undefined;
    try {
      return buildLaunchPlan(request, {
        port,
        profileDir,
        disableChromiumSandbox: this.deps.launcher.launchesAreSandboxed(),
      });
    } catch (error) {
      if (profileDir) this.deps.profiles.remove(profileDir);
      throw error;
    }
  }

  /** Release what `plan` reserved. Safe to call more than once. */
  discard(plan: AppLaunchPlan): void {
    if (plan.profileDir) this.deps.profiles.remove(plan.profileDir);
  }

  /**
   * Start an approved plan and wait until its debugging port answers. On failure the process tree
   * is killed and the plan discarded, so a failed start leaves nothing behind.
   */
  async start(plan: AppLaunchPlan, options: { timeoutMs: number; signal?: AbortSignal }): Promise<AppProcess> {
    const { launcher, ports, clock } = this.deps;
    let process: AppProcess | undefined;
    try {
      // The port was free when the plan was made. If something answers on it now, connecting would
      // hand the agent control of an app the user never approved.
      if (await ports.probeDebugEndpoint(plan.port)) {
        throw new AppControlError('Another program took the chosen debugging port. Launch again to pick a new one.');
      }
      process = await launcher.start({
        command: plan.command,
        cwd: plan.cwd,
        env: appLaunchEnvironment(launcher.baseEnvironment(), plan.env),
      });
      const started = process;
      await waitForDebugEndpoint({
        port: plan.port,
        timeoutMs: options.timeoutMs,
        probe: (port) => ports.probeDebugEndpoint(port),
        sleep: (ms) => clock.sleep(ms),
        now: () => clock.now(),
        hasExited: () => started.hasExited(),
        signal: options.signal,
      });
      return process;
    } catch (error) {
      process?.kill();
      this.discard(plan);
      throw launchFailure(error, process);
    }
  }
}

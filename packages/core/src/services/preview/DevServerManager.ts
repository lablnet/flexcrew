import type { LaunchConfiguration } from './launchConfig.js';
import { localQuoteShell, type QuoteShell } from '../../utils/shellQuote.js';
import { buildPreviewPlan, type PreviewPlan } from './previewPlan.js';
import type { DevServerLauncher, DevServerProcess, PreviewClock, PreviewPorts, PreviewTarget } from './ports.js';

export const PREVIEW_LIMITS = {
  /** Dev servers one chat may run. */
  perOwner: 3,
  total: 8,
  startTimeoutMs: 60_000,
  pollMs: 250,
  logChars: 8_000,
} as const;

export class PreviewError extends Error {}

export interface PreviewInfo {
  name: string;
  owner: string;
  port: number;
  url: string;
  pid?: number;
  running: boolean;
  autoVerify: boolean;
  startedAt: number;
}

interface Entry { owner: string; plan: PreviewPlan; process: DevServerProcess; startedAt: number; ports: PreviewPorts }

export interface DevServerManagerDeps {
  launcher: DevServerLauncher;
  ports: PreviewPorts;
  clock: PreviewClock;
}

/**
 * The dev servers chats have started: one per configuration name per chat, bounded, each on its
 * own loopback port. A chat can only see, read and stop its own servers.
 */
export class DevServerManager {
  private readonly entries: Entry[] = [];

  constructor(private readonly deps: DevServerManagerDeps) {}

  private find(owner: string, name: string): Entry | undefined {
    return this.entries.find(entry => entry.owner === owner && entry.plan.name.toLowerCase() === name.toLowerCase());
  }

  private info(entry: Entry): PreviewInfo {
    return {
      name: entry.plan.name, owner: entry.owner, port: entry.plan.port, url: entry.plan.url, pid: entry.process.pid,
      running: !entry.process.hasExited(), autoVerify: entry.plan.autoVerify, startedAt: entry.startedAt,
    };
  }

  /** Drop servers that have ended by themselves. */
  private prune(): void {
    for (let index = this.entries.length - 1; index >= 0; index--) if (this.entries[index]!.process.hasExited()) this.entries.splice(index, 1);
  }

  list(owner: string): PreviewInfo[] {
    return this.entries.filter(entry => entry.owner === owner).map(entry => this.info(entry));
  }

  /** A running server of this chat with that name, if any. */
  running(owner: string, name: string): PreviewInfo | undefined {
    const entry = this.find(owner, name);
    return entry && !entry.process.hasExited() ? this.info(entry) : undefined;
  }

  /**
   * Decide the port and build the plan to show for approval. The configured port is used unless
   * it is `auto` or another chat's preview already holds it; then a free loopback port is picked.
   */
  async plan(owner: string, config: LaunchConfiguration, cwd: string, target?: PreviewTarget): Promise<PreviewPlan> {
    this.prune();
    if (this.find(owner, config.name)) throw new PreviewError(`"${config.name}" is already running in this chat. Use preview_logs to read it or preview_stop to stop it.`);
    if (this.entries.filter(entry => entry.owner === owner).length >= PREVIEW_LIMITS.perOwner) throw new PreviewError(`This chat already runs ${PREVIEW_LIMITS.perOwner} dev servers. Stop one first.`);
    if (this.entries.length >= PREVIEW_LIMITS.total) throw new PreviewError('Too many dev servers are running across chats. Stop one first.');
    const taken = typeof config.port === 'number' && this.entries.some(entry => entry.plan.port === config.port);
    // A machine reached over ssh or WSL runs the line with a POSIX shell, whatever this computer is.
    const shellOf: QuoteShell = target ? 'posix' : localQuoteShell();
    if (typeof config.port === 'number' && !taken) return buildPreviewPlan(config, cwd, config.port, false, shellOf);
    return buildPreviewPlan(config, cwd, await (target?.ports ?? this.deps.ports).pickFreePort(), true, shellOf);
  }

  /** Start an approved plan and wait until its port answers. Nothing may be added to the plan here. */
  async start(owner: string, plan: PreviewPlan, options: { signal?: AbortSignal; timeoutMs?: number; target?: PreviewTarget } = {}): Promise<PreviewInfo> {
    this.prune();
    const launcher = options.target?.launcher ?? this.deps.launcher;
    const ports = options.target?.ports ?? this.deps.ports;
    if (this.find(owner, plan.name)) throw new PreviewError(`"${plan.name}" is already running in this chat.`);
    const holder = this.entries.find(entry => entry.plan.port === plan.port);
    if (holder) throw new PreviewError(`Port ${plan.port} is in use by the preview "${holder.plan.name}" of the chat ${holder.owner}.`);
    const free = ports.isFree ? await ports.isFree(plan.port) : !(await ports.isListening(plan.port));
    if (!free) throw new PreviewError(`Port ${plan.port} is already in use by another program. Stop it, or set "port": "auto" in launch.json.`);

    const process = await launcher.start({ command: plan.command, cwd: plan.cwd, env: { ...launcher.baseEnvironment(), ...plan.env } });
    const entry: Entry = { owner, plan, process, startedAt: this.deps.clock.now(), ports };
    this.entries.push(entry);
    const deadline = this.deps.clock.now() + Math.min(options.timeoutMs ?? PREVIEW_LIMITS.startTimeoutMs, PREVIEW_LIMITS.startTimeoutMs);
    try {
      for (;;) {
        if (options.signal?.aborted) throw new PreviewError('Starting the dev server was stopped.');
        if (await ports.isListening(plan.port)) return this.info(entry);
        if (process.hasExited()) throw new PreviewError(`The dev server exited before it listened on port ${plan.port}.${this.portHint(plan)}\n${this.tail(process)}`);
        if (this.deps.clock.now() >= deadline) throw new PreviewError(`The dev server did not listen on port ${plan.port} in time.${this.portHint(plan)}\n${this.tail(process)}`);
        await this.deps.clock.sleep(PREVIEW_LIMITS.pollMs);
      }
    } catch (error) {
      this.remove(entry);
      throw error;
    }
  }

  /** When FlexCrew chose the port, the command must honour PORT or `{port}`; say so, and who holds the fixed one. */
  private portHint(plan: PreviewPlan): string {
    return plan.portChosen ? ' The port was chosen by FlexCrew: the command must use the PORT variable or a {port} placeholder in "args".' : '';
  }

  private tail(process: DevServerProcess): string {
    const output = process.output().slice(-PREVIEW_LIMITS.logChars).trim();
    return output ? `Output:\n${output}` : 'It printed nothing.';
  }

  logs(owner: string, name: string): { info: PreviewInfo; output: string } {
    const entry = this.find(owner, name);
    if (!entry) throw new PreviewError(`No dev server named "${name}" was started in this chat.`);
    return { info: this.info(entry), output: entry.process.output().slice(-PREVIEW_LIMITS.logChars) };
  }

  stop(owner: string, name: string): boolean {
    const entry = this.find(owner, name);
    if (!entry) return false;
    this.remove(entry);
    return true;
  }

  private remove(entry: Entry): void {
    const index = this.entries.indexOf(entry);
    if (index >= 0) this.entries.splice(index, 1);
    if (!entry.process.hasExited()) entry.process.kill();
  }

  /** The chat was closed or deleted: its servers go with it. */
  closeOwner(owner: string): void {
    for (const entry of this.entries.filter(candidate => candidate.owner === owner)) this.remove(entry);
  }

  /** Kill everything now (quit, exit handler). */
  shutdownSync(): void {
    for (const entry of [...this.entries]) this.remove(entry);
  }
}

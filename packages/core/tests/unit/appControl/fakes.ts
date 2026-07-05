import type { AppSnapshot } from '../../../src/types/appControl.js';
import type {
  AppProcess,
  AppProcessLauncher,
  CdpClient,
  CdpClientEvents,
  CdpConnector,
  Clock,
  DebugPorts,
  ProfileStore,
} from '../../../src/services/appControl/ports.js';
import { AppControlManager, type AppControlDeps } from '../../../src/services/appControl/AppControlManager.js';

/** In-memory CDP client: one page, scripted snapshots, records every call. */
export class FakeCdpClient implements CdpClient {
  calls: string[] = [];
  closed = false;
  pages = [{ id: 'page_1', url: 'app://index', title: 'Fake' }];
  nextSnapshot: AppSnapshot = { url: 'app://index', title: 'Fake', tree: '- button "Save" [ref=e1]', refs: ['e1'], text: 'Save' };
  constructor(readonly events: CdpClientEvents) {}
  async listPages() { return this.pages; }
  async snapshot() { this.calls.push('snapshot'); return this.nextSnapshot; }
  async screenshot() { return { mimeType: 'image/jpeg', base64: 'AAAA' }; }
  async click(_page: string, target: unknown) { this.calls.push(`click ${JSON.stringify(target)}`); }
  async type(_page: string, target: unknown, text: string) { this.calls.push(`type ${JSON.stringify(target)} ${text}`); }
  async press(_page: string, _target: unknown, key: string) { this.calls.push(`press ${key}`); }
  async select(_page: string, target: unknown, values: readonly string[]) { this.calls.push(`select ${JSON.stringify(target)} ${values.join(',')}`); }
  async evaluate(_page: string, expression: string) { this.calls.push(`evaluate ${expression}`); return { answer: 42 }; }
  async waitFor() { this.calls.push('waitFor'); }
  async close() { this.closed = true; }
}

export class FakeProcess implements AppProcess {
  pid = 4242;
  killed = 0;
  private done = false;
  private resolveExit!: (code: number | null) => void;
  readonly exited = new Promise<number | null>((resolve) => { this.resolveExit = resolve; });
  constructor(private readonly text = '') {}
  hasExited() { return this.done; }
  kill() { this.killed += 1; }
  output() { return this.text; }
  /** Simulate the app quitting on its own. */
  exit(code = 0) { this.done = true; this.resolveExit(code); }
}

export interface FakeWorld {
  manager: AppControlManager;
  clients: FakeCdpClient[];
  processes: FakeProcess[];
  launched: { command: string; cwd: string; env: NodeJS.ProcessEnv }[];
  removed: string[];
  /** Ports that answer as a debugging endpoint. */
  listening: Set<number>;
  clock: { now: number };
  /** Set to make the next launched process never open its port, or exit immediately. */
  behaviour: { opensPort: boolean; exitsEarly: boolean; output: string; connectFails: boolean; unsupported?: string };
}

/** Build a manager on fakes. The fake launcher "opens" the plan's port unless told otherwise. */
export function createFakeWorld(limits: AppControlDeps['limits'] = {}): FakeWorld {
  const world = {
    clients: [] as FakeCdpClient[],
    processes: [] as FakeProcess[],
    launched: [] as FakeWorld['launched'],
    removed: [] as string[],
    listening: new Set<number>(),
    clock: { now: 1_000 },
    behaviour: { opensPort: true, exitsEarly: false, output: '', connectFails: false } as FakeWorld['behaviour'],
  };
  let nextPort = 41_000;
  let profileCount = 0;
  const connector: CdpConnector = {
    async connect(_port, events) {
      if (world.behaviour.connectFails) throw new Error('connect failed');
      const client = new FakeCdpClient(events);
      world.clients.push(client);
      return client;
    },
  };
  const launcher: AppProcessLauncher = {
    unsupportedReason: () => world.behaviour.unsupported,
    launchesAreSandboxed: () => false,
    baseEnvironment: () => ({ PATH: '/usr/bin' }),
    async start(launch) {
      world.launched.push(launch);
      const process = new FakeProcess(world.behaviour.output);
      world.processes.push(process);
      const port = Number(/--remote-debugging-port=(\d+)/.exec(launch.command)?.[1]);
      if (world.behaviour.exitsEarly) process.exit(1);
      else if (world.behaviour.opensPort) world.listening.add(port);
      return process;
    },
  };
  const ports: DebugPorts = {
    pickFreePort: async () => nextPort++,
    probeDebugEndpoint: async (port) => world.listening.has(port),
  };
  const profiles: ProfileStore = {
    create: () => `/tmp/flexcrew-app-control-${++profileCount}`,
    remove: (dir) => { world.removed.push(dir); },
  };
  const clock: Clock = {
    now: () => world.clock.now,
    // Each poll advances the fake clock, so timeouts are reached without real waiting.
    sleep: async (ms) => { world.clock.now += ms; },
  };
  return { ...world, manager: new AppControlManager({ connector, launcher, ports, profiles, clock, limits }) };
}

export const launchRequest = { command: 'electron .', cwd: '/work', isolated: true } as const;

/** Plan and launch with the default request. */
export async function launchApp(world: FakeWorld, owner = 'chat-a') {
  const plan = await world.manager.planLaunch(owner, launchRequest);
  return world.manager.launch(owner, plan);
}

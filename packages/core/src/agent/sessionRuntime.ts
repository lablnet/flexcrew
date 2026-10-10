/**
 * What a host keeps per chat when it runs several agents: the chat's `AgentScope`, its usage and
 * its budget gate. The provider limiter and the per-day usage are shared by all chats of the host.
 * Hosts create one registry and attach `runtime.scope` to the chat's agent (`agent.scope`).
 */
import { createAgentScope, type AgentScope, type AgentScopeInit } from './scope.js';
import { BudgetGate, ZERO_USAGE, addUsage, type BudgetBreach, type UsageLimits, type UsageTotals } from '../services/budget/usageBudget.js';
import { ProviderLimiter, type LimiterWait } from '../services/llm/providerLimiter.js';
import { currentToolSignal } from '../services/agent/interrupt.js';

export interface SessionRuntime {
  readonly sessionName: string;
  readonly scope: AgentScope;
  readonly gate: BudgetGate;
  /** What this chat has used in total (kept across restarts when the host supplies `sessionUsage`). */
  usage: UsageTotals;
  /** Set while the chat waits for the provider (queue or rate limit). */
  providerWait: LimiterWait | null;
}

export interface DayUsage {
  today(): UsageTotals;
  add(usage: UsageTotals): UsageTotals;
}

/** Where a host keeps each chat's total, so it survives a restart. */
export interface SessionUsage {
  get(sessionName: string): UsageTotals;
  set(sessionName: string, usage: UsageTotals): void;
  forget(sessionName: string): void;
}

export interface SessionRuntimeDeps {
  limiter?: ProviderLimiter;
  dayUsage: DayUsage;
  /** Without it a chat's total lives only as long as the host process (tests, one-off hosts). */
  sessionUsage?: SessionUsage;
  /** Current limits from Settings; read on every check so a change applies at once. */
  limits(sessionName: string): UsageLimits;
  /** A chat's pause, provider wait or usage changed (the host refreshes what it shows). */
  onChange?(sessionName: string): void;
  /** A chat started waiting at a budget limit (the host may notify the user). */
  onPaused?(sessionName: string, breach: BudgetBreach): void;
}

export class SessionRuntimeRegistry {
  readonly limiter: ProviderLimiter;
  private readonly runtimes = new Map<string, SessionRuntime>();

  constructor(private readonly deps: SessionRuntimeDeps) {
    this.limiter = deps.limiter ?? new ProviderLimiter();
  }

  /** The runtime of a chat, created on first use. `init` applies only when it is created. */
  for(sessionName: string, init: Omit<AgentScopeInit, 'sessionName'> = {}): SessionRuntime {
    const existing = this.runtimes.get(sessionName);
    if (existing) return existing;

    const changed = () => this.deps.onChange?.(sessionName);
    const gate = new BudgetGate({
      limits: () => this.deps.limits(sessionName),
      sessionUsage: () => runtime.usage,
      dayUsage: () => this.deps.dayUsage.today(),
      onChange: breach => {
        if (breach) this.deps.onPaused?.(sessionName, breach);
        changed();
      },
    });
    const scope = createAgentScope({
      ...init,
      sessionName,
      providerLimiter: this.limiter,
      onProviderWait: wait => {
        runtime.providerWait = wait;
        changed();
      },
      // Stop must end a wait at the gate even when the model call itself carries no signal: fall
      // back to the turn's own signal (this scope's, or the host's process-wide one).
      beforeModelCall: signal => gate.beforeModelCall(signal ?? currentToolSignal()),
      sessionUsage: () => runtime.usage,
      onModelUsage: call => {
        const used = { tokens: call.inputTokens + call.outputTokens, usd: call.usd };
        runtime.usage = addUsage(runtime.usage, used);
        this.deps.sessionUsage?.set(sessionName, runtime.usage);
        this.deps.dayUsage.add(used);
        changed();
      },
    });
    // A chat opened again after a restart continues from what it had already used.
    const runtime: SessionRuntime = { sessionName, scope, gate, usage: this.deps.sessionUsage?.get(sessionName) ?? ZERO_USAGE, providerWait: null };
    this.runtimes.set(sessionName, runtime);
    return runtime;
  }

  get(sessionName: string): SessionRuntime | undefined {
    return this.runtimes.get(sessionName);
  }

  /** Every chat that is paused at a limit. */
  paused(): Array<{ sessionName: string; breach: BudgetBreach }> {
    return [...this.runtimes.values()].flatMap(runtime => (runtime.gate.paused ? [{ sessionName: runtime.sessionName, breach: runtime.gate.paused }] : []));
  }

  /** Limits changed in Settings (or a new day began): let chats that are now within them continue. */
  recheckAll(): void {
    for (const runtime of this.runtimes.values()) runtime.gate.recheck();
  }

  /** Drop a chat's runtime (the chat was deleted). Its turn, if any, must be stopped first. */
  forget(sessionName: string): void {
    this.runtimes.delete(sessionName);
    this.deps.sessionUsage?.forget(sessionName);
  }
}

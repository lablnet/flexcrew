import { Plus, Shield, Trash2 } from 'lucide-react';
import type {
  BrowserSitePermission,
  SitePermissionPolicy,
} from '@flexcrew/core/types/browserProfiles.js';

interface BrowserPermissionsCardProps {
  permissions: BrowserSitePermission[];
  newPattern: string;
  newPolicy: SitePermissionPolicy;
  busyAction: string | null;
  onNewPatternChange: (value: string) => void;
  onNewPolicyChange: (policy: SitePermissionPolicy) => void;
  onAddRule: () => void;
  onUpdateRule: (pattern: string, policy: SitePermissionPolicy) => void;
  onRemoveRule: (pattern: string) => void;
}

/** Presentational card for managing per-site agent automation guardrails (Allow / Ask / Block). */
export function BrowserPermissionsCard({
  permissions,
  newPattern,
  newPolicy,
  busyAction,
  onNewPatternChange,
  onNewPolicyChange,
  onAddRule,
  onUpdateRule,
  onRemoveRule,
}: BrowserPermissionsCardProps) {
  return (
    <section className="rounded-xl border border-white/10 bg-surface-card p-5 space-y-4">
      <div>
        <h3 className="m-0 flex items-center gap-2 text-sm font-semibold text-white">
          <Shield className="h-4 w-4 text-brand-light" />
          Per-Site Agent Permissions
        </h3>
        <p className="mt-1 mb-0 text-xs text-subtle">
          Control which domains the agent can automate automatically, pause for approval on, or never access (e.g. banking or personal email).
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label="Site domain pattern"
          value={newPattern}
          onChange={(e) => onNewPatternChange(e.target.value)}
          placeholder="e.g. chase.com or *.bank.com"
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-input px-3 py-1.5 text-xs text-white outline-none placeholder:text-subtle-dim focus:border-brand/60"
        />
        <select
          aria-label="Permission policy"
          value={newPolicy}
          onChange={(e) => onNewPolicyChange(e.target.value as SitePermissionPolicy)}
          className="rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand/60"
        >
          <option value="allow">Allow</option>
          <option value="ask">Ask first</option>
          <option value="block">Block</option>
        </select>
        <button
          type="button"
          disabled={busyAction !== null || !newPattern.trim()}
          onClick={onAddRule}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border-0 bg-brand px-3 py-1.5 text-xs font-medium text-brand-on disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Rule
        </button>
      </div>

      {permissions.length > 0 ? (
        <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-surface-input">
          {permissions.map((rule) => (
            <div key={rule.pattern} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
              <span className="truncate font-mono text-white">{rule.pattern}</span>
              <div className="flex items-center gap-2 shrink-0">
                <select
                  aria-label={`Policy for ${rule.pattern}`}
                  value={rule.policy}
                  disabled={busyAction !== null}
                  onChange={(e) => onUpdateRule(rule.pattern, e.target.value as SitePermissionPolicy)}
                  className="rounded border border-white/10 bg-surface-canvas px-2 py-1 text-xs text-white outline-none"
                >
                  <option value="allow">Allow</option>
                  <option value="ask">Ask first</option>
                  <option value="block">Block</option>
                </select>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => onRemoveRule(rule.pattern)}
                  className="cursor-pointer rounded border-0 bg-transparent p-1 text-subtle hover:text-rose-300"
                  title={`Remove rule for ${rule.pattern}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="m-0 text-xs text-subtle-dim">
          No site rules configured yet. All sites default to Allow until you add a rule.
        </p>
      )}
    </section>
  );
}

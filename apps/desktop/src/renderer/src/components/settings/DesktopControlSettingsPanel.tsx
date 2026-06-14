import { Monitor, ShieldAlert, CheckCircle2, XCircle, Trash2, Info } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { useDesktopControlStatus } from '../../hooks/useDesktopControlStatus.js';

function PermissionBadge({ label, status }: { label: string; status: string }) {
  const granted = status === 'granted';
  return (
    <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
      <span className="text-sm text-white">{label}</span>
      <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${granted ? 'text-emerald-300' : 'text-amber-300'}`}>
        {granted ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
        {status.replace('_', ' ')}
      </span>
    </div>
  );
}

export function DesktopControlSettingsPanel() {
  const { snapshot, loading, refresh, requestPermissions, revokeApp, unblockApp } = useDesktopControlStatus();

  if (!snapshot) return null;

  return (
    <div className="mt-6 space-y-6">
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Monitor className="h-4 w-4 text-indigo-300" />
            <h3 className="text-sm font-medium text-white">OS Permissions & Helper</h3>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={loading} onClick={() => void refresh()}>
              Refresh
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={loading || !snapshot.available}
              onClick={() => void requestPermissions(['screen', 'accessibility'])}
            >
              Authorize OS Access
            </Button>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <PermissionBadge label="Screen Recording" status={snapshot.permissions.screenRecording} />
          <PermissionBadge label="Accessibility Control" status={snapshot.permissions.accessibility} />
        </div>

        {!snapshot.available && (
          <p className="flex items-center gap-2 text-xs text-amber-300">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            Native helper binary not found. Build it for your OS to enable desktop control.
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-3">
        <h3 className="text-sm font-medium text-white">Always-allowed apps</h3>
        {snapshot.appPermissions.alwaysAllowedApps.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No apps permanently allowed yet. You will be prompted the first time FlexCrew interacts with an app.
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {snapshot.appPermissions.alwaysAllowedApps.map((appId) => (
              <li key={appId} className="flex items-center justify-between py-2 text-xs text-white">
                <span className="font-mono">{appId}</span>
                <button
                  type="button"
                  onClick={() => void revokeApp(appId)}
                  className="inline-flex items-center gap-1 text-rose-300 hover:text-rose-200"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {snapshot.appPermissions.blockedApps.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-3">
          <h3 className="text-sm font-medium text-white">Blocked apps</h3>
          <ul className="divide-y divide-white/[0.06]">
            {snapshot.appPermissions.blockedApps.map((appId) => (
              <li key={appId} className="flex items-center justify-between py-2 text-xs text-white">
                <span className="font-mono">{appId}</span>
                <button
                  type="button"
                  onClick={() => void unblockApp(appId)}
                  className="text-indigo-300 hover:text-indigo-200"
                >
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-2.5 text-xs text-muted-foreground">
        <div className="flex items-center gap-2 text-sm font-medium text-white">
          <Info className="h-4 w-4 text-indigo-300" />
          <h3>How tool adapters &amp; safety work</h3>
        </div>
        <p>
          <strong className="text-white">Auto / Unified:</strong> Gives every model FlexCrew’s 3 standard tools (
          <code className="text-white/80">Observe desktop</code>, <code className="text-white/80">Inspect UI tree</code>, and{' '}
          <code className="text-white/80">Control desktop</code>).
        </p>
        <p>
          <strong className="text-white">Native:</strong> Never switches your model—it only attaches Anthropic’s or OpenAI’s built-in{' '}
          <code className="text-white/80">computer_use</code> schema when using a supported Claude or OpenAI computer-use model, and falls back to Unified for all other models.
        </p>
        <p>
          <strong className="text-white">Local guardrails:</strong> All actions run locally through FlexCrew’s helper with per-app approvals, sensitive-app blocks, the floating HUD, mouse-move takeover pause, and{' '}
          <code className="text-white/80">Cmd+Shift+Esc</code> / <code className="text-white/80">Ctrl+Alt+Shift+Esc</code> emergency stop.
        </p>
      </div>
    </div>
  );
}

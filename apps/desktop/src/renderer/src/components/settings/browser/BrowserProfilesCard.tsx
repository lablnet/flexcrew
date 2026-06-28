import { Cookie, Plus, Trash2, User } from 'lucide-react';
import type {
  BrowserCookieDomainSummary,
  BrowserProfile,
} from '@flexcrew/core/types/browserProfiles.js';

/** Cookie domains to list, how many were left out, and totals for the header. */
interface CookieSummary {
  visible: BrowserCookieDomainSummary[];
  hiddenCount: number;
  totalCookies: number;
  domainCount: number;
}

interface BrowserProfilesCardProps {
  profiles: BrowserProfile[];
  activeProfileId: string;
  historyCount: number;
  bookmarkCount: number;
  cookies: CookieSummary;
  newProfileName: string;
  busyAction: string | null;
  onNewProfileNameChange: (value: string) => void;
  onSelectProfile: (profileId: string) => void;
  onCreateProfile: () => void;
  onDeleteProfile: (profileId: string) => void;
  onClearCookies: (domain?: string) => void;
  onClearHistory: () => void;
}

/**
 * Presentational card for managing persistent/isolated browser profiles and inspecting stored cookies.
 * Delete/clear callbacks only request the action; the hook asks for confirmation first.
 */
export function BrowserProfilesCard({
  profiles,
  activeProfileId,
  historyCount,
  bookmarkCount,
  cookies,
  newProfileName,
  busyAction,
  onNewProfileNameChange,
  onSelectProfile,
  onCreateProfile,
  onDeleteProfile,
  onClearCookies,
  onClearHistory,
}: BrowserProfilesCardProps) {
  const activeProfile = profiles.find((p) => p.id === activeProfileId);

  return (
    <section className="rounded-xl border border-white/10 bg-surface-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="m-0 flex items-center gap-2 text-sm font-semibold text-white">
            <User className="h-4 w-4 text-brand-light" />
            Browser Profiles & Cookies
          </h3>
          <p className="mt-1 mb-0 text-xs text-subtle">
            Persistent profiles keep logins and cookies across chats and restarts. Use Isolated for clean per-chat sessions. The default profile applies to new chats; a chat can pick its own from the browser pane. Bookmarks and history shown are the default profile's.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-subtle">
          <span>{bookmarkCount} bookmarks</span>
          <span>{historyCount} history</span>
          {historyCount > 0 && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onClearHistory}
              className="cursor-pointer border-0 bg-transparent p-0 text-xs text-rose-300 hover:underline disabled:opacity-40"
            >
              Clear history
            </button>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        {profiles.map((profile) => {
          const isActive = profile.id === activeProfileId;
          const isBuiltIn = profile.id === 'default' || profile.id === 'isolated';
          return (
            <div
              key={profile.id}
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                isActive
                  ? 'border-brand/60 bg-brand/10 text-white'
                  : 'border-white/[0.08] bg-surface-input text-subtle-light'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectProfile(profile.id)}
                disabled={busyAction !== null}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left text-inherit"
              >
                <span className="truncate font-medium text-white">{profile.name}</span>
                <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-subtle">
                  {profile.persistent ? 'Persistent' : 'Ephemeral'}
                </span>
                {isActive && (
                  <span className="rounded bg-brand/20 px-1.5 py-0.5 text-[10px] text-brand-lightest">
                    Default
                  </span>
                )}
              </button>
              {!isBuiltIn && (
                <button
                  type="button"
                  title="Delete profile"
                  disabled={busyAction !== null}
                  onClick={() => onDeleteProfile(profile.id)}
                  className="cursor-pointer rounded border-0 bg-transparent p-1 text-subtle hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <input
          aria-label="New browser profile name"
          value={newProfileName}
          onChange={(e) => onNewProfileNameChange(e.target.value)}
          placeholder="New profile name (e.g. Work, Personal)"
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-input px-3 py-1.5 text-xs text-white outline-none placeholder:text-subtle-dim focus:border-brand/60"
        />
        <button
          type="button"
          disabled={busyAction !== null || !newProfileName.trim()}
          onClick={onCreateProfile}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border-0 bg-brand px-3 py-1.5 text-xs font-medium text-brand-on disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Profile
        </button>
      </div>

      {activeProfile?.persistent && (
        <div className="space-y-2 border-t border-white/[0.06] pt-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-medium text-white">
              <Cookie className="h-3.5 w-3.5 text-subtle" />
              Stored Cookies ({cookies.totalCookies} across {cookies.domainCount} domains)
            </span>
            {cookies.domainCount > 0 && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => onClearCookies()}
                className="cursor-pointer border-0 bg-transparent p-0 text-xs text-rose-300 hover:underline disabled:opacity-40"
              >
                Clear all cookies
              </button>
            )}
          </div>
          {cookies.domainCount > 0 ? (
            <div className="max-h-36 overflow-y-auto divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-surface-input">
              {cookies.visible.map((item) => (
                <div key={item.domain} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                  <span className="truncate text-white">{item.domain}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-subtle">{item.count} cookies</span>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => onClearCookies(item.domain)}
                      className="cursor-pointer border-0 bg-transparent p-0.5 text-subtle hover:text-rose-300"
                      title={`Clear cookies for ${item.domain}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
              {cookies.hiddenCount > 0 && (
                <p className="m-0 px-3 py-1.5 text-[11px] text-subtle-dim">+{cookies.hiddenCount} more</p>
              )}
            </div>
          ) : (
            <p className="m-0 text-xs text-subtle-dim">No cookies stored in this profile yet.</p>
          )}
        </div>
      )}
    </section>
  );
}

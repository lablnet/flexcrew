const KEY = 'flexcrew.rightSidebar.v1';

export interface SidebarPrefs {
  /** undefined = user never chose, so the default (closed) applies. */
  collapsed?: boolean;
  /** True once the user has seen or dismissed the first-run hint. */
  hintDismissed: boolean;
}

export const DEFAULT_SIDEBAR_PREFS: SidebarPrefs = { hintDismissed: false };

/** Validates untrusted persisted data. */
export function sanitizeSidebarPrefs(raw: unknown): SidebarPrefs {
  if (!raw || typeof raw !== 'object') return DEFAULT_SIDEBAR_PREFS;
  const r = raw as Record<string, unknown>;
  return {
    collapsed: typeof r.collapsed === 'boolean' ? r.collapsed : undefined,
    hintDismissed: r.hintDismissed === true,
  };
}

export function loadSidebarPrefs(): SidebarPrefs {
  try {
    const text = window.localStorage.getItem(KEY);
    return text ? sanitizeSidebarPrefs(JSON.parse(text)) : DEFAULT_SIDEBAR_PREFS;
  } catch {
    return DEFAULT_SIDEBAR_PREFS;
  }
}

export function saveSidebarPrefs(prefs: SidebarPrefs): void {
  try { window.localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* storage unavailable: preference lasts for this session only */ }
}

/** The sidebar is closed unless the user explicitly opened it. */
export function isCollapsed(prefs: SidebarPrefs): boolean {
  return prefs.collapsed ?? true;
}

import { useCallback, useState } from 'react';
import { Menu } from 'lucide-react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { CommandPalette, cn, useDisclosure, usePersistedFlag } from '@flexcrew/ui';
import type { AuthState } from '../../hooks/useAuth.js';
import { useChatList, type ChatListApi } from '../../hooks/useChatList.js';
import { useGlobalShortcuts } from '../../hooks/useGlobalShortcuts.js';
import { useSidebar } from '../../hooks/useSidebar.js';
import { useWebPaletteItems } from '../../hooks/useWebPaletteItems.js';
import { surfaceFromPath, type WebAgentMode } from '../../lib/modes.js';
import { Sidebar } from './Sidebar.js';
import { WebShellRail } from './WebShellRail.js';

export interface ShellContext {
  chatList: ChatListApi;
  mode: WebAgentMode;
  setMode: (mode: WebAgentMode) => void;
}

/**
 * Signed-in desktop-parity shell: always-visible WebShellRail + collapsible date-grouped SessionSidebar
 * + CommandPalette (⌘K) + global keyboard shortcuts. On narrow screens, the sidebar slides over.
 */
export function AppShell({ auth }: { auth: AuthState }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { chatId } = useParams();
  const chatList = useChatList();
  const drawer = useDisclosure(false);
  const [sidebarOpen, setSidebarOpen] = usePersistedFlag('flexcrew.web.sidebar.open', true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mode, setModeState] = useState<WebAgentMode>(() => {
    try {
      const saved = window.localStorage.getItem('flexcrew.web.mode');
      return saved === 'code' || saved === 'cowork' ? saved : 'chat';
    } catch {
      return 'chat';
    }
  });

  const setMode = useCallback((next: WebAgentMode) => {
    setModeState(next);
    try { window.localStorage.setItem('flexcrew.web.mode', next); } catch { /* ignore */ }
  }, []);

  const sidebar = useSidebar(chatList, (deleted) => { if (deleted === chatId) navigate('/'); });
  const activeSurface = surfaceFromPath(location.pathname);

  const go = useCallback((path: string) => {
    drawer.setOpen(false);
    navigate(path);
  }, [drawer, navigate]);

  const handleSelectMode = useCallback((next: WebAgentMode) => {
    setMode(next);
    if (activeSurface !== 'chat') go('/');
  }, [activeSurface, go, setMode]);

  useGlobalShortcuts({
    onTogglePalette: () => setPaletteOpen((open) => !open),
    onToggleSidebar: () => setSidebarOpen(!sidebarOpen),
    onOpenSettings: () => go('/settings'),
    onNewChat: () => go('/'),
  });

  const paletteItems = useWebPaletteItems({
    chats: chatList.chats,
    onNewChat: () => go('/'),
    onOpenChat: (id) => go(`/c/${id}`),
    onSelectMode: handleSelectMode,
    onNavigate: go,
  });

  const showSessionSidebar = activeSurface === 'chat' && sidebarOpen;

  const sidebarNode = (
    <Sidebar
      list={chatList}
      sidebar={sidebar}
      activeChatId={chatId}
      mode={mode}
      onModeChange={handleSelectMode}
      email={auth.session?.user.email}
      onNewChat={() => go('/')}
      onOpenChat={(id) => go(`/c/${id}`)}
    />
  );

  return (
    <div className="flex h-full bg-surface-canvas">
      <div className="hidden md:flex">
        <WebShellRail
          activeSurface={activeSurface}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
          onNavigate={go}
          onOpenPalette={() => setPaletteOpen(true)}
          onSignOut={() => void auth.signOut()}
        />
      </div>

      {/* Session sidebar: static on wide screens when open in chat surface, slide-over drawer on mobile. */}
      <div
        className={cn(
          drawer.open ? 'fixed inset-y-0 left-0 z-40 flex shadow-2xl' : 'hidden',
          showSessionSidebar ? 'md:static md:z-auto md:flex md:shadow-none' : 'md:hidden',
        )}
      >
        <div className="flex md:hidden">
          <WebShellRail
            activeSurface={activeSurface}
            sidebarOpen={true}
            onToggleSidebar={() => drawer.setOpen(false)}
            onNavigate={go}
            onOpenPalette={() => { drawer.setOpen(false); setPaletteOpen(true); }}
            onSignOut={() => void auth.signOut()}
          />
        </div>
        {sidebarNode}
      </div>

      {drawer.open && (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-30 cursor-default border-0 bg-scrim md:hidden"
          onClick={() => drawer.setOpen(false)}
        />
      )}

      <main className="flex min-w-0 flex-1 flex-col">
        <button
          type="button"
          onClick={drawer.toggle}
          aria-label="Open menu"
          className="m-2 w-fit cursor-pointer rounded-md border-0 bg-transparent p-2 text-subtle hover:bg-white/[0.06] md:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <Outlet context={{ chatList, mode, setMode } satisfies ShellContext} />
      </main>

      <CommandPalette open={paletteOpen} items={paletteItems} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}

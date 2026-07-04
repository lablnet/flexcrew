import { Menu } from 'lucide-react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { cn, useDisclosure } from '@flexcrew/ui';
import type { AuthState } from '../../hooks/useAuth.js';
import { useChatList, type ChatListApi } from '../../hooks/useChatList.js';
import { useSidebar } from '../../hooks/useSidebar.js';
import { Sidebar } from './Sidebar.js';

export interface ShellContext {
  chatList: ChatListApi;
}

/** Signed-in layout: sidebar plus the routed page. On narrow screens the sidebar slides over the page. */
export function AppShell({ auth }: { auth: AuthState }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { chatId } = useParams();
  const chatList = useChatList();
  const drawer = useDisclosure(false);
  const sidebar = useSidebar(chatList, (deleted) => { if (deleted === chatId) navigate('/'); });

  const section = location.pathname.startsWith('/workspaces') ? 'workspaces' : location.pathname.startsWith('/settings') ? 'settings' : 'chat';
  const go = (path: string) => { drawer.setOpen(false); navigate(path); };

  const sidebarNode = (
    <Sidebar
      list={chatList}
      sidebar={sidebar}
      activeChatId={chatId}
      section={section}
      email={auth.session?.user.email}
      onNewChat={() => go('/')}
      onOpenChat={(id) => go(`/c/${id}`)}
      onNavigate={go}
      onSignOut={() => void auth.signOut()}
    />
  );

  return (
    <div className="flex h-full bg-surface-canvas">
      {/* One sidebar instance: static on wide screens, a slide-over drawer on narrow ones (so dialogs it owns render once). */}
      <div className={cn(drawer.open ? 'fixed inset-y-0 left-0 z-40 flex shadow-2xl' : 'hidden', 'md:static md:z-auto md:flex md:shadow-none')}>{sidebarNode}</div>
      {drawer.open && <button type="button" aria-label="Close menu" className="fixed inset-0 z-30 cursor-default border-0 bg-scrim md:hidden" onClick={() => drawer.setOpen(false)} />}
      <main className="flex min-w-0 flex-1 flex-col">
        <button type="button" onClick={drawer.toggle} aria-label="Open menu" className="m-2 w-fit cursor-pointer rounded-md border-0 bg-transparent p-2 text-subtle hover:bg-white/[0.06] md:hidden">
          <Menu className="h-5 w-5" />
        </button>
        <Outlet context={{ chatList } satisfies ShellContext} />
      </main>
    </div>
  );
}

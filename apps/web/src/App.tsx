import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell.js';
import { RequireAuth } from './components/layout/RequireAuth.js';
import { useAuth } from './hooks/useAuth.js';
import { AuthPage } from './pages/AuthPage.js';
import { ChatPage } from './pages/ChatPage.js';
import { DataHubPage } from './pages/DataHubPage.js';
import { DesktopConnectPage } from './pages/DesktopConnectPage.js';
import { DesignPage } from './pages/DesignPage.js';
import { DiagramPage } from './pages/DiagramPage.js';
import { FinancePage } from './pages/FinancePage.js';
import { SharedChatPage } from './pages/SharedChatPage.js';
import { OAuthCallbackPage } from './pages/OAuthCallbackPage.js';
import { ProjectsPage } from './pages/ProjectsPage.js';
import { SchedulesPage } from './pages/SchedulesPage.js';
import { SettingsPage } from './pages/SettingsPage.js';
import { UpdatePasswordPage } from './pages/UpdatePasswordPage.js';
import { WorkspacePage } from './pages/WorkspacePage.js';
import { WorkspacesPage } from './pages/WorkspacesPage.js';

export function App() {
  const auth = useAuth();
  // A reset link signs the user in; make them set a new password before anything else.
  if (auth.recovering && auth.session) return <UpdatePasswordPage onDone={auth.finishRecovery} />;
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<AuthPage mode="login" auth={auth} />} />
        <Route path="/signup" element={<AuthPage mode="signup" auth={auth} />} />
        <Route path="/reset-password" element={<AuthPage mode="reset" auth={auth} />} />
        <Route path="/s/:token" element={<SharedChatPage />} />
        <Route element={<RequireAuth auth={auth} />}>
          <Route path="/desktop/connect" element={<DesktopConnectPage email={auth.session?.user.email} />} />
          <Route element={<AppShell auth={auth} />}>
            <Route path="/" element={<ChatPage />} />
            <Route path="/c/:chatId" element={<ChatPage />} />
            <Route path="/design" element={<DesignPage />} />
            <Route path="/diagram" element={<DiagramPage />} />
            <Route path="/datahub" element={<DataHubPage />} />
            <Route path="/finance" element={<FinancePage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/schedules" element={<SchedulesPage />} />
            <Route path="/workspaces" element={<WorkspacesPage />} />
            <Route path="/workspaces/:workspaceId" element={<WorkspacePage />} />
            <Route path="/oauth/callback" element={<OAuthCallbackPage />} />
            <Route path="/settings" element={<SettingsPage email={auth.session?.user.email} onAccountDeleted={() => void auth.signOut()} />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

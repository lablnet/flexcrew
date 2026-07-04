import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { RequireAuth } from './components/layout/RequireAuth.js';
import { useAuth } from './hooks/useAuth.js';
import { AuthPage } from './pages/AuthPage.js';
import { ChatPage } from './pages/ChatPage.js';

export function App() {
  const auth = useAuth();
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<AuthPage mode="login" auth={auth} />} />
        <Route path="/signup" element={<AuthPage mode="signup" auth={auth} />} />
        <Route path="/reset-password" element={<AuthPage mode="reset" auth={auth} />} />
        <Route element={<RequireAuth auth={auth} />}>
          <Route path="/" element={<ChatPage auth={auth} />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

import { Navigate } from 'react-router-dom';
import { AuthForm } from '../components/auth/AuthForm.js';
import type { AuthMode } from '../hooks/useAuthForm.js';
import type { AuthState } from '../hooks/useAuth.js';

/** Login, signup and reset share one centered layout. Signed-in users are sent home. */
export function AuthPage({ mode, auth }: { mode: AuthMode; auth: AuthState }) {
  if (auth.session) return <Navigate to="/" replace />;
  return (
    <main className="flex min-h-full items-center justify-center bg-surface-canvas p-6">
      <AuthForm mode={mode} />
    </main>
  );
}

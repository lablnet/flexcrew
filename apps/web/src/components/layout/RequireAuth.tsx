import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { AppLoadingScreen } from '@flexcrew/ui';
import type { AuthState } from '../../hooks/useAuth.js';

/** Route guard: shows the app only for signed-in users. */
export function RequireAuth({ auth }: { auth: AuthState }) {
  const location = useLocation();
  if (auth.loading) return <AppLoadingScreen />;
  return auth.session ? <Outlet /> : <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
}

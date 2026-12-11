import { useCallback, useEffect, useState } from 'react';
import AmbientBackdrop from './components/AmbientBackdrop.jsx';
import BrandLogo from './components/BrandLogo.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import AdminPage from './pages/AdminPage.jsx';
import CheckInPage from './pages/CheckInPage.jsx';
import CounterWorkspacePage from './pages/CounterWorkspacePage.jsx';
import HealthPage from './pages/HealthPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import QueueBoardPage from './pages/QueueBoardPage.jsx';
import SuperAdminPage from './pages/SuperAdminPage.jsx';

function normalizePath(pathname) {
  if (!pathname || pathname === '/') return '/';
  return pathname.replace(/\/+$/, '') || '/';
}

function AppShell() {
  const [path, setPath] = useState(() =>
    normalizePath(window.location.pathname)
  );
  const { user, isAuthenticated, logout } = useAuth();

  const navigate = useCallback((nextPath, { replace = false } = {}) => {
    const [rawPath] = String(nextPath).split('?');
    const target = normalizePath(rawPath);
    const fullUrl = nextPath;
    const currentFull = `${normalizePath(window.location.pathname)}${window.location.search}`;
    if (fullUrl === currentFull) {
      setPath(target);
      return;
    }

    if (replace) {
      window.history.replaceState({}, '', fullUrl);
    } else {
      window.history.pushState({}, '', fullUrl);
    }
    setPath(target);
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setPath(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Redirect legacy /staff path to the role-specific home
  useEffect(() => {
    if (path === '/staff' && isAuthenticated && user) {
      const target =
        user.role === 'super_admin'
          ? '/super-admin'
          : user.role === 'admin'
            ? '/admin'
            : '/workspace';
      navigate(target, { replace: true });
    }
  }, [path, isAuthenticated, user, navigate]);

  const isCheckIn = path === '/' || path === '/check-in';

  const navLinkClass = (active) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium transition ${
      active
        ? 'bg-[#1F5E4B] text-white'
        : 'text-[#5E5A52] hover:bg-[#EDE8DD] hover:text-[#1D1B18]'
    }`;

  let content = <CheckInPage />;
  if (path === '/board') {
    content = <QueueBoardPage />;
  } else if (path === '/health') {
    content = <HealthPage />;
  } else if (path === '/login') {
    content = <LoginPage onNavigate={navigate} />;
  } else if (path === '/workspace') {
    content = (
      <ProtectedRoute
        allowedRoles={['super_admin', 'admin', 'operator']}
        onNavigate={navigate}
      >
        <CounterWorkspacePage />
      </ProtectedRoute>
    );
  } else if (path === '/admin') {
    content = (
      <ProtectedRoute
        allowedRoles={['super_admin', 'admin']}
        onNavigate={navigate}
      >
        <AdminPage onNavigate={navigate} />
      </ProtectedRoute>
    );
  } else if (path === '/super-admin') {
    content = (
      <ProtectedRoute allowedRoles={['super_admin']} onNavigate={navigate}>
        <SuperAdminPage onNavigate={navigate} />
      </ProtectedRoute>
    );
  } else if (path === '/staff') {
    content = (
      <ProtectedRoute
        allowedRoles={['super_admin', 'admin', 'operator']}
        onNavigate={navigate}
      >
        {user?.role === 'super_admin' ? (
          <SuperAdminPage onNavigate={navigate} />
        ) : user?.role === 'admin' ? (
          <AdminPage onNavigate={navigate} />
        ) : (
          <CounterWorkspacePage />
        )}
      </ProtectedRoute>
    );
  }

  const isWideView =
    path === '/board' ||
    path === '/workspace' ||
    path === '/admin' ||
    path === '/super-admin' ||
    path === '/staff';

  const isStaffRoute =
    path === '/workspace' ||
    path === '/admin' ||
    path === '/super-admin' ||
    path === '/staff';

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#F6F3EC] text-[#1D1B18]">
      {!isStaffRoute && <AmbientBackdrop />}

      <header className="relative z-10 border-b border-[#E2DDD3] bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={() =>
              navigate(
                isAuthenticated
                  ? user?.role === 'super_admin'
                    ? '/super-admin'
                    : user?.role === 'admin'
                      ? '/admin'
                      : '/workspace'
                  : '/check-in'
              )
            }
            className="text-left focus:outline-none"
          >
            <BrandLogo size="sm" showSubtitle />
          </button>

          <nav className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {!isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={() => navigate('/check-in')}
                  className={navLinkClass(isCheckIn)}
                >
                  Check-in
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/board')}
                  className={navLinkClass(path === '/board')}
                >
                  Queue Board
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className={navLinkClass(path === '/login')}
                >
                  Staff Login
                </button>
              </>
            ) : (
              <>
                {user?.role === 'super_admin' && (
                  <button
                    type="button"
                    onClick={() => navigate('/super-admin')}
                    className={navLinkClass(path === '/super-admin')}
                  >
                    Super Admin
                  </button>
                )}
                {(user?.role === 'super_admin' || user?.role === 'admin') && (
                  <button
                    type="button"
                    onClick={() => navigate('/admin')}
                    className={navLinkClass(path === '/admin')}
                  >
                    Admin Console
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate('/workspace')}
                  className={navLinkClass(path === '/workspace')}
                >
                  Counter Desk
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/check-in')}
                  className={navLinkClass(isCheckIn)}
                >
                  Check-in
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/board')}
                  className={navLinkClass(path === '/board')}
                >
                  Queue Board
                </button>

                <div className="ml-1 flex items-center gap-2 border-l border-[#E2DDD3] pl-3">
                  <span className="hidden text-xs text-[#5E5A52] md:inline">
                    {user?.name}{' '}
                    <span className="rounded bg-[#EDE8DD] px-1.5 py-0.5 text-[11px] font-semibold text-[#1D1B18]">
                      {user?.role === 'super_admin'
                        ? 'Super Admin'
                        : user?.role === 'admin'
                          ? 'Admin'
                          : 'Staff'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      navigate('/login', { replace: true });
                    }}
                    className="rounded-lg border border-[#D8D2C6] bg-white px-3 py-1.5 text-xs font-semibold text-[#1D1B18] transition hover:bg-[#F6F3EC]"
                  >
                    Sign out
                  </button>
                </div>
              </>
            )}
          </nav>
        </div>
      </header>

      <main
        className={`relative z-10 flex flex-1 justify-center px-4 py-6 sm:px-6 sm:py-8 ${
          isWideView ? 'items-start' : 'items-center'
        }`}
      >
        {content}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}

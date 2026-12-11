import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext.jsx';

export default function ProtectedRoute({
  allowedRoles = ['admin', 'operator'],
  onNavigate,
  children,
}) {
  const { user, loading, isAuthenticated } = useAuth();

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      onNavigate('/login', { replace: true });
    }
  }, [loading, isAuthenticated, onNavigate]);

  if (loading) {
    return (
      <section className="mx-auto w-full max-w-md rounded-2xl border border-[#E2DDD3] bg-white p-8 text-center shadow-sm">
        <p className="text-sm text-[#5E5A52]">Verifying your session...</p>
      </section>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  if (!allowedRoles.includes(user.role)) {
    const fallbackPath =
      user.role === 'super_admin'
        ? '/super-admin'
        : user.role === 'admin'
          ? '/admin'
          : '/workspace';
    return (
      <section className="mx-auto w-full max-w-md rounded-2xl border border-[#E8C2B9] bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#A63A2B]">
          403 Access Restricted
        </p>
        <h1 className="mt-1.5 text-2xl font-bold text-[#1D1B18]">
          Higher authorization required
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[#5E5A52]">
          Your account has{' '}
          <span className="font-semibold text-[#1D1B18]">
            {user.role === 'super_admin'
              ? 'Super Admin'
              : user.role === 'admin'
                ? 'Admin'
                : 'Staff'}
          </span>{' '}
          permissions and cannot view this area.
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={() => onNavigate(fallbackPath)}
            className="rounded-xl bg-[#1F5E4B] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#184B3C]"
          >
            Return to your desk
          </button>
        </div>
      </section>
    );
  }

  return children;
}

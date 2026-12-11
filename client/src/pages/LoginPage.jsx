import { useEffect, useState } from 'react';
import BrandLogo from '../components/BrandLogo.jsx';
import { useAuth } from '../context/AuthContext.jsx';

function getHomeForRole(role) {
  if (role === 'super_admin') return '/super-admin';
  if (role === 'admin') return '/admin';
  return '/workspace';
}

export default function LoginPage({ onNavigate }) {
  const { user, login, isAuthenticated, loading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && isAuthenticated && user) {
      onNavigate(getHomeForRole(user.role), {
        replace: true,
      });
    }
  }, [loading, isAuthenticated, user, onNavigate]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const signedInUser = await login(trimmedEmail, password);
      onNavigate(getHomeForRole(signedInUser.role), {
        replace: true,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="fg-enter mx-auto w-full max-w-md rounded-2xl border border-[#E2DDD3] bg-white/95 p-7 shadow-sm backdrop-blur-sm sm:p-10">
      <div className="border-b border-[#EFECE4] pb-5">
        <BrandLogo size="lg" />
        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-[#1F5E4B]">
          Service Centre Portal
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1D1B18]">
          Staff Sign In
        </h1>
        <p className="mt-1.5 text-sm text-[#5E5A52]">
          Sign in with your administrator or counter staff account.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label
            htmlFor="login-email"
            className="block text-sm font-medium text-[#1D1B18]"
          >
            Email address
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@servicecentre.org"
            className="mt-1.5 w-full rounded-xl border border-[#D8D2C6] bg-[#FAF8F4] px-3.5 py-2.5 text-sm text-[#1D1B18] placeholder-[#948E82] transition focus:border-[#1F5E4B] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="block text-sm font-medium text-[#1D1B18]"
          >
            Password
          </label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            className="mt-1.5 w-full rounded-xl border border-[#D8D2C6] bg-[#FAF8F4] px-3.5 py-2.5 text-sm text-[#1D1B18] placeholder-[#948E82] transition focus:border-[#1F5E4B] focus:bg-white focus:outline-none"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#E8C2B9] bg-[#FCEEEA] px-3.5 py-2.5 text-sm text-[#8B2D20]"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-[#1F5E4B] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#184B3C] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </section>
  );
}

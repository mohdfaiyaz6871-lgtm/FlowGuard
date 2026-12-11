import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DisconnectedBanner,
  LiveStatusBadge,
} from '../components/LiveStatus.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocketSync } from '../hooks/useSocketSync.js';
import { apiRequest } from '../lib/api.js';

function roleLabel(role) {
  if (role === 'super_admin') return 'Super Admin';
  if (role === 'admin') return 'Admin';
  return 'Staff';
}

export default function SuperAdminPage({ onNavigate }) {
  const { user, token } = useAuth();
  const [location, setLocation] = useState(null);
  const [stats, setStats] = useState(null);
  const [health, setHealth] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inFlightRef = useRef(false);

  const [locationName, setLocationName] = useState('');
  const [locationTimezone, setLocationTimezone] = useState('');

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState('admin');

  const loadGovernance = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const [locRes, usersRes, healthRes] = await Promise.all([
          apiRequest('/api/v1/location', { token }),
          apiRequest('/api/v1/users', { token }),
          apiRequest('/api/v1/health'),
        ]);
        setLocation(locRes.location);
        setStats(locRes.stats);
        setAccounts(usersRes.users || []);
        setHealth(healthRes);
        if (!silent && locRes.location) {
          setLocationName(locRes.location.name || '');
          setLocationTimezone(locRes.location.timezone || 'UTC');
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load Super Admin dashboard'
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    loadGovernance();
  }, [loadGovernance]);

  const liveStatus = useSocketSync({
    mode: 'staff',
    token,
    events: [
      'staff:updated',
      'location:updated',
      'service:updated',
      'counter:updated',
      'serviceDay:updated',
    ],
    onSync: () => loadGovernance({ silent: true }),
  });

  async function runAction(key, fn, successMessage) {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setBusyKey(key);
    setError('');
    setNotice('');
    try {
      await fn();
      if (successMessage) setNotice(successMessage);
      await loadGovernance({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed');
    } finally {
      inFlightRef.current = false;
      setBusyKey('');
    }
  }

  const isBusy = Boolean(busyKey);

  return (
    <section className="mx-auto w-full max-w-6xl space-y-6">
      <div className="rounded-2xl border border-[#E2DDD3] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFECE4] pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#8C4F07]">
              System Governance
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1D1B18] sm:text-3xl">
              Super Admin Console
            </h1>
            <p className="mt-1 text-sm text-[#5E5A52]">
              Manage centre identity, timezone, system health, and administrator
              permissions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <LiveStatusBadge status={liveStatus} />
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="rounded-xl bg-[#EAF3EF] px-3.5 py-2 text-xs font-semibold text-[#195240] transition hover:bg-[#DAEBE3]"
            >
              Open Operations Console
            </button>
            <button
              type="button"
              disabled={loading || isBusy}
              onClick={() => loadGovernance()}
              className="rounded-xl border border-[#D8D2C6] bg-white px-3.5 py-2 text-xs font-semibold text-[#1D1B18] transition hover:bg-[#F6F3EC] disabled:opacity-60"
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        <div className="mt-5">
          <DisconnectedBanner
            status={liveStatus}
            onRetry={() => loadGovernance()}
          />
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[#E8C2B9] bg-[#FCEEEA] px-4 py-3 text-sm text-[#8B2D20]"
          >
            {error}
          </div>
        )}

        {notice && (
          <div className="mt-4 rounded-xl border border-[#C4DDD2] bg-[#EAF3EF] px-4 py-3 text-sm text-[#195240]">
            {notice}
          </div>
        )}

        {stats && (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: 'Accounts', value: stats.usersCount },
              { label: 'Services', value: stats.servicesCount },
              { label: 'Counters', value: stats.countersCount },
              { label: 'Service Days', value: stats.serviceDaysCount },
              {
                label: 'Database',
                value: health?.database === 'connected' ? 'Online' : 'Offline',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-4"
              >
                <p className="text-xs font-medium text-[#5E5A52]">
                  {item.label}
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-[#1D1B18]">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Location Settings */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runAction(
            'save-location',
            async () => {
              const res = await apiRequest('/api/v1/location', {
                method: 'PATCH',
                body: {
                  name: locationName,
                  timezone: locationTimezone,
                },
                token,
              });
              setLocation(res.location);
              setLocationName(res.location.name);
              setLocationTimezone(res.location.timezone);
            },
            'Service centre settings updated.'
          );
        }}
        className="rounded-2xl border border-[#E2DDD3] bg-white p-6 shadow-sm sm:p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[#1D1B18]">
              Service Centre Configuration
            </h2>
            <p className="mt-0.5 text-sm text-[#5E5A52]">
              Location code:{' '}
              <span className="font-mono font-semibold text-[#1D1B18]">
                {location?.code || 'MAIN'}
              </span>{' '}
              · Timezone controls daily service-day rollover.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="loc-name"
              className="block text-xs font-semibold uppercase tracking-wider text-[#5E5A52]"
            >
              Centre Name
            </label>
            <input
              id="loc-name"
              type="text"
              required
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#D8D2C6] bg-[#FAF8F4] px-3.5 py-2.5 text-sm text-[#1D1B18] focus:border-[#1F5E4B] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="loc-tz"
              className="block text-xs font-semibold uppercase tracking-wider text-[#5E5A52]"
            >
              IANA Timezone
            </label>
            <input
              id="loc-tz"
              type="text"
              required
              value={locationTimezone}
              onChange={(e) => setLocationTimezone(e.target.value)}
              placeholder="UTC or Asia/Kolkata"
              className="mt-1.5 w-full rounded-xl border border-[#D8D2C6] bg-[#FAF8F4] px-3.5 py-2.5 font-mono text-sm text-[#1D1B18] focus:border-[#1F5E4B] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={isBusy || loading}
            className="rounded-xl bg-[#1F5E4B] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#184B3C] disabled:opacity-60"
          >
            {busyKey === 'save-location' ? 'Saving...' : 'Save location'}
          </button>
        </div>
      </form>

      {/* Account Governance */}
      <div className="space-y-5 rounded-2xl border border-[#E2DDD3] bg-white p-6 shadow-sm sm:p-8">
        <div>
          <h2 className="text-lg font-bold text-[#1D1B18]">
            Admin & Staff Governance
          </h2>
          <p className="mt-1 text-sm text-[#5E5A52]">
            Create accounts and assign Super Admin, Admin, or Staff authority.
          </p>
        </div>

        <ul className="divide-y divide-[#EFECE4] rounded-xl border border-[#E2DDD3]">
          {accounts.map((account) => {
            const isSelf = account._id === user._id;
            return (
              <li
                key={account._id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#1D1B18]">
                      {account.name}
                    </span>
                    {isSelf && (
                      <span className="rounded bg-[#EDE8DD] px-1.5 py-0.5 text-[11px] font-semibold text-[#5E5A52]">
                        You
                      </span>
                    )}
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        account.role === 'super_admin'
                          ? 'border-[#D5C3E8] bg-[#F5F0FA] text-[#5B2E8A]'
                          : account.role === 'admin'
                            ? 'border-[#EBD2AE] bg-[#FDF4E7] text-[#8C4F07]'
                            : 'border-[#C4DDD2] bg-[#EAF3EF] text-[#195240]'
                      }`}
                    >
                      {roleLabel(account.role)}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
                        account.isActive
                          ? 'border-[#E2DDD3] bg-white text-[#1D1B18]'
                          : 'border-[#E8C2B9] bg-[#FCEEEA] text-[#8B2D20]'
                      }`}
                    >
                      {account.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#5E5A52]">
                    {account.email}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Authority for ${account.name}`}
                    value={account.role}
                    disabled={isBusy || isSelf}
                    onChange={(e) =>
                      runAction(
                        `role-${account._id}`,
                        () =>
                          apiRequest(`/api/v1/users/${account._id}`, {
                            method: 'PATCH',
                            body: { role: e.target.value },
                            token,
                          }),
                        `Updated ${account.name} to ${roleLabel(e.target.value)}.`
                      )
                    }
                    className="rounded-lg border border-[#D8D2C6] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1D1B18] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="operator">Staff</option>
                    <option value="admin">Admin</option>
                    <option value="super_admin">Super Admin</option>
                  </select>

                  <button
                    type="button"
                    disabled={isBusy || isSelf}
                    onClick={() =>
                      runAction(
                        `active-${account._id}`,
                        () =>
                          apiRequest(`/api/v1/users/${account._id}`, {
                            method: 'PATCH',
                            body: { isActive: !account.isActive },
                            token,
                          }),
                        `${account.name} ${account.isActive ? 'deactivated' : 'activated'}.`
                      )
                    }
                    className="rounded-lg border border-[#D8D2C6] bg-white px-3 py-1.5 text-xs font-semibold text-[#1D1B18] transition hover:bg-[#F6F3EC] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {account.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAction(
              'create-gov-user',
              async () => {
                await apiRequest('/api/v1/users', {
                  method: 'POST',
                  body: {
                    name: newName,
                    email: newEmail,
                    password: newPassword,
                    role: newRole,
                  },
                  token,
                });
                setNewName('');
                setNewEmail('');
                setNewPassword('');
                setNewRole('admin');
              },
              'Account created.'
            );
          }}
          className="rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-5"
        >
          <h3 className="text-sm font-bold text-[#1D1B18]">
            Create Admin or Staff Account
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Full name"
              required
              className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 text-sm text-[#1D1B18] placeholder-[#948E82] focus:border-[#1F5E4B] focus:outline-none"
            />
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Email address"
              required
              className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 text-sm text-[#1D1B18] placeholder-[#948E82] focus:border-[#1F5E4B] focus:outline-none"
            />
            <input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Password (min 8 chars)"
              required
              className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 text-sm text-[#1D1B18] placeholder-[#948E82] focus:border-[#1F5E4B] focus:outline-none"
            />
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 text-sm text-[#1D1B18] focus:border-[#1F5E4B] focus:outline-none"
            >
              <option value="operator">Staff</option>
              <option value="admin">Admin</option>
              <option value="super_admin">Super Admin</option>
            </select>
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={isBusy}
              className="rounded-xl bg-[#1F5E4B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#184B3C] disabled:opacity-60"
            >
              {busyKey === 'create-gov-user' ? 'Creating...' : 'Create account'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}

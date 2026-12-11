import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DisconnectedBanner,
  LiveStatusBadge,
} from '../components/LiveStatus.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocketSync } from '../hooks/useSocketSync.js';
import { apiRequest } from '../lib/api.js';

export default function AdminPage({ onNavigate }) {
  const { user, token } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [dayInfo, setDayInfo] = useState(null);
  const [services, setServices] = useState([]);
  const [counters, setCounters] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [staffUsers, setStaffUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inFlightRef = useRef(false);

  // Create Service form
  const [serviceName, setServiceName] = useState('');
  const [servicePrefix, setServicePrefix] = useState('');
  const [serviceDuration, setServiceDuration] = useState('10');

  // Create Counter form
  const [counterName, setCounterName] = useState('');
  const [counterCode, setCounterCode] = useState('');
  const [counterServiceIds, setCounterServiceIds] = useState([]);
  const [counterOperatorId, setCounterOperatorId] = useState('');

  // Create Staff Account form
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState('operator');

  const loadAdminData = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const [dayRes, servicesRes, countersRes, ticketsRes, usersRes] =
          await Promise.all([
            apiRequest('/api/v1/service-days/current', { token }),
            apiRequest('/api/v1/services', { token }),
            apiRequest('/api/v1/counters', { token }),
            apiRequest('/api/v1/tickets', { token }),
            apiRequest('/api/v1/users', { token }),
          ]);
        setDayInfo(dayRes);
        setServices(servicesRes.services || []);
        setCounters(countersRes.counters || []);
        setTickets(ticketsRes.tickets || []);
        setStaffUsers(usersRes.users || []);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to load admin console'
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const liveStatus = useSocketSync({
    mode: 'staff',
    token,
    events: [
      'ticket:updated',
      'counter:updated',
      'service:updated',
      'serviceDay:updated',
      'staff:updated',
    ],
    onSync: () => loadAdminData({ silent: true }),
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
      await loadAdminData({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed');
    } finally {
      inFlightRef.current = false;
      setBusyKey('');
    }
  }

  async function handleToggleServiceDay() {
    if (!dayInfo || inFlightRef.current) return;
    const isCurrentlyOpen = Boolean(dayInfo.isOpen);
    const endpoint = isCurrentlyOpen
      ? '/api/v1/service-days/close'
      : '/api/v1/service-days/open';

    inFlightRef.current = true;
    setBusyKey('service-day');
    setError('');
    setNotice('');
    try {
      const updated = await apiRequest(endpoint, {
        method: 'POST',
        token,
      });
      setDayInfo(updated);
      setNotice(
        updated.isOpen
          ? `Service day ${updated.localDate} is now open.`
          : `Service day ${updated.localDate} is now closed.`
      );
      await loadAdminData({ silent: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update service day'
      );
    } finally {
      inFlightRef.current = false;
      setBusyKey('');
    }
  }

  const isBusy = Boolean(busyKey);
  const counts = {
    waiting: tickets.filter((t) => t.status === 'waiting').length,
    called: tickets.filter((t) => t.status === 'called').length,
    serving: tickets.filter((t) => t.status === 'serving').length,
    completed: tickets.filter((t) => t.status === 'completed').length,
    cancelled: tickets.filter((t) => t.status === 'cancelled').length,
  };

  const tabClass = (tab) =>
    `rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
      activeTab === tab
        ? 'bg-[#1F5E4B] text-white'
        : 'text-[#5E5A52] hover:bg-[#EDE8DD] hover:text-[#1D1B18]'
    }`;

  return (
    <section className="mx-auto w-full max-w-6xl space-y-6">
      {/* Header & Service-Day Control */}
      <div className="rounded-2xl border border-[#E2DDD3] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#1F5E4B]">
              Administrator Console
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1D1B18] sm:text-3xl">
              {dayInfo?.location?.name || 'Service Centre Operations'}
            </h1>
            {dayInfo && (
              <p className="mt-1 text-sm text-[#5E5A52]">
                Code{' '}
                <span className="font-mono text-xs font-semibold text-[#1D1B18]">
                  {dayInfo.location.code}
                </span>{' '}
                · Timezone {dayInfo.location.timezone} · Local Date{' '}
                <span className="font-mono font-semibold text-[#1D1B18]">
                  {dayInfo.localDate}
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <LiveStatusBadge status={liveStatus} />
            <button
              type="button"
              disabled={loading || isBusy}
              onClick={() => loadAdminData()}
              className="rounded-xl border border-[#D8D2C6] bg-white px-3.5 py-2 text-xs font-semibold text-[#1D1B18] transition hover:bg-[#F6F3EC] disabled:opacity-60"
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Two-way Service-Day Control Bar */}
        {dayInfo && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] px-5 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-medium text-[#5E5A52]">
                Current service day:
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wide ${
                  dayInfo.isOpen
                    ? 'border-[#C4DDD2] bg-[#EAF3EF] text-[#195240]'
                    : 'border-[#E8C2B9] bg-[#FCEEEA] text-[#8B2D20]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    dayInfo.isOpen ? 'bg-[#1F5E4B]' : 'bg-[#A63A2B]'
                  }`}
                />
                {dayInfo.isOpen ? 'Open' : 'Closed'}
              </span>
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={handleToggleServiceDay}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                dayInfo.isOpen
                  ? 'border border-[#E8C2B9] bg-[#FCEEEA] text-[#8B2D20] hover:bg-[#F7DFD9]'
                  : 'bg-[#1F5E4B] text-white hover:bg-[#184B3C]'
              }`}
            >
              {busyKey === 'service-day'
                ? dayInfo.isOpen
                  ? 'Closing day...'
                  : 'Opening day...'
                : dayInfo.isOpen
                  ? 'Close day'
                  : 'Open day'}
            </button>
          </div>
        )}

        <div className="mt-5">
          <DisconnectedBanner
            status={liveStatus}
            onRetry={() => loadAdminData()}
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

        {/* Navigation Tabs */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-[#EFECE4] pt-5">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={tabClass('overview')}
          >
            Operations & Counters
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('services')}
            className={tabClass('services')}
          >
            Services ({services.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('accounts')}
            className={tabClass('accounts')}
          >
            Staff Accounts ({staffUsers.length})
          </button>
        </div>
      </div>

      {loading && !dayInfo ? (
        <div className="rounded-2xl border border-[#E2DDD3] bg-white p-10 text-center text-sm text-[#5E5A52]">
          Loading administration data...
        </div>
      ) : activeTab === 'overview' ? (
        <div className="space-y-6">
          {/* Queue Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: 'Waiting', value: counts.waiting, tone: 'text-[#1D1B18]' },
              { label: 'Called', value: counts.called, tone: 'text-[#8C4F07]' },
              { label: 'Serving', value: counts.serving, tone: 'text-[#195240]' },
              { label: 'Completed', value: counts.completed, tone: 'text-[#5E5A52]' },
              { label: 'Cancelled', value: counts.cancelled, tone: 'text-[#8B2D20]' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-[#E2DDD3] bg-white p-4 shadow-sm"
              >
                <p className="text-xs font-medium text-[#5E5A52]">
                  {item.label}
                </p>
                <p className={`mt-1 font-mono text-2xl font-bold ${item.tone}`}>
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          {/* Counter Cards */}
          <div className="rounded-2xl border border-[#E2DDD3] bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#1D1B18]">
                Service Counters ({counters.length})
              </h2>
              <span className="text-xs text-[#5E5A52]">
                Workload estimated from waiting, called, and serving tickets
              </span>
            </div>

            {counters.length === 0 ? (
              <p className="mt-4 text-sm text-[#5E5A52]">
                No counters configured yet.
              </p>
            ) : (
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {counters.map((counter) => {
                  const nextStatus =
                    counter.status === 'open' ? 'closed' : 'open';
                  return (
                    <div
                      key={counter._id}
                      className="flex flex-col justify-between rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-[#EDE8DD] px-2 py-0.5 font-mono text-xs font-bold text-[#1D1B18]">
                              {counter.code}
                            </span>
                            <span className="font-semibold text-[#1D1B18]">
                              {counter.name}
                            </span>
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${
                              counter.status === 'open'
                                ? 'border-[#C4DDD2] bg-[#EAF3EF] text-[#195240]'
                                : 'border-[#D8D2C6] bg-[#EDE8DD] text-[#5E5A52]'
                            }`}
                          >
                            {counter.status}
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                          <div className="rounded-lg border border-[#E2DDD3] bg-white px-3 py-2">
                            <span className="text-[#5E5A52]">Est. workload</span>
                            <p className="mt-0.5 font-mono text-sm font-bold text-[#1D1B18]">
                              {counter.workloadMinutes ?? 0} min
                            </p>
                          </div>
                          <div className="rounded-lg border border-[#E2DDD3] bg-white px-3 py-2">
                            <span className="text-[#5E5A52]">Waiting</span>
                            <p className="mt-0.5 font-mono text-sm font-bold text-[#1D1B18]">
                              {counter.waitingCount ?? 0}
                            </p>
                          </div>
                        </div>

                        <p className="mt-3 text-xs text-[#5E5A52]">
                          Current:{' '}
                          <span className="font-semibold text-[#1D1B18]">
                            {counter.currentTicket
                              ? `${counter.currentTicket.ticketCode} (${counter.currentTicket.status})`
                              : 'Idle'}
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-[#5E5A52]">
                          Services:{' '}
                          {counter.supportedServiceIds?.length
                            ? counter.supportedServiceIds
                                .map((s) => s.prefix)
                                .join(', ')
                            : 'None'}
                          {counter.assignedOperatorId
                            ? ` · ${counter.assignedOperatorId.name}`
                            : ''}
                        </p>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            runAction(
                              `toggle-${counter._id}`,
                              () =>
                                apiRequest(
                                  `/api/v1/counters/${counter._id}/availability`,
                                  {
                                    method: 'PATCH',
                                    body: { status: nextStatus },
                                    token,
                                  }
                                ),
                              `${counter.name} is now ${nextStatus}.`
                            )
                          }
                          className="rounded-lg border border-[#D8D2C6] bg-white px-3 py-1.5 text-xs font-semibold text-[#1D1B18] transition hover:bg-[#EDE8DD] disabled:opacity-50"
                        >
                          {busyKey === `toggle-${counter._id}`
                            ? 'Saving...'
                            : counter.status === 'open'
                              ? 'Close'
                              : 'Open'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate(
                              `/workspace?counter=${encodeURIComponent(counter._id)}`
                            )
                          }
                          className="rounded-lg bg-[#EAF3EF] px-3 py-1.5 text-xs font-semibold text-[#195240] transition hover:bg-[#DAEBE3]"
                        >
                          Open desk
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            runAction(
                              `del-ctr-${counter._id}`,
                              () =>
                                apiRequest(`/api/v1/counters/${counter._id}`, {
                                  method: 'DELETE',
                                  token,
                                }),
                              `${counter.name} updated.`
                            )
                          }
                          className="rounded-lg border border-[#E8C2B9] bg-[#FCEEEA] px-3 py-1.5 text-xs font-semibold text-[#8B2D20] transition hover:bg-[#F7DFD9] disabled:opacity-50"
                        >
                          {busyKey === `del-ctr-${counter._id}`
                            ? 'Working...'
                            : 'Remove'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add Counter Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  'create-counter',
                  async () => {
                    await apiRequest('/api/v1/counters', {
                      method: 'POST',
                      body: {
                        name: counterName,
                        code: counterCode,
                        status: 'closed',
                        supportedServiceIds: counterServiceIds,
                        assignedOperatorId: counterOperatorId || null,
                      },
                      token,
                    });
                    setCounterName('');
                    setCounterCode('');
                    setCounterServiceIds([]);
                    setCounterOperatorId('');
                  },
                  'Counter created.'
                );
              }}
              className="mt-6 rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-5"
            >
              <h3 className="text-sm font-bold text-[#1D1B18]">
                Add Counter
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  value={counterName}
                  onChange={(e) => setCounterName(e.target.value)}
                  placeholder="Counter name (e.g. Counter 4)"
                  required
                  className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 text-sm text-[#1D1B18] placeholder-[#948E82] focus:border-[#1F5E4B] focus:outline-none"
                />
                <input
                  type="text"
                  value={counterCode}
                  onChange={(e) => setCounterCode(e.target.value)}
                  placeholder="Code (e.g. C4)"
                  required
                  className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 font-mono text-sm uppercase text-[#1D1B18] placeholder-[#948E82] focus:border-[#1F5E4B] focus:outline-none"
                />
                <select
                  value={counterOperatorId}
                  onChange={(e) => setCounterOperatorId(e.target.value)}
                  className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 text-sm text-[#1D1B18] focus:border-[#1F5E4B] focus:outline-none"
                >
                  <option value="">Unassigned operator</option>
                  {staffUsers
                    .filter((u) => u.isActive)
                    .map((u) => (
                      <option key={u._id} value={u._id}>
                        {u.name} (
                        {u.role === 'super_admin'
                          ? 'Super Admin'
                          : u.role === 'admin'
                            ? 'Admin'
                            : 'Staff'}
                        )
                      </option>
                    ))}
                </select>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#5E5A52]">
                  <span className="font-semibold text-[#1D1B18]">
                    Supported services:
                  </span>
                  {services
                    .filter((s) => s.isActive)
                    .map((s) => (
                      <label
                        key={s._id}
                        className="inline-flex cursor-pointer items-center gap-1.5"
                      >
                        <input
                          type="checkbox"
                          checked={counterServiceIds.includes(s._id)}
                          onChange={(e) =>
                            setCounterServiceIds((prev) =>
                              e.target.checked
                                ? [...prev, s._id]
                                : prev.filter((id) => id !== s._id)
                            )
                          }
                          className="accent-[#1F5E4B]"
                        />
                        <span>
                          {s.prefix} · {s.name}
                        </span>
                      </label>
                    ))}
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="rounded-xl bg-[#1F5E4B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#184B3C] disabled:opacity-60"
                >
                  {busyKey === 'create-counter' ? 'Adding...' : 'Add counter'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : activeTab === 'services' ? (
        <div className="rounded-2xl border border-[#E2DDD3] bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-lg font-bold text-[#1D1B18]">
            Configured Services
          </h2>

          {services.length === 0 ? (
            <p className="mt-4 text-sm text-[#5E5A52]">
              No services configured yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[#EFECE4] rounded-xl border border-[#E2DDD3]">
              {services.map((service) => (
                <li
                  key={service._id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="rounded-md bg-[#EDE8DD] px-2.5 py-0.5 font-mono text-xs font-bold text-[#1D1B18]">
                      {service.prefix}
                    </span>
                    <div>
                      <p className="font-semibold text-[#1D1B18]">
                        {service.name}
                      </p>
                      <p className="text-xs text-[#5E5A52]">
                        {service.averageDurationMinutes} min average duration
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        service.isActive
                          ? 'border-[#C4DDD2] bg-[#EAF3EF] text-[#195240]'
                          : 'border-[#D8D2C6] bg-[#EDE8DD] text-[#5E5A52]'
                      }`}
                    >
                      {service.isActive ? 'Active' : 'Disabled'}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        runAction(
                          `svc-${service._id}`,
                          () =>
                            apiRequest(`/api/v1/services/${service._id}`, {
                              method: 'PATCH',
                              body: { isActive: !service.isActive },
                              token,
                            }),
                          `${service.name} ${service.isActive ? 'disabled' : 'enabled'}.`
                        )
                      }
                      className="rounded-lg border border-[#D8D2C6] bg-white px-3 py-1.5 text-xs font-semibold text-[#1D1B18] transition hover:bg-[#F6F3EC] disabled:opacity-50"
                    >
                      {service.isActive ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(
                'create-service',
                async () => {
                  await apiRequest('/api/v1/services', {
                    method: 'POST',
                    body: {
                      name: serviceName,
                      prefix: servicePrefix,
                      averageDurationMinutes: Number(serviceDuration),
                    },
                    token,
                  });
                  setServiceName('');
                  setServicePrefix('');
                  setServiceDuration('10');
                },
                'Service added.'
              );
            }}
            className="mt-6 rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-5"
          >
            <h3 className="text-sm font-bold text-[#1D1B18]">Add Service</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <input
                type="text"
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                placeholder="Service name"
                required
                className="sm:col-span-2 rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 text-sm text-[#1D1B18] placeholder-[#948E82] focus:border-[#1F5E4B] focus:outline-none"
              />
              <input
                type="text"
                maxLength={4}
                value={servicePrefix}
                onChange={(e) => setServicePrefix(e.target.value)}
                placeholder="Prefix (e.g. B)"
                required
                className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 font-mono text-sm uppercase text-[#1D1B18] placeholder-[#948E82] focus:border-[#1F5E4B] focus:outline-none"
              />
              <input
                type="number"
                min={1}
                value={serviceDuration}
                onChange={(e) => setServiceDuration(e.target.value)}
                placeholder="Avg min"
                required
                className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 text-sm text-[#1D1B18] focus:border-[#1F5E4B] focus:outline-none"
              />
            </div>
            <div className="mt-3 flex justify-end">
              <button
                type="submit"
                disabled={isBusy}
                className="rounded-xl bg-[#1F5E4B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#184B3C] disabled:opacity-60"
              >
                {busyKey === 'create-service' ? 'Adding...' : 'Add service'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="space-y-6 rounded-2xl border border-[#E2DDD3] bg-white p-6 shadow-sm sm:p-8">
          <div>
            <h2 className="text-lg font-bold text-[#1D1B18]">
              Staff Accounts & Permissions
            </h2>
            <p className="mt-1 text-sm text-[#5E5A52]">
              {user.role === 'super_admin'
                ? 'Manage Admin and counter Staff accounts.'
                : 'Create and manage counter Staff accounts. Admin roles are managed by Super Admin.'}
            </p>
          </div>

          {staffUsers.length === 0 ? (
            <p className="text-sm text-[#5E5A52]">No staff accounts found.</p>
          ) : (
            <ul className="divide-y divide-[#EFECE4] rounded-xl border border-[#E2DDD3]">
              {staffUsers.map((account) => {
                const isSelf = account._id === user._id;
                const isAdminRole = account.role === 'admin';
                const canManageAccount =
                  !isSelf &&
                  (user.role === 'super_admin' || account.role === 'operator');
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
                            isAdminRole
                              ? 'border-[#EBD2AE] bg-[#FDF4E7] text-[#8C4F07]'
                              : 'border-[#C4DDD2] bg-[#EAF3EF] text-[#195240]'
                          }`}
                        >
                          {isAdminRole ? 'Admin' : 'Staff'}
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
                      {user.role === 'super_admin' && (
                        <select
                          aria-label={`Role for ${account.name}`}
                          value={account.role}
                          disabled={isBusy || !canManageAccount}
                          onChange={(e) =>
                            runAction(
                              `role-${account._id}`,
                              () =>
                                apiRequest(`/api/v1/users/${account._id}`, {
                                  method: 'PATCH',
                                  body: { role: e.target.value },
                                  token,
                                }),
                              `Updated ${account.name} to ${e.target.value === 'admin' ? 'Admin' : 'Staff'}.`
                            )
                          }
                          className="rounded-lg border border-[#D8D2C6] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1D1B18] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <option value="operator">Staff</option>
                          <option value="admin">Admin</option>
                        </select>
                      )}

                      <button
                        type="button"
                        disabled={isBusy || !canManageAccount}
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
          )}

          {/* Create Staff Account Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(
                'create-user',
                async () => {
                  await apiRequest('/api/v1/users', {
                    method: 'POST',
                    body: {
                      name: staffName,
                      email: staffEmail,
                      password: staffPassword,
                      role: user.role === 'super_admin' ? staffRole : 'operator',
                    },
                    token,
                  });
                  setStaffName('');
                  setStaffEmail('');
                  setStaffPassword('');
                  setStaffRole('operator');
                },
                'Staff account created.'
              );
            }}
            className="rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-5"
          >
            <h3 className="text-sm font-bold text-[#1D1B18]">
              Create Staff Account
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <input
                type="text"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Full name"
                required
                className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 text-sm text-[#1D1B18] placeholder-[#948E82] focus:border-[#1F5E4B] focus:outline-none"
              />
              <input
                type="email"
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="Email address"
                required
                className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 text-sm text-[#1D1B18] placeholder-[#948E82] focus:border-[#1F5E4B] focus:outline-none"
              />
              <input
                type="password"
                minLength={8}
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                placeholder="Password (min 8 chars)"
                required
                className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 text-sm text-[#1D1B18] placeholder-[#948E82] focus:border-[#1F5E4B] focus:outline-none"
              />
              <select
                value={user.role === 'super_admin' ? staffRole : 'operator'}
                disabled={user.role !== 'super_admin'}
                onChange={(e) => setStaffRole(e.target.value)}
                className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-2 text-sm text-[#1D1B18] focus:border-[#1F5E4B] focus:outline-none disabled:opacity-75"
              >
                <option value="operator">Staff (Counter Desk)</option>
                {user.role === 'super_admin' && (
                  <option value="admin">Admin (Operations)</option>
                )}
              </select>
            </div>
            <div className="mt-3 flex justify-end">
              <button
                type="submit"
                disabled={isBusy}
                className="rounded-xl bg-[#1F5E4B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#184B3C] disabled:opacity-60"
              >
                {busyKey === 'create-user' ? 'Creating...' : 'Create account'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

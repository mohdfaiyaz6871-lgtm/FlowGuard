import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DisconnectedBanner,
  LiveStatusBadge,
} from '../components/LiveStatus.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocketSync } from '../hooks/useSocketSync.js';
import { apiRequest } from '../lib/api.js';

function sortWaitingQueue(tickets) {
  return [...tickets].sort((a, b) => {
    const aSkipped = a.skippedAt ? 1 : 0;
    const bSkipped = b.skippedAt ? 1 : 0;
    if (aSkipped !== bSkipped) return aSkipped - bSkipped;
    return a.sequenceNumber - b.sequenceNumber;
  });
}

function getCounterQueryParam() {
  const params = new URLSearchParams(window.location.search);
  return params.get('counter') || '';
}

export default function CounterWorkspacePage() {
  const { user, token } = useAuth();
  const [counters, setCounters] = useState([]);
  const [selectedCounterId, setSelectedCounterId] = useState(() =>
    getCounterQueryParam()
  );
  const [dayInfo, setDayInfo] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [confirmCancelId, setConfirmCancelId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inFlightRef = useRef(false);

  const loadWorkspace = useCallback(
    async (counterIdOverride, { silent = false } = {}) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const [countersRes, dayRes] = await Promise.all([
          apiRequest('/api/v1/counters', { token }),
          apiRequest('/api/v1/service-days/current', { token }),
        ]);

        const list = countersRes.counters || [];
        setCounters(list);
        setDayInfo(dayRes);

        const preferredFromUrl = getCounterQueryParam();
        const targetCounterId =
          counterIdOverride ||
          (list.some((c) => c._id === selectedCounterId)
            ? selectedCounterId
            : '') ||
          (list.some((c) => c._id === preferredFromUrl)
            ? preferredFromUrl
            : '') ||
          list.find((c) => c.assignedOperatorId?._id === user._id)?._id ||
          list.find((c) => c.status === 'open')?._id ||
          list[0]?._id ||
          '';

        if (targetCounterId && targetCounterId !== selectedCounterId) {
          setSelectedCounterId(targetCounterId);
        }

        if (targetCounterId && dayRes.serviceDay?._id) {
          const ticketsRes = await apiRequest(
            `/api/v1/tickets?counterId=${encodeURIComponent(targetCounterId)}`,
            { token }
          );
          setTickets(ticketsRes.tickets || []);
        } else {
          setTickets([]);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to load counter desk'
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [selectedCounterId, token, user._id]
  );

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const liveStatus = useSocketSync({
    mode: 'staff',
    token,
    events: ['ticket:updated', 'counter:updated', 'serviceDay:updated'],
    onSync: () => loadWorkspace(undefined, { silent: true }),
  });

  async function runAction(key, fn, successMessage) {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setBusyKey(key);
    setError('');
    setNotice('');

    try {
      await fn();
      setConfirmCancelId(null);
      if (successMessage) setNotice(successMessage);
      await loadWorkspace(selectedCounterId, { silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      inFlightRef.current = false;
      setBusyKey('');
    }
  }

  const selectedCounter = counters.find((c) => c._id === selectedCounterId);
  const canOperateCounter =
    selectedCounter &&
    (user.role === 'super_admin' ||
      user.role === 'admin' ||
      !selectedCounter.assignedOperatorId ||
      selectedCounter.assignedOperatorId._id === user._id);

  const activeTicket = tickets.find(
    (t) => t.status === 'called' || t.status === 'serving'
  );
  const waitingTickets = sortWaitingQueue(
    tickets.filter((t) => t.status === 'waiting')
  );
  const terminalTickets = tickets.filter(
    (t) =>
      t.status === 'completed' ||
      t.status === 'cancelled' ||
      t.status === 'no_show'
  );

  const isBusy = Boolean(busyKey);

  function renderCancelControl(ticket) {
    if (confirmCancelId === ticket._id) {
      return (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E8C2B9] bg-[#FCEEEA] px-3 py-1.5 text-xs">
          <span className="font-medium text-[#8B2D20]">
            Cancel {ticket.ticketCode}?
          </span>
          <button
            type="button"
            disabled={isBusy}
            onClick={() =>
              runAction(
                `cancel-${ticket._id}`,
                () =>
                  apiRequest(`/api/v1/tickets/${ticket._id}/cancel`, {
                    method: 'POST',
                    token,
                  }),
                `Ticket ${ticket.ticketCode} cancelled.`
              )
            }
            className="rounded-lg bg-[#A63A2B] px-2.5 py-1 font-semibold text-white transition hover:bg-[#8B2D20] disabled:opacity-60"
          >
            {busyKey === `cancel-${ticket._id}`
              ? 'Cancelling...'
              : 'Confirm cancel'}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setConfirmCancelId(null)}
            className="rounded-lg border border-[#D8D2C6] bg-white px-2.5 py-1 font-medium text-[#1D1B18] hover:bg-[#F6F3EC] disabled:opacity-60"
          >
            Keep
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        disabled={isBusy || !canOperateCounter}
        onClick={() => setConfirmCancelId(ticket._id)}
        className="rounded-xl border border-[#E8C2B9] bg-[#FCEEEA] px-3 py-1.5 text-xs font-semibold text-[#8B2D20] transition hover:bg-[#F7DFD9] disabled:cursor-not-allowed disabled:opacity-50"
      >
        Cancel
      </button>
    );
  }

  return (
    <section className="mx-auto w-full max-w-5xl space-y-6 rounded-2xl border border-[#E2DDD3] bg-white p-6 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFECE4] pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#1F5E4B]">
            Counter Desk
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1D1B18] sm:text-3xl">
            Serve Next Visitor
          </h1>
          {dayInfo && (
            <p className="mt-1 text-sm text-[#5E5A52]">
              {dayInfo.location.name} · Date{' '}
              <span className="font-mono font-semibold text-[#1D1B18]">
                {dayInfo.localDate}
              </span>{' '}
              · Service day:{' '}
              <span
                className={`font-semibold ${
                  dayInfo.isOpen ? 'text-[#195240]' : 'text-[#8B2D20]'
                }`}
              >
                {dayInfo.isOpen ? 'Open' : 'Closed'}
              </span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <LiveStatusBadge status={liveStatus} />
          <button
            type="button"
            disabled={loading || isBusy}
            onClick={() => loadWorkspace(selectedCounterId)}
            className="rounded-xl border border-[#D8D2C6] bg-white px-3.5 py-2 text-xs font-semibold text-[#1D1B18] transition hover:bg-[#F6F3EC] disabled:opacity-60"
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      <DisconnectedBanner
        status={liveStatus}
        onRetry={() => loadWorkspace(selectedCounterId)}
      />

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#E8C2B9] bg-[#FCEEEA] px-4 py-3 text-sm text-[#8B2D20]"
        >
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#C4DDD2] bg-[#EAF3EF] px-4 py-3 text-sm text-[#195240]">
          {notice}
        </div>
      )}

      {loading && counters.length === 0 ? (
        <div className="rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-8 text-center text-sm text-[#5E5A52]">
          Loading counter desk...
        </div>
      ) : counters.length === 0 ? (
        <div className="rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-8 text-center text-sm text-[#5E5A52]">
          No counters are configured yet. Ask an administrator to add a counter.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-4">
            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="workspace-counter"
                className="text-xs font-semibold uppercase tracking-wider text-[#5E5A52]"
              >
                Active counter
              </label>
              <select
                id="workspace-counter"
                value={selectedCounterId}
                disabled={isBusy}
                onChange={(e) => {
                  setConfirmCancelId(null);
                  setSelectedCounterId(e.target.value);
                }}
                className="rounded-xl border border-[#D8D2C6] bg-white px-3.5 py-2 text-sm font-medium text-[#1D1B18] focus:border-[#1F5E4B] focus:outline-none"
              >
                {counters.map((counter) => (
                  <option key={counter._id} value={counter._id}>
                    {counter.code} — {counter.name} ({counter.status})
                  </option>
                ))}
              </select>
            </div>

            {selectedCounter && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-[#5E5A52]">
                  Est. workload:{' '}
                  <span className="font-mono font-bold text-[#1D1B18]">
                    {selectedCounter.workloadMinutes ?? 0} min
                  </span>
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${
                    selectedCounter.status === 'open'
                      ? 'border-[#C4DDD2] bg-[#EAF3EF] text-[#195240]'
                      : 'border-[#D8D2C6] bg-[#EDE8DD] text-[#5E5A52]'
                  }`}
                >
                  {selectedCounter.status}
                </span>
                {canOperateCounter && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const nextStatus =
                        selectedCounter.status === 'open' ? 'closed' : 'open';
                      runAction(
                        'toggle-counter',
                        () =>
                          apiRequest(
                            `/api/v1/counters/${selectedCounter._id}/availability`,
                            {
                              method: 'PATCH',
                              body: { status: nextStatus },
                              token,
                            }
                          ),
                        `${selectedCounter.name} is now ${nextStatus}.`
                      );
                    }}
                    className="rounded-xl border border-[#D8D2C6] bg-white px-3 py-1.5 text-xs font-semibold text-[#1D1B18] transition hover:bg-[#EDE8DD] disabled:opacity-60"
                  >
                    {busyKey === 'toggle-counter'
                      ? 'Updating...'
                      : selectedCounter.status === 'open'
                        ? 'Close counter'
                        : 'Open counter'}
                  </button>
                )}
              </div>
            )}
          </div>

          {dayInfo && !dayInfo.isOpen && (
            <div className="rounded-xl border border-[#EBD2AE] bg-[#FDF4E7] px-4 py-3 text-sm text-[#7A4406]">
              Today&apos;s service day is closed. An administrator must open the
              service day before new tickets can be called.
            </div>
          )}

          {!canOperateCounter && selectedCounter && (
            <p className="text-xs font-medium text-[#8C4F07]">
              Read-only view: this counter is assigned to{' '}
              {selectedCounter.assignedOperatorId?.name || 'another staff member'}.
            </p>
          )}

          {/* Active Ticket Panel */}
          <div className="rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5E5A52]">
                Current Ticket
              </h2>
              {!activeTicket && selectedCounter && (
                <button
                  type="button"
                  disabled={
                    isBusy ||
                    !canOperateCounter ||
                    !dayInfo?.isOpen ||
                    selectedCounter.status !== 'open' ||
                    waitingTickets.length === 0
                  }
                  onClick={() =>
                    runAction(
                      'call-next',
                      () =>
                        apiRequest(
                          `/api/v1/counters/${selectedCounter._id}/call-next`,
                          {
                            method: 'POST',
                            token,
                          }
                        ),
                      'Called next waiting ticket.'
                    )
                  }
                  className="rounded-xl bg-[#1F5E4B] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#184B3C] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busyKey === 'call-next' ? 'Calling...' : 'Call next ticket'}
                </button>
              )}
            </div>

            {activeTicket ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2DDD3] bg-white p-5">
                <div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-3xl font-bold text-[#1D1B18] sm:text-4xl">
                      {activeTicket.ticketCode}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${
                        activeTicket.status === 'serving'
                          ? 'border-[#C4DDD2] bg-[#EAF3EF] text-[#195240]'
                          : 'border-[#EBD2AE] bg-[#FDF4E7] text-[#8C4F07]'
                      }`}
                    >
                      {activeTicket.status}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-[#5E5A52]">
                    {activeTicket.serviceId?.name} · Sequence #
                    {activeTicket.sequenceNumber}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeTicket.status === 'called' && (
                    <>
                      <button
                        type="button"
                        disabled={isBusy || !canOperateCounter}
                        onClick={() =>
                          runAction(
                            `start-${activeTicket._id}`,
                            () =>
                              apiRequest(
                                `/api/v1/tickets/${activeTicket._id}/start-serving`,
                                { method: 'POST', token }
                              ),
                            `Started serving ${activeTicket.ticketCode}.`
                          )
                        }
                        className="rounded-xl bg-[#1F5E4B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#184B3C] disabled:opacity-50"
                      >
                        {busyKey === `start-${activeTicket._id}`
                          ? 'Starting...'
                          : 'Start serving'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || !canOperateCounter}
                        onClick={() =>
                          runAction(
                            `skip-${activeTicket._id}`,
                            () =>
                              apiRequest(
                                `/api/v1/tickets/${activeTicket._id}/skip`,
                                { method: 'POST', token }
                              ),
                            `Skipped ${activeTicket.ticketCode} back to waiting queue.`
                          )
                        }
                        className="rounded-xl border border-[#EBD2AE] bg-[#FDF4E7] px-3.5 py-2 text-xs font-semibold text-[#8C4F07] transition hover:bg-[#F9E7CE] disabled:opacity-50"
                      >
                        {busyKey === `skip-${activeTicket._id}`
                          ? 'Skipping...'
                          : 'Skip'}
                      </button>
                    </>
                  )}

                  {activeTicket.status === 'serving' && (
                    <button
                      type="button"
                      disabled={isBusy || !canOperateCounter}
                      onClick={() =>
                        runAction(
                          `complete-${activeTicket._id}`,
                          () =>
                            apiRequest(
                              `/api/v1/tickets/${activeTicket._id}/complete`,
                              { method: 'POST', token }
                            ),
                          `Completed ${activeTicket.ticketCode}.`
                        )
                      }
                      className="rounded-xl bg-[#1F5E4B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#184B3C] disabled:opacity-50"
                    >
                      {busyKey === `complete-${activeTicket._id}`
                        ? 'Completing...'
                        : 'Complete'}
                    </button>
                  )}

                  {renderCancelControl(activeTicket)}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-[#5E5A52]">
                No ticket is currently called or serving at this counter.
              </p>
            )}
          </div>

          {/* Waiting Queue */}
          <div>
            <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#5E5A52]">
              Waiting Queue ({waitingTickets.length})
            </h2>
            <div className="overflow-hidden rounded-xl border border-[#E2DDD3] bg-[#FAF8F4]">
              {waitingTickets.length === 0 ? (
                <p className="p-4 text-sm text-[#5E5A52]">
                  No waiting tickets at this counter.
                </p>
              ) : (
                <ul className="divide-y divide-[#E2DDD3] bg-white text-sm">
                  {waitingTickets.map((ticket) => (
                    <li
                      key={ticket._id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                    >
                      <div>
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono font-bold text-[#1D1B18]">
                            {ticket.ticketCode}
                          </span>
                          <span className="font-medium text-[#1D1B18]">
                            {ticket.serviceId?.name}
                          </span>
                          {ticket.skippedAt && (
                            <span className="rounded-full border border-[#EBD2AE] bg-[#FDF4E7] px-2 py-0.5 text-[11px] font-semibold text-[#8C4F07]">
                              Skipped
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#5E5A52]">
                          Sequence #{ticket.sequenceNumber} · Approx wait{' '}
                          {ticket.estimatedWaitMinutes} min
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!activeTicket &&
                          selectedCounter?.status === 'open' &&
                          dayInfo?.isOpen && (
                            <button
                              type="button"
                              disabled={isBusy || !canOperateCounter}
                              onClick={() =>
                                runAction(
                                  `call-${ticket._id}`,
                                  () =>
                                    apiRequest(
                                      `/api/v1/tickets/${ticket._id}/call`,
                                      {
                                        method: 'POST',
                                        token,
                                      }
                                    ),
                                  `Called ${ticket.ticketCode}.`
                                )
                              }
                              className="rounded-xl border border-[#C4DDD2] bg-[#EAF3EF] px-3 py-1.5 text-xs font-semibold text-[#195240] transition hover:bg-[#DAEBE3] disabled:opacity-50"
                            >
                              {busyKey === `call-${ticket._id}`
                                ? 'Calling...'
                                : 'Call'}
                            </button>
                          )}
                        {renderCancelControl(ticket)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Terminal Tickets (Read-only) */}
          <div>
            <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#5E5A52]">
              Completed & Cancelled Today ({terminalTickets.length})
            </h2>
            <div className="overflow-hidden rounded-xl border border-[#E2DDD3] bg-[#FAF8F4]">
              {terminalTickets.length === 0 ? (
                <p className="p-4 text-sm text-[#5E5A52]">
                  No completed or cancelled tickets today.
                </p>
              ) : (
                <ul className="divide-y divide-[#EFECE4] bg-white text-sm">
                  {terminalTickets.map((ticket) => (
                    <li
                      key={ticket._id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5"
                    >
                      <div>
                        <span className="font-mono font-semibold text-[#1D1B18]">
                          {ticket.ticketCode}
                        </span>{' '}
                        <span className="text-[#5E5A52]">
                          · {ticket.serviceId?.name}
                        </span>
                      </div>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${
                          ticket.status === 'completed'
                            ? 'border-[#C4DDD2] bg-[#EAF3EF] text-[#195240]'
                            : 'border-[#D8D2C6] bg-[#EDE8DD] text-[#5E5A52]'
                        }`}
                      >
                        {ticket.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

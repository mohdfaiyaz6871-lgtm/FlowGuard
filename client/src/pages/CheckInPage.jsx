import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DisconnectedBanner,
  LiveStatusBadge,
} from '../components/LiveStatus.jsx';
import { useSocketSync } from '../hooks/useSocketSync.js';
import { apiRequest } from '../lib/api.js';

export default function CheckInPage() {
  const [options, setOptions] = useState(null);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [ticket, setTicket] = useState(null);
  const [queueMeta, setQueueMeta] = useState({
    queuePosition: null,
    ticketsAhead: 0,
    liveEstimatedWaitMinutes: null,
  });
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refreshingTicket, setRefreshingTicket] = useState(false);
  const [error, setError] = useState('');
  const inFlightRef = useRef(false);

  const loadOptions = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoadingOptions(true);
    setError('');
    try {
      const data = await apiRequest('/api/v1/tickets/options');
      setOptions(data);
      if (data.services?.length > 0) {
        setSelectedServiceId((prev) =>
          data.services.some((s) => s._id === prev) ? prev : data.services[0]._id
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load services');
    } finally {
      if (!silent) setLoadingOptions(false);
    }
  }, []);

  const refreshTicket = useCallback(
    async (publicToken, { silent = false } = {}) => {
      if (!publicToken) return;
      if (!silent) setRefreshingTicket(true);
      try {
        const data = await apiRequest(
          `/api/v1/tickets/public/${encodeURIComponent(publicToken)}`
        );
        setTicket(data.ticket);
        setQueueMeta({
          queuePosition: data.queuePosition ?? null,
          ticketsAhead: data.ticketsAhead ?? 0,
          liveEstimatedWaitMinutes: data.liveEstimatedWaitMinutes ?? null,
        });
      } catch (err) {
        if (!silent) {
          setError(
            err instanceof Error ? err.message : 'Unable to refresh ticket'
          );
        }
      } finally {
        if (!silent) setRefreshingTicket(false);
      }
    },
    []
  );

  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  const liveStatus = useSocketSync({
    mode: 'board',
    events: ['board:updated'],
    onSync: () => {
      if (ticket?.publicToken) {
        refreshTicket(ticket.publicToken, { silent: true });
      } else {
        loadOptions({ silent: true });
      }
    },
  });

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlightRef.current) return;
    setError('');

    if (!selectedServiceId) {
      setError('Please select a service to continue.');
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    try {
      const data = await apiRequest('/api/v1/tickets', {
        method: 'POST',
        body: { serviceId: selectedServiceId },
      });
      setTicket(data.ticket);
      setQueueMeta({
        queuePosition: data.queuePosition ?? null,
        ticketsAhead: data.ticketsAhead ?? 0,
        liveEstimatedWaitMinutes: data.ticket?.estimatedWaitMinutes ?? null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create ticket');
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <section className="fg-enter mx-auto w-full max-w-xl space-y-6 rounded-2xl border border-[#E2DDD3] bg-white p-6 shadow-sm sm:p-9">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFECE4] pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#1F5E4B]">
            Visitor Check-In
          </p>
          <h1 className="font-display mt-1 text-3xl text-[#1D1B18] sm:text-4xl">
            {options?.location?.name || 'Welcome to the Service Centre'}
          </h1>
          {options && (
            <p className="mt-1 text-xs text-[#5E5A52]">
              Date{' '}
              <span className="font-mono font-semibold text-[#1D1B18]">
                {options.localDate}
              </span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <LiveStatusBadge status={liveStatus} />
          {options && (
            <span
              className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase ${
                options.isOpen
                  ? 'border-[#C4DDD2] bg-[#EAF3EF] text-[#195240]'
                  : 'border-[#E8C2B9] bg-[#FCEEEA] text-[#8B2D20]'
              }`}
            >
              {options.isOpen ? 'Open' : 'Closed'}
            </span>
          )}
        </div>
      </div>

      <DisconnectedBanner
        status={liveStatus}
        onRetry={() =>
          ticket?.publicToken
            ? refreshTicket(ticket.publicToken)
            : loadOptions()
        }
      />

      {options && !options.isOpen && !ticket && (
        <div className="rounded-xl border border-[#EBD2AE] bg-[#FDF4E7] px-4 py-3 text-sm text-[#7A4406]">
          Check-in is currently paused while today&apos;s service day is closed.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#E8C2B9] bg-[#FCEEEA] px-4 py-3 text-sm text-[#8B2D20]"
        >
          {error}
        </div>
      )}

      {ticket ? (
        <div key={ticket.publicToken} className="fg-ticket-reveal space-y-5">
          <div className="rounded-2xl border border-[#C4DDD2] bg-[#EAF3EF] p-6 text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#195240]">
              Your Queue Number
            </p>
            <p className="mt-1.5 font-mono text-5xl font-bold tracking-tight text-[#1D1B18] sm:text-6xl">
              {ticket.ticketCode}
            </p>
            <p className="mt-3 text-base text-[#1D1B18]">
              Please proceed to{' '}
              <span className="font-bold">
                {ticket.counterId?.name} ({ticket.counterId?.code})
              </span>
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-4 text-sm">
            <div>
              <dt className="text-xs text-[#5E5A52]">Service</dt>
              <dd className="mt-0.5 font-semibold text-[#1D1B18]">
                {ticket.serviceId?.name}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5E5A52]">Status</dt>
              <dd className="mt-0.5 font-semibold uppercase text-[#195240]">
                {ticket.status}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5E5A52]">Approx. wait</dt>
              <dd className="mt-0.5 font-mono font-semibold text-[#1D1B18]">
                {queueMeta.liveEstimatedWaitMinutes ??
                  ticket.estimatedWaitMinutes}{' '}
                min
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5E5A52]">Queue position</dt>
              <dd className="mt-0.5 font-mono font-semibold text-[#1D1B18]">
                {ticket.status === 'called' || ticket.status === 'serving'
                  ? 'Your turn now'
                  : queueMeta.queuePosition !== null
                    ? `#${queueMeta.queuePosition} (${queueMeta.ticketsAhead} ahead)`
                    : `#${ticket.sequenceNumber}`}
              </dd>
            </div>
            <div className="col-span-2 border-t border-[#E2DDD3] pt-2.5">
              <dt className="text-xs text-[#5E5A52]">Reference token</dt>
              <dd className="mt-0.5 break-all font-mono text-xs text-[#5E5A52]">
                {ticket.publicToken}
              </dd>
            </div>
          </dl>

          <p className="text-xs text-[#5E5A52]">
            Wait estimates are approximate and based on configured service
            averages. Watch the Queue Board when your number is called.
          </p>

          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={() => refreshTicket(ticket.publicToken)}
              disabled={refreshingTicket}
              className="rounded-xl border border-[#D8D2C6] bg-white px-4 py-2.5 text-sm font-semibold text-[#1D1B18] transition hover:bg-[#F6F3EC] disabled:opacity-60"
            >
              {refreshingTicket ? 'Refreshing...' : 'Refresh status'}
            </button>
            <button
              type="button"
              onClick={() => {
                setTicket(null);
                setError('');
                loadOptions();
              }}
              className="rounded-xl bg-[#1F5E4B] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#184B3C]"
            >
              Check in another visitor
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {loadingOptions ? (
            <div className="rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-6 text-center text-sm text-[#5E5A52]">
              Loading available services...
            </div>
          ) : !options?.services?.length ? (
            <div className="rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-6 text-center text-sm text-[#5E5A52]">
              No active services are available right now.
            </div>
          ) : (
            <div className="space-y-2.5">
              <span className="block text-sm font-semibold text-[#1D1B18]">
                How can we help you today?
              </span>
              {options.services.map((service) => {
                const selected = selectedServiceId === service._id;
                return (
                  <label
                    key={service._id}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-sm transition duration-150 ${
                      selected
                        ? 'border-[#1F5E4B] bg-[#EAF3EF] text-[#1D1B18]'
                        : 'border-[#E2DDD3] bg-[#FAF8F4] text-[#1D1B18] hover:border-[#C8C0B2] hover:bg-white'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="serviceId"
                        value={service._id}
                        checked={selected}
                        onChange={() => setSelectedServiceId(service._id)}
                        className="accent-[#1F5E4B]"
                      />
                      <span className="rounded-md bg-white px-2.5 py-0.5 font-mono text-xs font-bold text-[#1F5E4B] ring-1 ring-[#D8D2C6]">
                        {service.prefix}
                      </span>
                      <span className="text-base font-semibold">
                        {service.name}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-[#5E5A52]">
                      ~{service.averageDurationMinutes} min avg
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={() => loadOptions()}
              disabled={loadingOptions}
              className="rounded-xl border border-[#D8D2C6] bg-white px-4 py-2.5 text-sm font-semibold text-[#1D1B18] transition hover:bg-[#F6F3EC] disabled:opacity-60"
            >
              Refresh
            </button>
            <button
              type="submit"
              disabled={
                submitting || loadingOptions || !options?.services?.length
              }
              className="rounded-xl bg-[#1F5E4B] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#184B3C] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Issuing ticket...' : 'Get ticket'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

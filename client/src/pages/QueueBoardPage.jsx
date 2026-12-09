import { useCallback, useEffect, useState } from 'react';
import {
  DisconnectedBanner,
  LiveStatusBadge,
} from '../components/LiveStatus.jsx';
import { useSocketSync } from '../hooks/useSocketSync.js';
import { apiRequest } from '../lib/api.js';

export default function QueueBoardPage() {
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadBoard = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/api/v1/board');
      setBoard(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load queue board'
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  const liveStatus = useSocketSync({
    mode: 'board',
    events: ['board:updated'],
    onSync: () => loadBoard({ silent: true }),
  });

  const activeCalls = [
    ...(board?.nowServing || []),
    ...(board?.called || []),
  ];

  return (
    <section className="mx-auto w-full max-w-7xl space-y-6 rounded-2xl border border-[#E2DDD3] bg-white p-6 shadow-sm sm:p-8 lg:p-10">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFECE4] pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#1F5E4B] sm:text-sm">
            Public Queue Board
          </p>
          <h1 className="font-display mt-1 text-3xl text-[#1D1B18] sm:text-5xl">
            {board?.locationName || 'Queue Display'}
          </h1>
          {board && (
            <p className="mt-2 text-sm text-[#5E5A52]">
              Date{' '}
              <span className="font-mono font-semibold text-[#1D1B18]">
                {board.localDate}
              </span>{' '}
              · Status{' '}
              <span
                className={`font-semibold ${
                  board.isOpen ? 'text-[#195240]' : 'text-[#8B2D20]'
                }`}
              >
                {board.isOpen ? 'Open' : 'Closed'}
              </span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <LiveStatusBadge status={liveStatus} />
          <button
            type="button"
            disabled={loading}
            onClick={() => loadBoard()}
            className="rounded-xl border border-[#D8D2C6] bg-white px-3.5 py-2 text-xs font-semibold text-[#1D1B18] transition hover:bg-[#F6F3EC] disabled:opacity-60"
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      <DisconnectedBanner status={liveStatus} onRetry={() => loadBoard()} />

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#E8C2B9] bg-[#FCEEEA] p-4 text-base text-[#8B2D20]"
        >
          {error}
        </div>
      )}

      {loading && !board ? (
        <div className="rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-12 text-center text-base text-[#5E5A52]">
          Loading queue board...
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Now Calling / Serving */}
          <div className="rounded-2xl border border-[#E2DDD3] bg-[#FAF8F4] p-6 lg:col-span-7">
            <h2 className="text-sm font-bold uppercase tracking-widest text-[#195240]">
              Now Calling & Serving ({activeCalls.length})
            </h2>

            {activeCalls.length === 0 ? (
              <p className="mt-6 text-base text-[#5E5A52] sm:text-lg">
                {board?.isOpen
                  ? 'No tickets are currently called or serving.'
                  : 'Queue display is waiting for the service day to open.'}
              </p>
            ) : (
              <ul className="mt-5 space-y-4">
                {activeCalls.map((item) => {
                  const isServing = item.status === 'serving';
                  return (
                    <li
                      key={item.ticketNumber}
                      className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border px-6 py-5 sm:px-7 sm:py-6 ${
                        isServing
                          ? 'border-[#B9D7C9] bg-[#EAF3EF]'
                          : 'border-[#EBD2AE] bg-[#FDF4E7]'
                      }`}
                    >
                      <span className="font-mono text-5xl font-bold tracking-tight text-[#1D1B18] sm:text-6xl lg:text-7xl">
                        {item.ticketNumber}
                      </span>
                      <div className="text-right">
                        <p className="text-2xl font-bold text-[#1D1B18] sm:text-3xl">
                          {item.counterName}
                        </p>
                        <p
                          className={`mt-1 text-xs font-bold uppercase tracking-widest sm:text-sm ${
                            isServing ? 'text-[#195240]' : 'text-[#8C4F07]'
                          }`}
                        >
                          {item.status}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Waiting List */}
          <div className="rounded-2xl border border-[#E2DDD3] bg-[#FAF8F4] p-6 lg:col-span-5">
            <h2 className="text-sm font-bold uppercase tracking-widest text-[#5E5A52]">
              Waiting Next ({board?.waiting?.length || 0})
            </h2>

            {!board?.waiting?.length ? (
              <p className="mt-6 text-base text-[#5E5A52] sm:text-lg">
                No waiting tickets in queue.
              </p>
            ) : (
              <ul className="mt-5 divide-y divide-[#E2DDD3] rounded-xl border border-[#E2DDD3] bg-white px-5">
                {board.waiting.map((item) => (
                  <li
                    key={item.ticketNumber}
                    className="flex items-center justify-between gap-4 py-4"
                  >
                    <span className="font-mono text-2xl font-bold text-[#1D1B18] sm:text-3xl">
                      {item.ticketNumber}
                    </span>
                    <span className="text-lg font-semibold text-[#5E5A52] sm:text-xl">
                      {item.counterName}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

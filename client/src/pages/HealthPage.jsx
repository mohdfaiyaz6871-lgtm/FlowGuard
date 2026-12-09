import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api.js';

export default function HealthPage() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const checkHealth = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const data = await apiRequest('/api/v1/health');
      setHealth(data);
    } catch (err) {
      setHealth(null);
      setError(err instanceof Error ? err.message : 'Unable to reach API');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  const isHealthy = health?.status === 'ok';

  return (
    <section className="mx-auto w-full max-w-lg rounded-2xl border border-[#E2DDD3] bg-white p-8 shadow-sm">
      <div className="flex items-center justify-between gap-4 border-b border-[#EFECE4] pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#1F5E4B]">
            System Status
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#1D1B18]">
            Service Health
          </h1>
        </div>

        <span
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${
            loading
              ? 'border-[#E2DDD3] bg-[#F6F3EC] text-[#5E5A52]'
              : isHealthy
                ? 'border-[#C4DDD2] bg-[#EAF3EF] text-[#195240]'
                : 'border-[#E8C2B9] bg-[#FCEEEA] text-[#8B2D20]'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              loading
                ? 'bg-[#8A8478] motion-safe:animate-pulse'
                : isHealthy
                  ? 'bg-[#1F5E4B]'
                  : 'bg-[#A63A2B]'
            }`}
          />
          {loading ? 'Checking...' : isHealthy ? 'Healthy' : 'Unavailable'}
        </span>
      </div>

      {error && (
        <div className="mt-5 rounded-xl border border-[#E8C2B9] bg-[#FCEEEA] p-4 text-sm text-[#8B2D20]">
          Health check failed: {error}
        </div>
      )}

      {health && (
        <dl className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-[#E2DDD3] bg-[#FAF8F4] p-4 text-sm">
          <div>
            <dt className="text-[#5E5A52]">Service</dt>
            <dd className="mt-0.5 font-semibold text-[#1D1B18]">
              {health.service}
            </dd>
          </div>
          <div>
            <dt className="text-[#5E5A52]">API Status</dt>
            <dd className="mt-0.5 font-semibold text-[#195240]">
              {health.status}
            </dd>
          </div>
          <div>
            <dt className="text-[#5E5A52]">Database</dt>
            <dd className="mt-0.5 font-medium text-[#1D1B18]">
              {health.database}
            </dd>
          </div>
          <div>
            <dt className="text-[#5E5A52]">Uptime</dt>
            <dd className="mt-0.5 font-medium text-[#1D1B18]">
              {health.uptimeSeconds}s
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-[#5E5A52]">Timestamp</dt>
            <dd className="mt-0.5 font-mono text-xs text-[#5E5A52]">
              {health.timestamp}
            </dd>
          </div>
        </dl>
      )}

      <div className="mt-6 flex justify-end">
        <button
          type="button"
          onClick={checkHealth}
          disabled={loading}
          className="rounded-xl bg-[#1F5E4B] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#184B3C] disabled:opacity-60"
        >
          {loading ? 'Checking...' : 'Re-check health'}
        </button>
      </div>
    </section>
  );
}

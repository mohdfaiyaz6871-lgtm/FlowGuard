export function LiveStatusBadge({ status }) {
  const config =
    status === 'connected'
      ? {
          label: 'Live',
          pill: 'bg-[#EAF3EF] text-[#195240] border-[#C4DDD2]',
          dot: 'bg-[#1F5E4B]',
        }
      : status === 'reconnecting' || status === 'connecting'
        ? {
            label: status === 'connecting' ? 'Connecting' : 'Reconnecting',
            pill: 'bg-[#FDF4E7] text-[#8C4F07] border-[#EBD2AE]',
            dot: 'bg-[#B4690E] motion-safe:animate-pulse',
          }
        : {
            label: 'Disconnected',
            pill: 'bg-[#FCEEEA] text-[#8B2D20] border-[#E8C2B9]',
            dot: 'bg-[#A63A2B]',
          };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${config.pill}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${config.dot}`} />
      {config.label}
    </span>
  );
}

export function DisconnectedBanner({ status, onRetry }) {
  if (status !== 'disconnected' && status !== 'reconnecting') {
    return null;
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EBD2AE] bg-[#FDF4E7] px-4 py-3 text-sm text-[#7A4406]"
    >
      <span>
        {status === 'reconnecting'
          ? 'Live connection paused. Reconnecting and syncing from the server...'
          : 'Disconnected from live updates. Automatic reconnect is active.'}
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-[#D8B47E] bg-white px-3 py-1 text-xs font-semibold text-[#7A4406] transition hover:bg-[#FAF0E0]"
        >
          Sync now
        </button>
      )}
    </div>
  );
}

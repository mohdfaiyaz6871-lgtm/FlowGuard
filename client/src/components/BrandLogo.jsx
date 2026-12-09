export default function BrandLogo({
  size = 'sm',
  showSubtitle = false,
  subtitle = 'Service Centre Queue',
}) {
  const markClass = size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  const wordmarkClass =
    size === 'lg' ? 'text-xl sm:text-2xl' : 'text-base sm:text-[17px]';

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 40 40"
        fill="none"
        aria-hidden="true"
        className={`${markClass} shrink-0`}
      >
        <rect width="40" height="40" rx="10" fill="#1F5E4B" />
        <path
          d="M8.5 13.5C13.5 13.5 15.5 20 20.5 20H29.5"
          stroke="#F6F3EC"
          strokeWidth="2.75"
          strokeLinecap="round"
        />
        <path
          d="M8.5 26.5C13.5 26.5 15.5 20 20.5 20"
          stroke="#C4DDD2"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M25.5 15.5L30.25 20L25.5 24.5"
          stroke="#F6F3EC"
          strokeWidth="2.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="11.5" cy="20" r="2.25" fill="#E5A952" />
      </svg>

      <span className="text-left leading-tight">
        <span
          className={`block font-bold tracking-tight text-[#1D1B18] ${wordmarkClass}`}
        >
          Flow<span className="text-[#1F5E4B]">Guard</span>
        </span>
        {showSubtitle && (
          <span className="hidden text-[11px] font-medium text-[#5E5A52] sm:block">
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}

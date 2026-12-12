/**
 * KAI mark: a "K" drawn as a council. White spine = the human who approves;
 * four nodes = council seats; arms meet at one junction = votes converge on one decision.
 */
export function KaiMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="12 6 76 88" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id="kai-g" x1="34" y1="0" x2="74" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7C5CFF" />
          <stop offset="1" stopColor="#00D4FF" />
        </linearGradient>
      </defs>
      <path d="M34 50 L74 22 M34 50 L74 78" stroke="url(#kai-g)" strokeWidth="6.5" strokeLinecap="round" fill="none" />
      <rect x="28.5" y="18" width="11" height="64" rx="5.5" fill="#FFFFFF" />
      <g stroke="#0A0A0B" strokeWidth="2.2">
        <circle cx="34" cy="18" r="9" fill="#7C5CFF" />
        <circle cx="34" cy="82" r="9" fill="#5E85FF" />
        <circle cx="74" cy="22" r="9" fill="#1FB5FF" />
        <circle cx="74" cy="78" r="9" fill="#00D4FF" />
      </g>
      <circle cx="34" cy="50" r="5" fill="#3E98FF" />
    </svg>
  );
}

export function KaiLogo({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <KaiMark size={size} />
      <span className="text-xl font-extrabold tracking-wider">KAI</span>
      <span className="hidden text-[11px] font-medium uppercase tracking-widest text-muted sm:inline">Council Mesh</span>
    </span>
  );
}

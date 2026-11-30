export function GDocLogo({ className = 'h-11 w-11' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="gdocBg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3E6553" />
          <stop offset="55%" stopColor="#2B4B3C" />
          <stop offset="100%" stopColor="#1E362B" />
        </linearGradient>
        <linearGradient id="gdocPage" x1="16" y1="10" x2="48" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFDF8" />
          <stop offset="100%" stopColor="#F3EAD8" />
        </linearGradient>
        <linearGradient id="gdocFold" x1="36" y1="10" x2="48" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E8C988" />
          <stop offset="100%" stopColor="#C69C53" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#gdocBg)" />
      <rect x="3" y="3" width="58" height="58" rx="17" stroke="#DFC080" strokeOpacity="0.5" strokeWidth="1.75" />
      <path
        d="M16 14C16 11.7909 17.7909 10 20 10H36L48 22V50C48 52.2091 46.2091 54 44 54H20C17.7909 54 16 52.2091 16 50V14Z"
        fill="url(#gdocPage)"
      />
      <path d="M36 10L48 22H40C37.7909 22 36 20.2091 36 18V10Z" fill="url(#gdocFold)" />
      <path
        d="M37.5 34.5H31.5V38.5H35.1C34.4 40.9 32.3 42.3 29.7 42.3C26.1 42.3 23.7 39.7 23.7 36C23.7 32.3 26.2 29.7 29.7 29.7C31.7 29.7 33.3 30.5 34.4 31.8L37.4 28.9C35.6 26.8 32.9 25.5 29.6 25.5C23.7 25.5 19.3 29.9 19.3 36C19.3 42.1 23.6 46.5 29.6 46.5C35.5 46.5 39.3 42.3 39.3 36.4C39.3 35.6 39.2 35 39.1 34.5H37.5Z"
        fill="#2A4A3B"
      />
      <circle cx="24" cy="18" r="2.2" fill="#C9A057" />
      <rect x="28.5" y="16.5" width="5.5" height="3" rx="1.5" fill="#DFCAA0" />
    </svg>
  );
}

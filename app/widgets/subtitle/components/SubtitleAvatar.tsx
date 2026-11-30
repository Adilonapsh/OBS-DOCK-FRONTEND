'use client';

export type SubtitleAvatarName = 'cat' | 'bot' | 'ghost' | 'frog';

// Avatar PNGTuber sederhana - mulut tertutup/terbuka digerakkan class
// `.is-talking` dari display page (mengikuti volume mic).
export function SubtitleAvatar({ name }: { name: SubtitleAvatarName }) {
  return (
    <div className="subtitle-avatar-svg" aria-hidden="true">
      <svg viewBox="0 0 120 120" className="w-full h-full">
        {name === 'bot' ? (
          <>
            <line x1="60" y1="24" x2="60" y2="10" stroke="#1e293b" strokeWidth="5" strokeLinecap="round" />
            <circle cx="60" cy="9" r="6" fill="#34d399" stroke="#1e293b" strokeWidth="3.5" />
            <rect x="10" y="50" width="12" height="28" rx="6" fill="#38bdf8" stroke="#1e293b" strokeWidth="4" />
            <rect x="98" y="50" width="12" height="28" rx="6" fill="#38bdf8" stroke="#1e293b" strokeWidth="4" />
            <rect x="20" y="24" width="80" height="78" rx="22" fill="#f8fafc" stroke="#1e293b" strokeWidth="5" />
            <rect x="30" y="38" width="60" height="34" rx="12" fill="#0f172a" />
            <circle cx="45" cy="55" r="6" fill="#38bdf8" />
            <circle cx="75" cy="55" r="6" fill="#38bdf8" />
            <rect className="mouth-closed" x="46" y="82" width="28" height="6" rx="3" fill="#334155" />
            <g className="mouth-open">
              <rect x="42" y="78" width="36" height="14" rx="7" fill="#10b981" stroke="#0f172a" strokeWidth="3" />
              <line x1="52" y1="81" x2="52" y2="89" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
              <line x1="60" y1="79" x2="60" y2="91" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
              <line x1="68" y1="81" x2="68" y2="89" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
            </g>
          </>
        ) : name === 'ghost' ? (
          <>
            <path d="M 24 65 C 24 25, 96 25, 96 65 L 96 98 L 82 88 L 68 98 L 52 88 L 38 98 L 24 88 Z" fill="#ffffff" stroke="#1e1b4b" strokeWidth="5" strokeLinejoin="round" />
            <ellipse cx="36" cy="64" rx="6" ry="4" fill="#c084fc" opacity="0.7" />
            <ellipse cx="84" cy="64" rx="6" ry="4" fill="#c084fc" opacity="0.7" />
            <circle cx="46" cy="54" r="5.5" fill="#1e1b4b" />
            <circle cx="74" cy="54" r="5.5" fill="#1e1b4b" />
            <path className="mouth-closed" d="M 55 66 Q 60 71 65 66" fill="none" stroke="#1e1b4b" strokeWidth="4" strokeLinecap="round" />
            <ellipse className="mouth-open" cx="60" cy="70" rx="8" ry="10" fill="#7c3aed" stroke="#1e1b4b" strokeWidth="3.5" />
          </>
        ) : name === 'frog' ? (
          <>
            <circle cx="38" cy="34" r="16" fill="#4ade80" stroke="#14532d" strokeWidth="5" />
            <circle cx="82" cy="34" r="16" fill="#4ade80" stroke="#14532d" strokeWidth="5" />
            <ellipse cx="60" cy="68" rx="46" ry="36" fill="#4ade80" stroke="#14532d" strokeWidth="5" />
            <circle cx="38" cy="34" r="9" fill="#ffffff" />
            <circle cx="82" cy="34" r="9" fill="#ffffff" />
            <circle cx="40" cy="34" r="4.5" fill="#14532d" />
            <circle cx="80" cy="34" r="4.5" fill="#14532d" />
            <ellipse cx="30" cy="72" rx="7" ry="4.5" fill="#fb7185" opacity="0.8" />
            <ellipse cx="90" cy="72" rx="7" ry="4.5" fill="#fb7185" opacity="0.8" />
            <path className="mouth-closed" d="M 44 74 Q 60 84 76 74" fill="none" stroke="#14532d" strokeWidth="4.5" strokeLinecap="round" />
            <ellipse className="mouth-open" cx="60" cy="78" rx="14" ry="11" fill="#f43f5e" stroke="#14532d" strokeWidth="4" />
          </>
        ) : (
          <>
            <polygon points="22,48 16,14 48,32" fill="#fbbf24" stroke="#1e1b18" strokeWidth="5" strokeLinejoin="round" />
            <polygon points="98,48 104,14 72,32" fill="#fbbf24" stroke="#1e1b18" strokeWidth="5" strokeLinejoin="round" />
            <polygon points="26,42 23,23 41,33" fill="#fb7185" />
            <polygon points="94,42 97,23 79,33" fill="#fb7185" />
            <ellipse cx="60" cy="68" rx="44" ry="38" fill="#fde047" stroke="#1e1b18" strokeWidth="5" />
            <ellipse cx="32" cy="74" rx="7" ry="4.5" fill="#fb7185" opacity="0.75" />
            <ellipse cx="88" cy="74" rx="7" ry="4.5" fill="#fb7185" opacity="0.75" />
            <circle cx="42" cy="62" r="6" fill="#1e1b18" />
            <circle cx="78" cy="62" r="6" fill="#1e1b18" />
            <circle cx="40" cy="60" r="2" fill="#ffffff" />
            <circle cx="76" cy="60" r="2" fill="#ffffff" />
            <polygon points="56,70 64,70 60,75" fill="#fb7185" />
            <path className="mouth-closed" d="M 50 78 Q 55 83 60 77 Q 65 83 70 78" fill="none" stroke="#1e1b18" strokeWidth="4" strokeLinecap="round" />
            <ellipse className="mouth-open" cx="60" cy="83" rx="9" ry="11" fill="#e11d48" stroke="#1e1b18" strokeWidth="4" />
            <ellipse className="mouth-open" cx="60" cy="88" rx="5" ry="4" fill="#fda4af" />
          </>
        )}
      </svg>
    </div>
  );
}

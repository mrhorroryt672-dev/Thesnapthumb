import { useEffect, useRef, useState } from 'react';

interface RealTimeWatch3DProps {
  theme?: 'dark' | 'light';
  size?: 'compact' | 'full';
}

function formatClockTime(d: Date): { time: string; date: string } {
  const time = d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  const date = d.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return { time, date };
}

const TICK_MARKS = Array.from({ length: 60 }, (_, i) => {
  const angle = (i / 60) * Math.PI * 2 - Math.PI / 2;
  const isHour = i % 5 === 0;
  const inner = isHour ? 64 : 69;
  const outer = 75;
  return {
    i,
    isHour,
    x1: 100 + Math.cos(angle) * inner,
    y1: 100 + Math.sin(angle) * inner,
    x2: 100 + Math.cos(angle) * outer,
    y2: 100 + Math.sin(angle) * outer,
  };
});

export function RealTimeWatch3D({ theme = 'dark', size = 'full' }: RealTimeWatch3DProps) {
  const isCompact = size === 'compact';
  const isLight = theme === 'light';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const clockDisplay = formatClockTime(now);
  const seconds = now.getSeconds();
  const minutes = now.getMinutes() + seconds / 60;
  const hours = (now.getHours() % 12) + minutes / 60;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el || e.pointerType === 'touch') return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setTilt({
      rx: Math.max(-14, Math.min(14, -ny * 12)),
      ry: Math.max(-14, Math.min(14, nx * 12)),
    });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  const watchSvg = (
    <svg
      viewBox="0 0 200 200"
      className={isCompact ? 'h-[104px] w-[104px]' : 'h-48 w-48'}
      aria-label="Real-time analog watch"
    >
      <defs>
        <radialGradient id="st-watch-dial" cx="42%" cy="32%" r="72%">
          {isLight ? (
            <>
              <stop offset="0%" stopColor="#f8fbfc" />
              <stop offset="68%" stopColor="#e2edf1" />
              <stop offset="100%" stopColor="#c5d7df" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#1b303f" />
              <stop offset="65%" stopColor="#101e29" />
              <stop offset="100%" stopColor="#081118" />
            </>
          )}
        </radialGradient>
        <linearGradient id="st-watch-bezel" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={isLight ? '#dde6ec' : '#b7c7d2'} />
          <stop offset="50%" stopColor={isLight ? '#9ab0bd' : '#536877'} />
          <stop offset="100%" stopColor={isLight ? '#c6d4dc' : '#96a9b6'} />
        </linearGradient>
        <linearGradient id="st-watch-glass" x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity={isLight ? '0.35' : '0.16'} />
          <stop offset="45%" stopColor="#2dd4bf" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Straps & Lugs */}
      <rect x="70" y="2" width="60" height="32" rx="8" fill={isLight ? '#243440' : '#0f1820'} />
      <rect x="70" y="166" width="60" height="32" rx="8" fill={isLight ? '#243440' : '#0f1820'} />
      <rect x="64" y="18" width="12" height="22" rx="4" fill="url(#st-watch-bezel)" />
      <rect x="124" y="18" width="12" height="22" rx="4" fill="url(#st-watch-bezel)" />
      <rect x="64" y="160" width="12" height="22" rx="4" fill="url(#st-watch-bezel)" />
      <rect x="124" y="160" width="12" height="22" rx="4" fill="url(#st-watch-bezel)" />

      {/* Crown & Chronograph Pushers */}
      <rect x="176" y="92" width="11" height="16" rx="4" fill="#16a6a1" />
      <rect x="171" y="62" width="9" height="10" rx="3" fill="url(#st-watch-bezel)" transform="rotate(-24 175 67)" />
      <rect x="171" y="128" width="9" height="10" rx="3" fill="url(#st-watch-bezel)" transform="rotate(24 175 133)" />

      {/* Outer Case & Brushed Bezel */}
      <circle cx="100" cy="100" r="84" fill={isLight ? '#223340' : '#16232d'} />
      <circle cx="100" cy="100" r="81" fill="none" stroke="url(#st-watch-bezel)" strokeWidth="6" />
      <circle cx="100" cy="100" r="76.5" fill="url(#st-watch-dial)" stroke="#16a6a1" strokeWidth="1.6" strokeOpacity="0.85" />
      <circle cx="100" cy="100" r="46" fill="none" stroke={isLight ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.1)'} strokeWidth="1" />

      {/* 60 Minute/Second Ticks */}
      {TICK_MARKS.map((t) => (
        <line
          key={t.i}
          x1={t.x1}
          y1={t.y1}
          x2={t.x2}
          y2={t.y2}
          stroke={
            t.isHour
              ? isLight
                ? '#0f172a'
                : '#e2f1f4'
              : isLight
                ? 'rgba(15,23,42,0.34)'
                : 'rgba(226,241,244,0.32)'
          }
          strokeWidth={t.isHour ? 3.2 : 1.3}
          strokeLinecap="round"
        />
      ))}

      {/* Cardinal Numerals */}
      <g
        fill={isLight ? '#0f172a' : '#f1f7f9'}
        fontSize="16"
        fontWeight="700"
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        <text x="100" y="51">12</text>
        <text x="149" y="100">3</text>
        <text x="100" y="149">6</text>
        <text x="51" y="100">9</text>
      </g>

      {/* Dial Wordmark */}
      <text
        x="100"
        y="76"
        textAnchor="middle"
        fill={isLight ? '#087f83' : '#2dd4bf'}
        fontSize="8.5"
        fontWeight="800"
        letterSpacing="1.2"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        SNAPTHUMB
      </text>

      {/* Hour Hand */}
      <line
        x1="100"
        y1="106"
        x2="100"
        y2="64"
        stroke={isLight ? '#10202b' : '#f4f9fb'}
        strokeWidth="5.2"
        strokeLinecap="round"
        transform={`rotate(${hours * 30} 100 100)`}
      />

      {/* Minute Hand */}
      <line
        x1="100"
        y1="108"
        x2="100"
        y2="46"
        stroke={isLight ? '#10202b' : '#e2f1f4'}
        strokeWidth="3.6"
        strokeLinecap="round"
        transform={`rotate(${minutes * 6} 100 100)`}
      />

      {/* Second Hand */}
      <line
        x1="100"
        y1="114"
        x2="100"
        y2="37"
        stroke="#ff4057"
        strokeWidth="1.9"
        strokeLinecap="round"
        transform={`rotate(${seconds * 6} 100 100)`}
      />

      {/* Center Cap */}
      <circle cx="100" cy="100" r="5" fill="#16a6a1" />
      <circle cx="100" cy="100" r="2" fill={isLight ? '#f8fbfc' : '#0b141c'} />

      {/* Glass Sheen */}
      <path d="M 38 78 A 72 72 0 0 1 162 78 Q 100 96 38 78 Z" fill="url(#st-watch-glass)" />
    </svg>
  );

  if (isCompact) {
    return (
      <div className="inline-flex items-center gap-3.5 rounded-2xl border border-[var(--line)] bg-[var(--panel2)]/90 p-2 pr-4 shadow-sm">
        <div
          ref={containerRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          className="relative grid h-[114px] w-[114px] shrink-0 place-items-center overflow-hidden rounded-xl border border-[var(--line)] bg-gradient-to-br from-[#0e1a24] via-[#12222d] to-[#0a131a]"
          title="Live 3D-tilt Watch"
        >
          <div
            className="transition-transform duration-150 ease-out will-change-transform drop-shadow-md"
            style={{
              transform: `perspective(420px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
            }}
          >
            {watchSvg}
          </div>
        </div>

        <div className="min-w-[96px] space-y-1">
          <div className="font-mono text-base font-bold tracking-tight text-[var(--text)] tabular-nums whitespace-nowrap">
            {clockDisplay.time}
          </div>
          <div className="text-xs font-semibold text-[var(--accent2)] whitespace-nowrap">
            {clockDisplay.date}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative h-full w-full min-h-[240px] flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#0e1a24] via-[#12222d] to-[#0a131a]"
    >
      <div
        className="transition-transform duration-150 ease-out will-change-transform drop-shadow-xl"
        style={{
          transform: `perspective(520px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
        }}
      >
        {watchSvg}
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
        <div className="rounded-xl border border-white/15 bg-[#0b141c]/90 px-3 py-1.5 shadow-md">
          <div className="font-mono text-sm font-bold tracking-tight text-white tabular-nums">
            {clockDisplay.time}
          </div>
        </div>
        <div className="rounded-xl border border-white/15 bg-[#0b141c]/90 px-3 py-1.5 text-xs font-semibold text-[#8be3df] shadow-md">
          {clockDisplay.date}
        </div>
      </div>
    </div>
  );
}

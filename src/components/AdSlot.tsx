import { useEffect, useRef } from 'react';

export type AdPlacement = 'home-feed' | 'tools-bottom' | 'discover-bottom';

interface AdSlotProps {
  placement: AdPlacement;
  plan?: 'free' | 'pro';
}

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

const SLOT_ENV_MAP: Record<AdPlacement, string | undefined> = {
  'home-feed': import.meta.env.VITE_ADSENSE_SLOT_HOME,
  'tools-bottom': import.meta.env.VITE_ADSENSE_SLOT_TOOLS,
  'discover-bottom': import.meta.env.VITE_ADSENSE_SLOT_DISCOVER,
};

export function AdSlot({ placement, plan = 'free' }: AdSlotProps) {
  const adsenseClient = (import.meta.env.VITE_ADSENSE_CLIENT as string | undefined)?.trim();
  const adsenseSlot = SLOT_ENV_MAP[placement]?.trim();
  const pushedRef = useRef(false);

  useEffect(() => {
    if (plan !== 'free' || !adsenseClient || !adsenseSlot || pushedRef.current) return;
    pushedRef.current = true;
    try {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]',
      );
      if (!existing) {
        const script = document.createElement('script');
        script.async = true;
        script.crossOrigin = 'anonymous';
        script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(adsenseClient)}`;
        document.head.appendChild(script);
      }
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    } catch {
      // Ignore ad blocker errors gracefully
    }
  }, [plan, adsenseClient, adsenseSlot]);

  if (plan !== 'free') return null;

  return (
    <aside
      aria-label="Sponsored advertisement"
      data-ad-placement={placement}
      className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]/70 px-4 py-3 text-center"
    >
      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
        Advertisement
      </div>
      {adsenseClient && adsenseSlot ? (
        <div className="mx-auto flex min-h-[90px] w-full max-w-[728px] items-center justify-center overflow-hidden">
          <ins
            className="adsbygoogle block w-full"
            data-ad-client={adsenseClient}
            data-ad-slot={adsenseSlot}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        </div>
      ) : (
        <div className="mx-auto flex min-h-[72px] sm:min-h-[90px] w-full max-w-[728px] items-center justify-center rounded-xl border border-dashed border-[var(--line)] bg-[var(--panel2)]/50 px-4 py-3">
          <span className="text-xs font-medium text-[var(--muted)]">
            Ad space · Free Plan supported
          </span>
        </div>
      )}
    </aside>
  );
}

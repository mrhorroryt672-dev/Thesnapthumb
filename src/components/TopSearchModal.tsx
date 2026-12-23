import { useEffect, useRef, useState } from 'react';
import { Eye, Radio, Search, X } from 'lucide-react';
import type { LiveFeedVideo } from '../types';

interface TopSearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectVideo: (videoId: string) => void;
}

const QUICK_SEARCHES = [
  'BGMI Live Gameplay',
  'Gaming Highlights 4K',
  'YouTube Thumbnail Tutorial',
  'Tech Unboxing Review',
];

export function TopSearchModal({ open, onClose, onSelectVideo }: TopSearchModalProps) {
  const [query, setQuery] = useState('');
  const [liveOnly, setLiveOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<LiveFeedVideo[]>([]);
  const searchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      searchAbortRef.current?.abort();
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      searchAbortRef.current?.abort();
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const runSearch = async (overrideQ?: string, overrideLive = liveOnly) => {
    const q = (overrideQ ?? query).trim();
    if (!q) {
      setError('Type a video title, creator name, or topic.');
      return;
    }
    if (overrideQ) setQuery(overrideQ);

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/yt/search?q=${encodeURIComponent(q)}&liveOnly=${overrideLive ? '1' : '0'}`,
        { signal: controller.signal },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Search failed.');
      setResults((data.items ?? []) as LiveFeedVideo[]);
      if ((data.items ?? []).length === 0) {
        setError('No matching YouTube videos found. Try another keyword.');
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Unable to search YouTube right now.');
    } finally {
      if (searchAbortRef.current === controller) {
        setLoading(false);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search YouTube videos for thumbnails and hidden details"
      className="snap-backdrop-enter fixed inset-0 z-50 flex h-[100dvh] flex-col items-center justify-start sm:justify-center overflow-hidden bg-black/75 backdrop-blur-sm p-2.5 sm:p-6"
      onClick={onClose}
    >
      <div
        className="snap-modal-enter flex w-full max-w-3xl max-h-full sm:max-h-[90dvh] flex-col overflow-hidden rounded-2xl border border-[var(--line-strong)] bg-[var(--panel)] shadow-[var(--shadow-elevated)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 p-4 sm:p-6 pb-3.5 sm:pb-4 space-y-3.5 sm:space-y-4 border-b border-[var(--line)]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--text)]">
                Search YouTube Videos
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-[var(--muted)]">
                Find any video or livestream to play, inspect hidden tags, or download HD thumbnails
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close search"
              className="snap-secondary-btn grid h-9 w-9 sm:h-10 sm:w-10 place-items-center cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch();
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search BGMI live, creator videos, tutorials..."
                className="snap-input w-full py-2.5 sm:py-3 pl-10 pr-4 text-base sm:text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="snap-primary-btn min-h-[42px] px-5 py-2.5 sm:py-3 text-xs whitespace-nowrap cursor-pointer disabled:opacity-60 shrink-0"
            >
              {loading ? 'Searching...' : 'Search Videos'}
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              {QUICK_SEARCHES.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void runSearch(chip)}
                  className="snap-secondary-btn px-2.5 sm:px-3 py-1.5 text-xs cursor-pointer"
                >
                  {chip}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text)] cursor-pointer shrink-0 min-h-[34px]">
              <input
                type="checkbox"
                checked={liveOnly}
                onChange={(e) => {
                  const next = e.target.checked;
                  setLiveOnly(next);
                  if (query.trim()) void runSearch(query, next);
                }}
                className="h-4 w-4 accent-[#149e99]"
              />
              <span>Live streams only</span>
            </label>
          </div>
        </div>

        {(error || results.length > 0) && (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] space-y-3">
            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300 break-words">
                {error}
              </div>
            )}

            {results.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {results.map((item) => (
                  <button
                    key={item.videoId}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectVideo(item.videoId);
                    }}
                    className="group snap-card-inner min-w-0 overflow-hidden text-left hover:border-[var(--accent-border)] transition-colors cursor-pointer"
                  >
                    <div className="relative aspect-video bg-black/50 overflow-hidden">
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      {item.isLive ? (
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">
                          <Radio className="h-3 w-3" />
                          LIVE
                        </span>
                      ) : (
                        item.lengthText && (
                          <span className="absolute bottom-2 right-2 rounded bg-black/85 px-2 py-0.5 text-xs font-mono text-white tabular-nums">
                            {item.lengthText}
                          </span>
                        )
                      )}
                    </div>
                    <div className="p-3.5 space-y-1.5 min-w-0">
                      <div
                        data-no-translate="true"
                        className="text-xs font-bold text-[var(--text)] line-clamp-2 break-words leading-snug group-hover:text-[var(--accent2)] transition-colors"
                      >
                        {item.title}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)] min-w-0">
                        <span data-no-translate="true" className="truncate min-w-0">
                          {item.channelName}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[var(--accent2)] font-semibold shrink-0">
                          <Eye className="h-3.5 w-3.5" />
                          Inspect
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

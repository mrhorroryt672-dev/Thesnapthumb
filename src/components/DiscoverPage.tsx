import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Eye,
  Radio,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { LiveFeedVideo } from '../types';
import { getCachedFeed, setCachedFeed } from '../lib/feedCache';
import { AdSlot } from './AdSlot';
import { PageHeader } from './PageHeader';

interface DiscoverPageProps {
  onOpenInspector: (videoId: string) => void;
}

const FEED_CATS = [
  { id: 'live_gaming', label: 'Live Gaming' },
  { id: 'bgmi_highlights', label: 'BGMI Highlights' },
  { id: 'tech_creators', label: 'Tech & Studio' },
  { id: 'live_all', label: 'All Live Streams' },
  { id: 'thumbnail_tips', label: 'Thumbnail Design' },
];

export function DiscoverPage({ onOpenInspector }: DiscoverPageProps) {
  const [statusError, setStatusError] = useState<string | null>(null);
  const [feedCategory, setFeedCategory] = useState('live_gaming');
  const [searchQuery, setSearchQuery] = useState('');
  const [liveOnly, setLiveOnly] = useState(false);
  const [feedItems, setFeedItems] = useState<LiveFeedVideo[]>(
    () => getCachedFeed('live_gaming') ?? [],
  );
  const [feedLoading, setFeedLoading] = useState(() => !getCachedFeed('live_gaming'));
  const requestAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      requestAbortRef.current?.abort();
    };
  }, []);

  const loadFeedCategory = async (category: string, forceRefresh = false) => {
    requestAbortRef.current?.abort();
    if (!forceRefresh) {
      const cached = getCachedFeed(category);
      if (cached) {
        setFeedItems(cached);
        setFeedLoading(false);
        setStatusError(null);
        return;
      }
    }
    const controller = new AbortController();
    requestAbortRef.current = controller;
    setFeedLoading(true);
    setStatusError(null);
    try {
      const res = await fetch(`/api/yt/feed?category=${encodeURIComponent(category)}`, {
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load feed.');
      const items = (data.items ?? []) as LiveFeedVideo[];
      setCachedFeed(category, items);
      setFeedItems(items);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setStatusError(err instanceof Error ? err.message : 'Unable to fetch videos.');
    } finally {
      if (requestAbortRef.current === controller) {
        setFeedLoading(false);
      }
    }
  };

  const runLiveSearch = async () => {
    const q = searchQuery.trim();
    if (!q) {
      void loadFeedCategory(feedCategory);
      return;
    }
    requestAbortRef.current?.abort();
    const controller = new AbortController();
    requestAbortRef.current = controller;
    setFeedLoading(true);
    setStatusError(null);
    try {
      const res = await fetch(
        `/api/yt/search?q=${encodeURIComponent(q)}&liveOnly=${liveOnly ? '1' : '0'}`,
        { signal: controller.signal },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Search failed.');
      setFeedItems((data.items ?? []) as LiveFeedVideo[]);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setStatusError(err instanceof Error ? err.message : 'YouTube search failed.');
    } finally {
      if (requestAbortRef.current === controller) {
        setFeedLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!searchQuery.trim()) {
      void loadFeedCategory(feedCategory);
    }
  }, [feedCategory]);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Radio}
        title="Discover Live Videos"
      />

      {statusError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300 flex items-center justify-between gap-3"
        >
          <span>{statusError}</span>
          <button
            type="button"
            onClick={() => setStatusError(null)}
            className="underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <section className="snap-card p-5 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runLiveSearch();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search live videos, gaming, creator tutorials..."
              className="snap-input w-full py-2.5 pl-10 pr-4 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => setLiveOnly((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[12px] border px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap cursor-pointer min-h-[42px] ${
              liveOnly
                ? 'border-rose-500/60 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            Live Only
          </button>
          <button
            type="submit"
            disabled={feedLoading}
            className="snap-primary-btn px-5 py-2.5 text-xs whitespace-nowrap cursor-pointer disabled:opacity-60 min-h-[42px]"
          >
            {feedLoading ? 'Loading...' : 'Search YouTube'}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {FEED_CATS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setFeedCategory(cat.id);
                  void loadFeedCategory(cat.id);
                }}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors min-h-[34px] ${
                  !searchQuery && feedCategory === cat.id
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                    : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              searchQuery.trim()
                ? void runLiveSearch()
                : void loadFeedCategory(feedCategory, true)
            }
            className="snap-secondary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[34px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${feedLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {feedLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="snap-card-inner overflow-hidden animate-pulse"
              >
                <div className="aspect-video bg-[var(--bg-elevated)]" />
                <div className="p-3.5 space-y-2">
                  <div className="h-3.5 w-4/5 rounded bg-[var(--bg-elevated)]" />
                  <div className="h-3 w-1/2 rounded bg-[var(--bg-elevated)]" />
                </div>
              </div>
            ))}
          </div>
        ) : feedItems.length === 0 ? (
          <div className="snap-card-inner p-8 text-center text-xs text-[var(--muted)]">
            No matching YouTube videos found.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {feedItems.map((video) => (
              <article
                key={video.videoId}
                className="group snap-card-interactive overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => onOpenInspector(video.videoId)}
                  aria-label={`Inspect ${video.title}`}
                  className="relative aspect-video w-full overflow-hidden bg-black/50 text-left cursor-pointer"
                >
                  <img
                    src={video.thumbnailUrl}
                    alt={video.title}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  {video.isLive && (
                    <span className="absolute left-2.5 top-2.5 rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">
                      LIVE
                    </span>
                  )}
                  {video.lengthText && (
                    <span className="absolute bottom-2 right-2 rounded-md bg-black/85 px-1.5 py-0.5 text-[10px] font-mono font-bold text-white tabular-nums">
                      {video.lengthText}
                    </span>
                  )}
                </button>
                <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                  <div>
                    <button
                      type="button"
                      data-no-translate="true"
                      onClick={() => onOpenInspector(video.videoId)}
                      className="text-left text-xs font-bold text-[var(--text)] line-clamp-2 hover:text-[var(--accent2)] cursor-pointer"
                    >
                      {video.title}
                    </button>
                    <div data-no-translate="true" className="mt-1 text-xs text-[var(--muted)] truncate">
                      {video.channelName}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--line)] text-xs text-[var(--muted)]">
                    <span className="truncate">
                      {video.viewCountText || video.publishedText || 'YouTube'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={`/api/thumbnail/download?videoId=${encodeURIComponent(video.videoId)}&variant=hqdefault`}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold text-[var(--text)] hover:bg-[var(--panel-hover)] hover:text-[var(--accent2)]"
                      >
                        <Download className="h-3 w-3" />
                        Thumb
                      </a>
                      <button
                        type="button"
                        onClick={() => onOpenInspector(video.videoId)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold text-[var(--accent2)] hover:bg-[var(--accent-soft)] cursor-pointer"
                      >
                        <Eye className="h-3 w-3" />
                        Inspect
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <AdSlot placement="discover-bottom" />
    </div>
  );
}

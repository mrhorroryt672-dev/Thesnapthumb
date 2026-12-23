import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Monitor,
  Play,
  SkipForward,
} from 'lucide-react';

export interface PlayerQueueItem {
  videoId: string;
  title: string;
  authorName?: string;
  thumbnailUrl?: string;
  durationText?: string;
}

interface InSiteVideoPlayerProps {
  videoId: string;
  title: string;
  authorName?: string;
  startSeconds?: number;
  initialQueue?: PlayerQueueItem[];
  theaterMode?: boolean;
  onToggleTheater?: () => void;
  onSelectVideo: (videoId: string) => void;
}

export function InSiteVideoPlayer({
  videoId,
  title,
  authorName,
  startSeconds = 0,
  initialQueue = [],
  theaterMode = false,
  onToggleTheater,
  onSelectVideo,
}: InSiteVideoPlayerProps) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isExpandedFallback, setIsExpandedFallback] = useState(false);
  const [fetchedRelated, setFetchedRelated] = useState<PlayerQueueItem[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);

  const isFullscreen = isNativeFullscreen || isExpandedFallback;

  useEffect(() => {
    const onFsChange = () => {
      const active = document.fullscreenElement === shellRef.current;
      setIsNativeFullscreen(active);
      if (!active) {
        setIsExpandedFallback(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!isExpandedFallback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsExpandedFallback(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isExpandedFallback]);

  // Ensure an Up Next queue always exists even when user opened a single direct URL
  const otherInitialCount = useMemo(
    () => initialQueue.filter((item) => item.videoId && item.videoId !== videoId).length,
    [initialQueue, videoId],
  );

  useEffect(() => {
    if (otherInitialCount >= 3 || !title) return;
    let cancelled = false;
    setLoadingQueue(true);
    const searchSeed = `${authorName ? `${authorName} ` : ''}${title}`
      .replace(/[|#[\]()]/g, ' ')
      .trim()
      .slice(0, 60);

    fetch(`/api/yt/search?q=${encodeURIComponent(searchSeed || 'gaming highlights')}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.items)) return;
        const mapped: PlayerQueueItem[] = data.items
          .filter(
            (x: { videoId?: string }) =>
              typeof x?.videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(x.videoId),
          )
          .map((x: {
            videoId: string;
            title?: string;
            channelName?: string;
            thumbnailUrl?: string;
            lengthText?: string;
          }) => ({
            videoId: x.videoId,
            title: x.title || x.videoId,
            authorName: x.channelName || '',
            thumbnailUrl: x.thumbnailUrl,
            durationText: x.lengthText || '',
          }));
        setFetchedRelated(mapped);
      })
      .catch(() => {
        // Queue stays empty or uses initialQueue silently
      })
      .finally(() => {
        if (!cancelled) setLoadingQueue(false);
      });

    return () => {
      cancelled = true;
    };
  }, [videoId, title, authorName, otherInitialCount]);

  const queue = useMemo(() => {
    const map = new Map<string, PlayerQueueItem>();
    map.set(videoId, {
      videoId,
      title,
      authorName,
      thumbnailUrl: `/api/thumbnail/download?videoId=${encodeURIComponent(videoId)}&variant=hqdefault&inline=1`,
    });
    for (const item of [...initialQueue, ...fetchedRelated]) {
      if (!item.videoId || !/^[a-zA-Z0-9_-]{11}$/.test(item.videoId)) continue;
      if (!map.has(item.videoId)) {
        map.set(item.videoId, {
          ...item,
          thumbnailUrl:
            item.thumbnailUrl ||
            `/api/thumbnail/download?videoId=${encodeURIComponent(item.videoId)}&variant=hqdefault&inline=1`,
        });
      }
    }
    return Array.from(map.values());
  }, [videoId, title, authorName, initialQueue, fetchedRelated]);

  const currentIdx = Math.max(
    0,
    queue.findIndex((item) => item.videoId === videoId),
  );
  const prevItem = currentIdx > 0 ? queue[currentIdx - 1] : null;
  const nextItem =
    queue.length > 1 ? queue[(currentIdx + 1) % queue.length] : null;
  const upNextList = queue.filter((item) => item.videoId !== videoId).slice(0, 8);

  const toggleFullscreen16x9 = async () => {
    if (isFullscreen) {
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      setIsNativeFullscreen(false);
      setIsExpandedFallback(false);
      return;
    }

    const node = shellRef.current;
    if (node && typeof node.requestFullscreen === 'function') {
      try {
        await node.requestFullscreen();
        setIsNativeFullscreen(true);
        return;
      } catch {
        // Sandboxed preview fallback
      }
    }
    setIsExpandedFallback(true);
  };

  const embedSrc = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
    videoId,
  )}?autoplay=1&rel=0&modestbranding=1&playsinline=1${
    startSeconds > 0 ? `&start=${startSeconds}` : ''
  }`;

  return (
    <div className="space-y-3">
      {/* 16:9 Fullscreen-capable Shell */}
      <div
        ref={shellRef}
        className={
          isExpandedFallback && !isNativeFullscreen
            ? 'fixed inset-0 z-50 flex flex-col items-center justify-center bg-black p-2 sm:p-4'
            : isNativeFullscreen
              ? 'flex h-screen w-screen flex-col items-center justify-center bg-black p-2 sm:p-4'
              : 'w-full'
        }
      >
        <div
          className={
            isFullscreen
              ? 'relative w-full max-w-[min(100vw,calc((100vh-84px)*16/9))] aspect-video overflow-hidden rounded-xl border border-white/15 bg-black shadow-2xl'
              : 'relative aspect-video w-full overflow-hidden rounded-xl border border-[var(--line)] bg-black'
          }
        >
          <iframe
            key={`${videoId}-${startSeconds}`}
            src={embedSrc}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
            allowFullScreen
            className="h-full w-full"
          />
        </div>

        {/* Fullscreen 16:9 Overlay Control Bar (stays visible inside fullscreen so user can switch Next Video directly) */}
        {isFullscreen && (
          <div className="mt-2.5 flex w-full max-w-[min(100vw,calc((100vh-84px)*16/9))] flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#10161e]/95 px-3 py-2 text-xs text-white backdrop-blur">
            <div className="min-w-0 flex-1">
              <div className="truncate font-bold">{title}</div>
              {authorName && (
                <div className="truncate text-[11px] text-white/65">{authorName}</div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={!prevItem}
                onClick={() => prevItem && onSelectVideo(prevItem.videoId)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 font-semibold hover:bg-white/20 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={!nextItem}
                onClick={() => nextItem && onSelectVideo(nextItem.videoId)}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 font-bold text-white hover:bg-[var(--accent2)] disabled:opacity-40 cursor-pointer"
              >
                Next Video
                <SkipForward className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen16x9()}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 font-semibold hover:bg-white/20 cursor-pointer"
              >
                <Minimize className="h-3.5 w-3.5" />
                Exit 16:9
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Inline Player Controls Row */}
      <div className="snap-card-inner p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {onToggleTheater && (
            <button
              type="button"
              onClick={onToggleTheater}
              className={`snap-secondary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer ${
                theaterMode ? 'border-[var(--accent-border)] text-[var(--accent2)]' : ''
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              {theaterMode ? 'Standard View' : '16:9 Wide'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void toggleFullscreen16x9()}
            className="snap-secondary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 border-[var(--accent-border)] text-[var(--accent2)] cursor-pointer"
          >
            <Maximize className="h-3.5 w-3.5" />
            16:9 Fullscreen
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!prevItem}
            onClick={() => prevItem && onSelectVideo(prevItem.videoId)}
            className="snap-secondary-btn px-2.5 py-1.5 text-xs inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </button>
          <button
            type="button"
            disabled={!nextItem}
            onClick={() => nextItem && onSelectVideo(nextItem.videoId)}
            title={nextItem ? `Next: ${nextItem.title}` : 'Loading next video...'}
            className="snap-primary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <span>Next Video</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Up Next Video Strip */}
      {(upNextList.length > 0 || loadingQueue) && (
        <div className="snap-card-inner p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[var(--text)] inline-flex items-center gap-1.5">
              <Play className="h-3.5 w-3.5 text-[var(--accent2)]" />
              Up Next in 16:9 Player
            </span>
            <span className="text-[11px] text-[var(--muted)]">
              {loadingQueue ? 'Finding related videos...' : `${upNextList.length} videos queued`}
            </span>
          </div>

          {upNextList.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {upNextList.slice(0, 4).map((item, idx) => (
                <button
                  key={item.videoId}
                  type="button"
                  onClick={() => onSelectVideo(item.videoId)}
                  className="flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-2 text-left hover:border-[var(--accent-border)] transition-colors cursor-pointer group"
                >
                  <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-black/50">
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[9px] font-mono font-bold text-white">
                      {idx === 0 ? 'NEXT' : `#${idx + 1}`}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 text-xs font-semibold text-[var(--text)] group-hover:text-[var(--accent2)]">
                      {item.title}
                    </div>
                    {item.authorName && (
                      <div className="truncate text-[11px] text-[var(--muted)] mt-0.5">
                        {item.authorName}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

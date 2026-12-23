import { useEffect, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  Bookmark,
  Bot,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Image as ImageIcon,
  Play,
  Share2,
  Tag,
  X,
} from 'lucide-react';
import type { HiddenVideoDetails, ThumbnailVariant, ToolsSubTab, HandoffImageAsset } from '../types';
import { formatBytes, triggerBlobDownload } from '../utils/media';
import { sanitizeSafeExternalHref } from '../utils/urlSafety';

interface VideoInspectorModalProps {
  videoId: string | null;
  isAuthenticated: boolean;
  onClose: () => void;
  onRequireAuth: () => void;
  onSaveToVault: (payload: {
    videoId: string;
    title: string;
    authorName: string;
    resolution: string;
    notes: string;
  }) => Promise<void>;
  onRecordActivity: (payload: {
    toolName: string;
    summary: string;
    inputBytes: number;
    outputBytes: number;
    itemCount: number;
  }) => void;
  onHandoffToTool: (toolTab: ToolsSubTab, asset: HandoffImageAsset) => void;
  onAnalyzeAsset: (asset: HandoffImageAsset) => void;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return 'Live / Unknown';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VideoInspectorModal({
  videoId,
  isAuthenticated,
  onClose,
  onRequireAuth,
  onSaveToVault,
  onRecordActivity,
  onHandoffToTool,
  onAnalyzeAsset,
}: VideoInspectorModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<HiddenVideoDetails | null>(null);
  const [selectedKey, setSelectedKey] = useState('maxresdefault');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [mediaMode, setMediaMode] = useState<'thumbnail' | 'player'>('thumbnail');
  const [startAtInput, setStartAtInput] = useState('');

  useEffect(() => {
    if (!videoId) {
      setDetails(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSavedMsg(null);
    setMediaMode('thumbnail');
    setStartAtInput('');

    fetch(`/api/yt/details?videoId=${encodeURIComponent(videoId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to inspect video.');
        return data as HiddenVideoDetails;
      })
      .then((data) => {
        if (cancelled) return;
        setDetails(data);
        const firstAvail = data.variants.find((v) => v.available) ?? data.variants[0];
        if (firstAvail) setSelectedKey(firstAvail.key);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load hidden video metadata.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [videoId]);

  useEffect(() => {
    if (!videoId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [videoId, onClose]);

  if (!videoId) return null;

  const activeVariant: ThumbnailVariant | undefined =
    details?.variants.find((v) => v.key === selectedKey) ??
    details?.variants.find((v) => v.available) ??
    details?.variants[0];

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const buildDetailsText = (d: HiddenVideoDetails) => {
    return [
      `SnapThumb Video & Hidden Metadata Report`,
      `========================================`,
      `Title: ${d.title}`,
      `Video ID: ${d.videoId}`,
      `Watch URL: ${d.canonicalUrl}`,
      `Channel: ${d.channelName}`,
      `Channel ID: ${d.channelId || 'N/A'}`,
      `Channel URL: ${d.channelUrl}`,
      `Category: ${d.category}`,
      `Publish Date: ${d.publishDate || 'N/A'}`,
      `Duration: ${formatDuration(d.lengthSeconds)}`,
      `Views: ${Number(d.viewCount || 0).toLocaleString()}`,
      `Live Stream: ${d.isLiveNow ? 'Live Now' : d.isLiveContent ? 'Recorded Live' : 'Standard Video'}`,
      `Family Safe: ${d.isFamilySafe ? 'Yes' : 'Restricted'}`,
      ``,
      `Hidden Tags (${d.keywords.length}):`,
      d.keywords.length > 0 ? d.keywords.join(', ') : 'No tags declared',
      ``,
      `Description:`,
      d.shortDescription || '(Empty)',
      ``,
      `Available Thumbnails:`,
      ...d.variants.map(
        (v) =>
          `- ${v.label}: ${v.available ? v.directUrl : 'Unavailable'}${v.sizeBytes > 0 ? ` (${formatBytes(v.sizeBytes)})` : ''}`,
      ),
    ].join('\n');
  };

  const handleDownloadThumb = async (variant: ThumbnailVariant) => {
    if (!details) return;
    const res = await fetch(variant.proxyUrl);
    if (!res.ok) return;
    const blob = await res.blob();
    triggerBlobDownload(blob, `snapthumb-${details.videoId}-${variant.key}.jpg`);
    onRecordActivity({
      toolName: 'hidden_inspector',
      summary: `Downloaded ${variant.width}x${variant.height} from ${details.videoId}`,
      inputBytes: blob.size,
      outputBytes: blob.size,
      itemCount: 1,
    });
  };

  const handleDownloadFullBundleZip = async () => {
    if (!details) return;
    setZipping(true);
    try {
      const zip = new JSZip();
      let totalBytes = 0;
      const available = details.variants.filter((v) => v.available);

      for (const v of available) {
        const res = await fetch(v.proxyUrl);
        if (res.ok) {
          const blob = await res.blob();
          totalBytes += blob.size;
          zip.file(`thumbnails/${details.videoId}-${v.key}-${v.width}x${v.height}.jpg`, blob);
        }
      }

      zip.file('hidden-details.txt', buildDetailsText(details));
      zip.file('hidden-details.json', JSON.stringify(details, null, 2));

      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      triggerBlobDownload(zipBlob, `snapthumb-${details.videoId}-complete-pack.zip`);
      onRecordActivity({
        toolName: 'hidden_inspector',
        summary: `Exported complete ZIP pack + hidden details for ${details.videoId}`,
        inputBytes: totalBytes,
        outputBytes: zipBlob.size,
        itemCount: available.length + 2,
      });
    } finally {
      setZipping(false);
    }
  };

  const handleDownloadJson = () => {
    if (!details) return;
    const blob = new Blob([JSON.stringify(details, null, 2)], { type: 'application/json' });
    triggerBlobDownload(blob, `snapthumb-${details.videoId}-details.json`);
  };

  const handleDownloadTxt = () => {
    if (!details) return;
    const blob = new Blob([buildDetailsText(details)], { type: 'text/plain;charset=utf-8' });
    triggerBlobDownload(blob, `snapthumb-${details.videoId}-details.txt`);
  };

  const handleSave = async () => {
    if (!details || !activeVariant) return;
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setSaving(true);
    try {
      await onSaveToVault({
        videoId: details.videoId,
        title: details.title,
        authorName: details.channelName,
        resolution: activeVariant.key,
        notes: details.keywords.slice(0, 6).join(', '),
      });
      setSavedMsg('Saved to Cloud Library!');
    } finally {
      setSaving(false);
    }
  };

  const handleSendToEditor = async (toolTab: ToolsSubTab) => {
    if (!details || !activeVariant) return;
    const res = await fetch(activeVariant.proxyUrl);
    if (!res.ok) return;
    const blob = await res.blob();
    const file = new File([blob], `${details.videoId}-${activeVariant.key}.jpg`, {
      type: 'image/jpeg',
    });
    const url = URL.createObjectURL(file);
    onClose();
    onHandoffToTool(toolTab, { name: file.name, url, file });
  };

  const handleAnalyzeWithAi = async () => {
    if (!details || !activeVariant) return;
    const res = await fetch(activeVariant.proxyUrl);
    if (!res.ok) return;
    const blob = await res.blob();
    const file = new File([blob], `${details.videoId}-${activeVariant.key}.jpg`, {
      type: 'image/jpeg',
    });
    const url = URL.createObjectURL(file);
    onClose();
    onAnalyzeAsset({ name: details.title || file.name, url, file });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Video thumbnail and hidden details inspector"
      className="snap-backdrop-enter fixed inset-0 z-50 flex h-[100dvh] items-center justify-center overflow-hidden bg-black/75 backdrop-blur-sm p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        className="snap-modal-enter flex w-full max-w-4xl max-h-full sm:max-h-[92dvh] flex-col overflow-hidden rounded-2xl border border-[var(--line-strong)] bg-[var(--panel)] shadow-[var(--shadow-elevated)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 flex items-start justify-between gap-3 border-b border-[var(--line)] bg-[var(--panel)] px-4 sm:px-6 py-3.5 sm:py-4">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[var(--accent2)]">
              Video Player &amp; Thumbnail Inspector
            </div>
            <h2 className="mt-0.5 font-display text-base sm:text-xl font-bold text-[var(--text)] leading-snug break-words [overflow-wrap:anywhere] line-clamp-2 sm:line-clamp-none">
              {loading ? `Loading details for ${videoId}...` : details?.title || videoId}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="snap-secondary-btn grid h-9 w-9 sm:h-10 sm:w-10 place-items-center shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 sm:py-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-5">
          {loading && (
            <div className="py-16 text-center text-sm text-[var(--muted)]">
              Fetching HD thumbnails, tags, channel ID, and hidden video details...
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs font-medium text-rose-600 dark:text-rose-300 break-words">
              {error}
            </div>
          )}

          {details && activeVariant && !loading && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 min-w-0 space-y-3">
                  <div className="inline-flex max-w-full rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
                    <button
                      type="button"
                      onClick={() => setMediaMode('thumbnail')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 sm:px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                        mediaMode === 'thumbnail'
                          ? 'bg-[var(--accent)] text-white shadow-sm'
                          : 'text-[var(--muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                      Thumbnail
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaMode('player')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 sm:px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                        mediaMode === 'player'
                          ? 'bg-[var(--accent)] text-white shadow-sm'
                          : 'text-[var(--muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      <Play className="h-3.5 w-3.5 shrink-0" />
                      Play Video Here
                    </button>
                  </div>

                  <div className="aspect-video w-full max-w-full overflow-hidden rounded-xl border border-[var(--line)] bg-black/50">
                    {mediaMode === 'player' ? (
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${details.videoId}?rel=0&modestbranding=1${(() => {
                          const t = startAtInput.trim();
                          if (!t) return '';
                          const sec = /^\d+$/.test(t)
                            ? Number(t)
                            : t
                                .split(':')
                                .map(Number)
                                .reduce((acc, n) => (Number.isFinite(n) ? acc * 60 + n : 0), 0);
                          return sec > 0 ? `&start=${sec}` : '';
                        })()}`}
                        title={details.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                        className="h-full w-full"
                      />
                    ) : (
                      <img
                        src={`${activeVariant.proxyUrl}&inline=1`}
                        alt={details.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-contain"
                      />
                    )}
                  </div>

                  {mediaMode === 'player' && (
                    <div className="snap-card-inner p-2.5 flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-[var(--muted)]">Start at:</span>
                        <input
                          type="text"
                          value={startAtInput}
                          onChange={(e) => setStartAtInput(e.target.value)}
                          placeholder="0:45"
                          className="snap-input w-20 px-2.5 py-1 text-sm sm:text-xs font-mono"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                        <button
                          type="button"
                          onClick={() => {
                            const t = startAtInput.trim();
                            const sec = /^\d+$/.test(t)
                              ? Number(t)
                              : t
                                  .split(':')
                                  .map(Number)
                                  .reduce((acc, n) => (Number.isFinite(n) ? acc * 60 + n : 0), 0);
                            void handleCopy(
                              'ts-share',
                              `https://youtu.be/${details.videoId}${sec > 0 ? `?t=${sec}` : ''}`,
                            );
                          }}
                          className="snap-secondary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedField === 'ts-share' ? (
                            <Check className="h-3 w-3 text-[var(--green)]" />
                          ) : (
                            <Share2 className="h-3 w-3 text-[var(--accent2)]" />
                          )}
                          {copiedField === 'ts-share' ? 'Copied Link' : 'Share Link'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const t = startAtInput.trim();
                            const sec = /^\d+$/.test(t)
                              ? Number(t)
                              : t
                                  .split(':')
                                  .map(Number)
                                  .reduce((acc, n) => (Number.isFinite(n) ? acc * 60 + n : 0), 0);
                            void handleCopy(
                              'embed',
                              `<iframe width="560" height="315" src="https://www.youtube-nocookie.com/embed/${details.videoId}${sec > 0 ? `?start=${sec}` : ''}" title="${details.title.replace(/"/g, '&quot;')}" frameborder="0" allowfullscreen></iframe>`,
                            );
                          }}
                          className="snap-secondary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedField === 'embed' ? (
                            <Check className="h-3 w-3 text-[var(--green)]" />
                          ) : (
                            <Code2 className="h-3 w-3" />
                          )}
                          {copiedField === 'embed' ? 'Copied Embed' : 'Embed'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDownloadThumb(activeVariant)}
                        className="snap-primary-btn min-h-[40px] max-w-full px-3.5 sm:px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5 shrink-0" />
                        <span>Download {activeVariant.width}×{activeVariant.height}</span>
                      </button>
                      <button
                        type="button"
                        disabled={zipping}
                        onClick={() => void handleDownloadFullBundleZip()}
                        className="snap-secondary-btn min-h-[40px] max-w-full px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Archive className="h-3.5 w-3.5 text-[var(--accent2)] shrink-0" />
                        <span>{zipping ? 'Bundling...' : 'All Sizes + Details (.zip)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadTxt}
                        className="snap-secondary-btn min-h-[40px] px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        .txt
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadJson}
                        className="snap-secondary-btn min-h-[40px] px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileJson className="h-3.5 w-3.5 shrink-0" />
                        JSON
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSave()}
                        className="snap-secondary-btn min-h-[36px] px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Bookmark className="h-3.5 w-3.5 text-[var(--accent2)] shrink-0" />
                        {saving ? 'Saving...' : isAuthenticated ? 'Save to Library' : 'Sign in to Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleAnalyzeWithAi()}
                        className="snap-secondary-btn min-h-[36px] px-3 py-1.5 text-xs inline-flex items-center gap-1.5 border-[var(--accent2)]/50 text-[var(--accent2)] cursor-pointer"
                      >
                        <Bot className="h-3.5 w-3.5 shrink-0" />
                        Ask Bot
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSendToEditor('compress')}
                        className="snap-secondary-btn min-h-[36px] px-3 py-1.5 text-xs cursor-pointer"
                      >
                        Compress
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSendToEditor('resize')}
                        className="snap-secondary-btn min-h-[36px] px-3 py-1.5 text-xs cursor-pointer"
                      >
                        Resize W×H
                      </button>
                      <a
                        href={sanitizeSafeExternalHref(details.canonicalUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="snap-secondary-btn min-h-[36px] px-3 py-1.5 text-xs inline-flex items-center gap-1 sm:ml-auto"
                      >
                        Watch <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </div>
                  </div>
                  {savedMsg && <p className="text-xs font-bold text-[var(--green)]">{savedMsg}</p>}
                </div>

                <div className="lg:col-span-5 min-w-0 space-y-4">
                  {/* Hidden Facts Grid */}
                  <div className="snap-card-inner p-4 space-y-2.5 text-xs min-w-0">
                    <div className="font-bold text-[var(--text)]">Hidden Video Metadata</div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--muted)]">Channel</div>
                        <a
                          href={sanitizeSafeExternalHref(details.channelUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[var(--accent2)] hover:underline truncate block"
                        >
                          {details.channelName}
                        </a>
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--muted)]">Category</div>
                        <div className="font-semibold text-[var(--text)] break-words">
                          {details.category}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--muted)]">Views</div>
                        <div className="font-mono tabular-nums font-semibold text-[var(--text)] break-words">
                          {Number(details.viewCount || 0).toLocaleString()}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--muted)]">Duration</div>
                        <div className="font-mono tabular-nums font-semibold text-[var(--text)]">
                          {formatDuration(details.lengthSeconds)}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--muted)]">Publish Date</div>
                        <div className="font-mono text-[var(--text)] break-words">
                          {details.publishDate || 'N/A'}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--muted)]">Channel ID</div>
                        <div className="font-mono text-xs text-[var(--text)] truncate">
                          {details.channelId || 'N/A'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Variant Switcher */}
                  <div className="snap-card-inner p-3.5 space-y-1.5 min-w-0">
                    <div className="text-xs font-bold text-[var(--text)] mb-1">
                      Thumbnail Resolutions
                    </div>
                    {details.variants.map((v) => (
                      <button
                        key={v.key}
                        type="button"
                        onClick={() => setSelectedKey(v.key)}
                        className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-lg px-2.5 py-2 sm:py-1.5 text-xs transition-colors cursor-pointer ${
                          v.key === activeVariant.key
                            ? 'bg-[var(--accent)]/20 text-[var(--text)] font-bold'
                            : 'text-[var(--muted)] hover:text-[var(--text)]'
                        }`}
                      >
                        <span className="truncate text-left">{v.label}</span>
                        <span className="font-mono tabular-nums shrink-0">
                          {v.available
                            ? v.sizeBytes > 0
                              ? formatBytes(v.sizeBytes)
                              : 'Ready'
                            : 'Unavailable'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Hidden Tags / Keywords */}
              <div className="snap-card-inner p-4 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text)]">
                    <Tag className="h-3.5 w-3.5 text-[var(--accent2)] shrink-0" />
                    Hidden YouTube Video Tags ({details.keywords.length})
                  </div>
                  {details.keywords.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleCopy('tags', details.keywords.join(', '))}
                      className="snap-secondary-btn px-3 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedField === 'tags' ? (
                        <Check className="h-3 w-3 text-[var(--green)]" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedField === 'tags' ? 'Copied' : 'Copy Tags'}
                    </button>
                  )}
                </div>
                {details.keywords.length === 0 ? (
                  <p className="text-xs text-[var(--muted)]">
                    This video has no public metadata tags attached.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {details.keywords.map((tag, i) => (
                      <span
                        key={`${tag}-${i}`}
                        className="max-w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-xs text-[var(--text)] break-words [overflow-wrap:anywhere]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Full Description */}
              <div className="snap-card-inner p-4 space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text)]">Video Description</span>
                  <button
                    type="button"
                    onClick={() => void handleCopy('desc', details.shortDescription)}
                    className="snap-secondary-btn px-3 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedField === 'desc' ? (
                      <Check className="h-3 w-3 text-[var(--green)]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedField === 'desc' ? 'Copied' : 'Copy Description'}
                  </button>
                </div>
                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-xs font-sans text-[var(--muted)] leading-relaxed">
                  {details.shortDescription || 'No description provided.'}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

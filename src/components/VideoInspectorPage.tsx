import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Bookmark,
  Bot,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Hash,
  Image as ImageIcon,
  Play,
  Share2,
  Tag,
} from 'lucide-react';
import { InSiteVideoPlayer } from './InSiteVideoPlayer';
import { PageHeader } from './PageHeader';
import type {
  HandoffImageAsset,
  HiddenVideoDetails,
  ThumbnailVariant,
  ToolsSubTab,
} from '../types';
import { formatBytes, triggerBlobDownload } from '../utils/media';
import { sanitizeSafeExternalHref } from '../utils/urlSafety';

interface VideoInspectorPageProps {
  videoId: string | null;
  isAuthenticated: boolean;
  onBack: () => void;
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
  onSelectVideo: (videoId: string) => void;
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

function formatPublishDate(raw: string): string {
  if (!raw) return 'Not available';
  const d = new Date(raw);
  if (!Number.isNaN(d.getTime()) && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return raw;
}

function formatViews(details: HiddenVideoDetails): string {
  const num = Number(details.viewCount || 0);
  if (Number.isFinite(num) && num > 0) {
    return num.toLocaleString();
  }
  if (details.viewCountText) return details.viewCountText;
  return 'Not available';
}

export function VideoInspectorPage({
  videoId,
  isAuthenticated,
  onBack,
  onRequireAuth,
  onSaveToVault,
  onRecordActivity,
  onHandoffToTool,
  onAnalyzeAsset,
  onSelectVideo,
}: VideoInspectorPageProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<HiddenVideoDetails | null>(null);
  const [selectedKey, setSelectedKey] = useState('maxresdefault');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [mediaMode, setMediaMode] = useState<'thumbnail' | 'player'>('thumbnail');
  const [theaterMode, setTheaterMode] = useState(false);
  const [startAtInput, setStartAtInput] = useState('');
  const keepPlayerOnSwitchRef = useRef(false);

  useEffect(() => {
    if (!videoId) {
      setDetails(null);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setSavedMsg(null);
    if (keepPlayerOnSwitchRef.current) {
      keepPlayerOnSwitchRef.current = false;
      setMediaMode('player');
    } else {
      setMediaMode('thumbnail');
      setTheaterMode(false);
    }
    setStartAtInput('');

    fetch(`/api/yt/details?videoId=${encodeURIComponent(videoId)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to inspect video.');
        return data as HiddenVideoDetails;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setDetails(data);
        const firstAvail = data.variants.find((v) => v.available) ?? data.variants[0];
        if (firstAvail) setSelectedKey(firstAvail.key);
      })
      .catch((err) => {
        if ((err as Error)?.name === 'AbortError' || controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load video metadata.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [videoId]);

  if (!videoId) {
    return (
      <div className="snap-card p-8 text-center space-y-4">
        <h1 className="font-display text-xl font-bold text-[var(--text)]">
          No video selected to inspect
        </h1>
        <p className="text-sm text-[var(--muted)]">
          Go back to Home or Discover and click Inspect on any video.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="snap-primary-btn px-5 py-2.5 text-xs inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Home
        </button>
      </div>
    );
  }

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

  const buildDetailsText = (d: HiddenVideoDetails) =>
    [
      'SnapThumb Video Inspector Report',
      '================================',
      `Title: ${d.title}`,
      `Video ID: ${d.videoId}`,
      `Watch URL: ${d.canonicalUrl}`,
      `Channel: ${d.channelName}`,
      `Channel ID: ${d.channelId || 'N/A'}`,
      `Channel URL: ${d.channelUrl}`,
      `Category: ${d.category}`,
      `Publish Date: ${formatPublishDate(d.publishDate || d.publishedText)}`,
      `Duration: ${formatDuration(d.lengthSeconds)}`,
      `Views: ${formatViews(d)}`,
      `Live Stream: ${d.isLiveNow ? 'Live Now' : d.isLiveContent ? 'Recorded Live' : 'Standard Video'}`,
      `Family Safe: ${d.isFamilySafe ? 'Yes' : 'Restricted'}`,
      '',
      `Video Tags (${d.keywords.length}):`,
      d.keywords.length > 0 ? d.keywords.join(', ') : 'None published',
      '',
      `Hashtags (${d.hashtags.length}):`,
      d.hashtags.length > 0 ? d.hashtags.map((h) => `#${h}`).join(' ') : 'None found',
      '',
      'Description:',
      d.shortDescription || '(Empty)',
      '',
      'Available Thumbnails:',
      ...d.variants.map(
        (v) =>
          `- ${v.label}: ${v.available ? v.directUrl : 'Unavailable'}${v.sizeBytes > 0 ? ` (${formatBytes(v.sizeBytes)})` : ''}`,
      ),
    ].join('\n');

  const handleDownloadThumb = async (variant: ThumbnailVariant) => {
    if (!details) return;
    setError(null);
    try {
      const res = await fetch(variant.proxyUrl);
      if (!res.ok) throw new Error('Thumbnail resolution could not be downloaded.');
      const blob = await res.blob();
      if (blob.size === 0) throw new Error('Received empty thumbnail file.');
      triggerBlobDownload(blob, `snapthumb-${details.videoId}-${variant.key}.jpg`);
      onRecordActivity({
        toolName: 'hidden_inspector',
        summary: `Downloaded ${variant.width}x${variant.height} from ${details.videoId}`,
        inputBytes: blob.size,
        outputBytes: blob.size,
        itemCount: 1,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleDownloadFullBundleZip = async () => {
    if (!details) return;
    setZipping(true);
    try {
      const { default: JSZip } = await import('jszip');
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

      zip.file('video-details.txt', buildDetailsText(details));
      zip.file('video-details.json', JSON.stringify(details, null, 2));

      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      triggerBlobDownload(zipBlob, `snapthumb-${details.videoId}-complete-pack.zip`);
      onRecordActivity({
        toolName: 'hidden_inspector',
        summary: `Exported complete ZIP pack for ${details.videoId}`,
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
        notes: (details.keywords.length > 0 ? details.keywords : details.hashtags)
          .slice(0, 6)
          .join(', '),
      });
      setSavedMsg('Saved to your Cloud Library!');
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
    onAnalyzeAsset({ name: details.title || file.name, url, file });
  };

  const parseStartSeconds = () => {
    const t = startAtInput.trim();
    if (!t) return 0;
    if (/^\d+$/.test(t)) return Number(t);
    return t
      .split(':')
      .map(Number)
      .reduce((acc, n) => (Number.isFinite(n) ? acc * 60 + n : 0), 0);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="snap-secondary-btn px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        {details && (
          <a
            href={sanitizeSafeExternalHref(details.canonicalUrl)}
            target="_blank"
            rel="noopener noreferrer"
            className="snap-secondary-btn px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            Open on YouTube
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      <PageHeader
        icon={Tag}
        title={loading ? `Inspecting ${videoId}...` : details?.title || `Video ${videoId}`}
        subtitle={
          details
            ? `${details.channelName} · Video ID: ${details.videoId}`
            : 'Full-page thumbnail downloader, metadata viewer, tags & hashtags inspector'
        }
      />

      {loading && !details && (
        <div className="snap-card p-12 text-center space-y-2">
          <div className="mx-auto h-8 w-8 rounded-full border-2 border-[var(--accent2)] border-t-transparent animate-spin" />
          <p className="text-sm text-[var(--muted)]">
            Loading HD thumbnails, views, publish date, tags, and description...
          </p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {details && activeVariant && (
        <div className="space-y-5">
          {/* Top Metrics Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="snap-card p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--muted)]">Views</div>
              <div className="font-mono text-lg font-bold tabular-nums text-[var(--text)] break-words">
                {formatViews(details)}
              </div>
            </div>
            <div className="snap-card p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--muted)]">Published Date</div>
              <div className="font-mono text-sm sm:text-base font-bold text-[var(--text)] break-words">
                {formatPublishDate(details.publishDate || details.publishedText)}
              </div>
            </div>
            <div className="snap-card p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--muted)]">Duration</div>
              <div className="font-mono text-lg font-bold tabular-nums text-[var(--text)]">
                {details.isLiveNow ? 'LIVE NOW' : formatDuration(details.lengthSeconds)}
              </div>
            </div>
            <div className="snap-card p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--muted)]">Tags / Hashtags</div>
              <div className="font-mono text-lg font-bold tabular-nums text-[var(--accent2)]">
                {details.keywords.length > 0
                  ? `${details.keywords.length} tags`
                  : details.hashtags.length > 0
                    ? `${details.hashtags.length} hashtags`
                    : '0 found'}
              </div>
            </div>
          </div>

          {/* Main Workspace Grid */}
          <div className="snap-card p-4 sm:p-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className={`${mediaMode === 'player' && theaterMode ? 'lg:col-span-12' : 'lg:col-span-7'} min-w-0 space-y-3.5`}>
                <div className="inline-flex max-w-full rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
                  <button
                    type="button"
                    onClick={() => setMediaMode('thumbnail')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                      mediaMode === 'thumbnail'
                        ? 'bg-[var(--accent)] text-white shadow-sm'
                        : 'text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                    HD Thumbnail
                  </button>
                  <button
                    type="button"
                    onClick={() => setMediaMode('player')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                      mediaMode === 'player'
                        ? 'bg-[var(--accent)] text-white shadow-sm'
                        : 'text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    <Play className="h-3.5 w-3.5 shrink-0" />
                    Play Video Here
                  </button>
                </div>

                {mediaMode === 'player' ? (
                  <InSiteVideoPlayer
                    videoId={details.videoId}
                    title={details.title}
                    authorName={details.channelName}
                    startSeconds={parseStartSeconds()}
                    theaterMode={theaterMode}
                    onToggleTheater={() => setTheaterMode((v) => !v)}
                    onSelectVideo={(nextId) => {
                      keepPlayerOnSwitchRef.current = true;
                      onSelectVideo(nextId);
                    }}
                  />
                ) : (
                  <div className="aspect-video w-full overflow-hidden rounded-xl border border-[var(--line)] bg-black/50">
                    <img
                      src={`${activeVariant.proxyUrl}&inline=1`}
                      alt={details.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  </div>
                )}

                {mediaMode === 'player' && (
                  <div className="snap-card-inner p-3 flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-[var(--muted)]">Start at:</span>
                      <input
                        type="text"
                        value={startAtInput}
                        onChange={(e) => setStartAtInput(e.target.value)}
                        placeholder="0:45"
                        className="snap-input w-20 px-2.5 py-1 text-xs font-mono"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                      <button
                        type="button"
                        onClick={() => {
                          const sec = parseStartSeconds();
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
                          const sec = parseStartSeconds();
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
                        {copiedField === 'embed' ? 'Copied Embed' : 'Copy Embed'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDownloadThumb(activeVariant)}
                    className="snap-primary-btn min-h-[42px] px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download {activeVariant.width}×{activeVariant.height}
                  </button>
                  <button
                    type="button"
                    disabled={zipping}
                    onClick={() => void handleDownloadFullBundleZip()}
                    className="snap-secondary-btn min-h-[42px] px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Archive className="h-3.5 w-3.5 text-[var(--accent2)]" />
                    {zipping ? 'Bundling...' : 'All Sizes + Details (.zip)'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTxt}
                    className="snap-secondary-btn min-h-[42px] px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    .txt
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="snap-secondary-btn min-h-[42px] px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileJson className="h-3.5 w-3.5" />
                    JSON
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave()}
                    className="snap-secondary-btn min-h-[38px] px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Bookmark className="h-3.5 w-3.5 text-[var(--accent2)]" />
                    {saving ? 'Saving...' : isAuthenticated ? 'Save to Library' : 'Sign in to Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAnalyzeWithAi()}
                    className="snap-secondary-btn min-h-[38px] px-3 py-1.5 text-xs inline-flex items-center gap-1.5 border-[var(--accent-border)] text-[var(--accent2)] cursor-pointer"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    Ask SnapThumb Bot
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendToEditor('compress')}
                    className="snap-secondary-btn min-h-[38px] px-3 py-1.5 text-xs cursor-pointer"
                  >
                    Compress
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendToEditor('resize')}
                    className="snap-secondary-btn min-h-[38px] px-3 py-1.5 text-xs cursor-pointer"
                  >
                    Resize W×H
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendToEditor('safezone')}
                    className="snap-secondary-btn min-h-[38px] px-3 py-1.5 text-xs cursor-pointer"
                  >
                    Safe-Zone
                  </button>
                </div>
                {savedMsg && <p className="text-xs font-bold text-[var(--green)]">{savedMsg}</p>}
              </div>

              <div className={`${mediaMode === 'player' && theaterMode ? 'lg:col-span-12' : 'lg:col-span-5'} min-w-0 space-y-4`}>
                <div className="snap-card-inner p-4 space-y-3 text-xs">
                  <div className="font-bold text-[var(--text)] text-sm">Video Metadata</div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <div className="text-[var(--muted)]">Channel</div>
                      <a
                        data-no-translate="true"
                        href={sanitizeSafeExternalHref(details.channelUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[var(--accent2)] hover:underline truncate block"
                      >
                        {details.channelName}
                      </a>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[var(--muted)]">Category</div>
                      <div className="font-semibold text-[var(--text)] break-words">
                        {details.category || 'YouTube Video'}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[var(--muted)]">Stream Type</div>
                      <div className="font-semibold text-[var(--text)]">
                        {details.isLiveNow
                          ? 'Live Now'
                          : details.isLiveContent
                            ? 'Recorded Stream'
                            : 'Standard Video'}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[var(--muted)]">Family Safe</div>
                      <div className="font-semibold text-[var(--text)]">
                        {details.isFamilySafe ? 'Yes' : 'Restricted'}
                      </div>
                    </div>
                    <div className="col-span-2 min-w-0">
                      <div className="text-[var(--muted)]">Channel ID</div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[var(--text)] truncate">
                          {details.channelId || 'N/A'}
                        </span>
                        {details.channelId && (
                          <button
                            type="button"
                            onClick={() => void handleCopy('cid', details.channelId)}
                            className="text-[var(--accent2)] font-semibold hover:underline shrink-0 cursor-pointer"
                          >
                            {copiedField === 'cid' ? 'Copied' : 'Copy'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="snap-card-inner p-4 space-y-1.5">
                  <div className="text-sm font-bold text-[var(--text)] mb-2">
                    Thumbnail Resolutions
                  </div>
                  {details.variants.map((v) => (
                    <button
                      key={v.key}
                      type="button"
                      onClick={() => setSelectedKey(v.key)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs transition-colors cursor-pointer ${
                        v.key === activeVariant.key
                          ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text)] font-bold'
                          : 'border border-transparent text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text)]'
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
          </div>

          {/* Hidden Video Tags Section */}
          <div className="snap-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                <Tag className="h-4 w-4 text-[var(--accent2)]" />
                Video Tags ({details.keywords.length})
              </h2>
              {details.keywords.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCopy('tags', details.keywords.join(', '))}
                  className="snap-secondary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedField === 'tags' ? (
                    <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedField === 'tags' ? 'Copied' : 'Copy All Tags'}
                </button>
              )}
            </div>
            {details.keywords.length > 0 ? (
              <div data-no-translate="true" className="flex flex-wrap gap-1.5">
                {details.keywords.map((tag, i) => (
                  <span
                    key={`${tag}-${i}`}
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel2)] px-2.5 py-1 text-xs text-[var(--text)] break-words"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                YouTube did not expose hidden metadata tags for this video (many newer videos and livestreams only declare public hashtags).
              </p>
            )}
          </div>

          {/* Hashtags Section */}
          {details.hashtags.length > 0 && (
            <div className="snap-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="inline-flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                  <Hash className="h-4 w-4 text-[var(--accent2)]" />
                  Public Hashtags ({details.hashtags.length})
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      'hashtags',
                      details.hashtags.map((h) => `#${h}`).join(' '),
                    )
                  }
                  className="snap-secondary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedField === 'hashtags' ? (
                    <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedField === 'hashtags' ? 'Copied' : 'Copy Hashtags'}
                </button>
              </div>
              <div data-no-translate="true" className="flex flex-wrap gap-1.5">
                {details.hashtags.map((h) => (
                  <span
                    key={h}
                    className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--accent2)]"
                  >
                    #{h}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Description Section */}
          <div className="snap-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--text)]">Video Description</h2>
              {details.shortDescription && (
                <button
                  type="button"
                  onClick={() => void handleCopy('desc', details.shortDescription)}
                  className="snap-secondary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedField === 'desc' ? (
                    <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedField === 'desc' ? 'Copied' : 'Copy Description'}
                </button>
              )}
            </div>
            <pre
              data-no-translate="true"
              className="max-h-80 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs sm:text-sm text-[var(--muted)] leading-relaxed"
            >
              {details.shortDescription || 'No description available for this video.'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

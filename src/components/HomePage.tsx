import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Bookmark,
  Bot,
  Check,
  ClipboardPaste,
  Clock,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Gauge,
  Hash,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Minimize2,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  Search,
  Share2,
  Target,
  X,
} from 'lucide-react';
import {
  DEFAULT_SITE_LANGUAGE,
  SITE_COPY,
  type SiteLanguage,
} from '../config/i18n';
import { AdSlot } from './AdSlot';
import { InSiteVideoPlayer } from './InSiteVideoPlayer';
import { RealTimeWatch3D } from './RealTimeWatch3D';
import { ReviewsSection } from './ReviewsSection';
import type {
  HandoffImageAsset,
  InspectedThumbnail,
  LiveFeedVideo,
  LookupHistoryRow,
  PageId,
  ThumbnailVariant,
  ToolsSubTab,
} from '../types';
import { getCachedFeed, setCachedFeed } from '../lib/feedCache';
import { formatBytes, triggerBlobDownload } from '../utils/media';
import { extractYouTubeVideoId } from '../utils/youtube';

interface HomePageProps {
  initialInspectUrl?: string | null;
  onClearInitialInspect?: () => void;
  isAuthenticated: boolean;
  onRequireAuth: () => void;
  onSaveToVault: (payload: {
    videoId: string;
    title: string;
    authorName: string;
    resolution: string;
    notes: string;
  }) => Promise<void>;
  onRecordLookup: (payload: {
    videoId: string;
    title: string;
    authorName: string;
  }) => void;
  onRecordActivity: (payload: {
    toolName: string;
    summary: string;
    inputBytes: number;
    outputBytes: number;
    itemCount: number;
  }) => void;
  onHandoffToTool: (toolTab: ToolsSubTab, asset: HandoffImageAsset) => void;
  onAnalyzeAsset: (asset: HandoffImageAsset) => void;
  onNavigatePage: (page: PageId, toolTab?: ToolsSubTab) => void;
  onOpenInspector: (videoId: string) => void;
  displayName?: string;
  avatarUrl?: string | null;
  theme?: 'dark' | 'light';
  language?: SiteLanguage;
  recentLookups?: LookupHistoryRow[];
}

const FEED_CATEGORIES = [
  { id: 'live_gaming', label: 'Live Gaming' },
  { id: 'bgmi_highlights', label: 'BGMI Highlights' },
  { id: 'tech_creators', label: 'Tech & Studio' },
  { id: 'live_all', label: 'All Live Streams' },
  { id: 'thumbnail_tips', label: 'Thumbnail Tips' },
];

function parseTimestampToSeconds(raw: string): number {
  const clean = raw.trim();
  if (!clean) return 0;
  if (/^\d+$/.test(clean)) return Math.max(0, Number(clean));
  const parts = clean.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

export function HomePage({
  initialInspectUrl,
  onClearInitialInspect,
  isAuthenticated,
  onRequireAuth,
  onSaveToVault,
  onRecordLookup,
  onRecordActivity,
  onHandoffToTool,
  onAnalyzeAsset,
  onNavigatePage,
  onOpenInspector,
  displayName,
  avatarUrl,
  theme = 'dark',
  language = DEFAULT_SITE_LANGUAGE,
  recentLookups = [],
}: HomePageProps) {
  const copy = SITE_COPY[language] ?? SITE_COPY.en;
  const [urlInput, setUrlInput] = useState(initialInspectUrl ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InspectedThumbnail | null>(null);
  const [selectedKey, setSelectedKey] = useState<string>('maxresdefault');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savingVault, setSavingVault] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [zippingAll, setZippingAll] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [notes, setNotes] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);
  const [previewMode, setPreviewMode] = useState<'thumbnail' | 'player'>('thumbnail');
  const [theaterMode, setTheaterMode] = useState(false);
  const [startAtInput, setStartAtInput] = useState('');

  const [feedCategory, setFeedCategory] = useState('live_gaming');
  const [feedVideos, setFeedVideos] = useState<LiveFeedVideo[]>(
    () => getCachedFeed('live_gaming') ?? [],
  );
  const [feedLoading, setFeedLoading] = useState(() => !getCachedFeed('live_gaming'));
  const [feedError, setFeedError] = useState<string | null>(null);

  const feedAbortRef = useRef<AbortController | null>(null);
  const inspectAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      feedAbortRef.current?.abort();
      inspectAbortRef.current?.abort();
    };
  }, []);

  const loadLiveFeed = async (category: string, forceRefresh = false) => {
    feedAbortRef.current?.abort();
    if (!forceRefresh) {
      const cached = getCachedFeed(category);
      if (cached) {
        setFeedVideos(cached);
        setFeedLoading(false);
        setFeedError(null);
        return;
      }
    }
    const controller = new AbortController();
    feedAbortRef.current = controller;
    setFeedLoading(true);
    setFeedError(null);
    try {
      const res = await fetch(`/api/yt/feed?category=${encodeURIComponent(category)}`, {
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load live video feed.');
      const items = (data.items ?? []) as LiveFeedVideo[];
      setCachedFeed(category, items);
      setFeedVideos(items);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setFeedError(err instanceof Error ? err.message : 'Unable to fetch live videos right now.');
    } finally {
      if (feedAbortRef.current === controller) {
        setFeedLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadLiveFeed(feedCategory);
  }, [feedCategory]);

  const inspectUrl = async (
    targetUrl?: string,
    opts?: { keepPlayer?: boolean; initialMode?: 'thumbnail' | 'player' },
  ) => {
    const query = (targetUrl ?? urlInput).trim();
    const parsedVideoId = extractYouTubeVideoId(query);
    if (!query || !parsedVideoId) {
      setError('Enter a valid YouTube link (watch, Shorts, youtu.be, live, embed) or 11-character video ID.');
      return;
    }
    if (targetUrl) setUrlInput(targetUrl);
    if (onClearInitialInspect) onClearInitialInspect();

    inspectAbortRef.current?.abort();
    const controller = new AbortController();
    inspectAbortRef.current = controller;

    setLoading(true);
    setError(null);
    setSavedNotice(null);
    setPreviewFailed(false);
    if (opts?.initialMode) {
      setPreviewMode(opts.initialMode);
      setTheaterMode(false);
    } else if (!opts?.keepPlayer) {
      setPreviewMode('thumbnail');
      setTheaterMode(false);
    }
    setStartAtInput('');

    try {
      const res = await fetch(`/api/thumbnail/inspect?url=${encodeURIComponent(parsedVideoId)}`, {
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not inspect this YouTube link.');
      }
      const inspected = data as InspectedThumbnail;
      setResult(inspected);
      const firstAvailable =
        inspected.variants.find((v) => v.available) ?? inspected.variants[0];
      setSelectedKey(firstAvailable?.key ?? 'hqdefault');

      onRecordLookup({
        videoId: inspected.videoId,
        title: inspected.title,
        authorName: inspected.authorName,
      });

      onRecordActivity({
        toolName: 'thumbnail_grabber',
        summary: `Fetched thumbnail variants for ${inspected.videoId}`,
        inputBytes: 0,
        outputBytes: firstAvailable?.sizeBytes ?? 0,
        itemCount: 1,
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Unable to inspect YouTube URL.');
      setResult(null);
    } finally {
      if (inspectAbortRef.current === controller) {
        setLoading(false);
      }
    }
  };

  const inspectUrlRef = useRef(inspectUrl);
  inspectUrlRef.current = inspectUrl;

  useEffect(() => {
    if (initialInspectUrl) {
      setUrlInput(initialInspectUrl);
      void inspectUrlRef.current(initialInspectUrl);
    }
  }, [initialInspectUrl]);

  const activeVariant: ThumbnailVariant | undefined =
    result?.variants.find((v) => v.key === selectedKey) ??
    result?.variants.find((v) => v.available) ??
    result?.variants[0];

  const handlePasteFromClipboard = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (clip) {
        setUrlInput(clip);
        void inspectUrl(clip);
      }
    } catch {
      setError('Clipboard read permission denied. Paste manually with Ctrl+V.');
    }
  };

  const handleDownloadVariant = async (variant: ThumbnailVariant) => {
    if (!result) return;
    setError(null);
    try {
      const res = await fetch(variant.proxyUrl);
      if (!res.ok) throw new Error('Thumbnail variant could not be downloaded.');
      const blob = await res.blob();
      if (blob.size === 0) throw new Error('Received empty thumbnail file.');
      triggerBlobDownload(blob, `snapthumb-${result.videoId}-${variant.key}.jpg`);
      onRecordActivity({
        toolName: 'thumbnail_grabber',
        summary: `Downloaded ${variant.width}x${variant.height} (${result.videoId})`,
        inputBytes: blob.size,
        outputBytes: blob.size,
        itemCount: 1,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleDownloadAllZip = async () => {
    if (!result) return;
    const available = result.variants.filter((v) => v.available);
    if (available.length === 0) return;

    setZippingAll(true);
    setError(null);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      let totalBytes = 0;
      for (const variant of available) {
        const res = await fetch(variant.proxyUrl);
        if (res.ok) {
          const blob = await res.blob();
          totalBytes += blob.size;
          zip.file(
            `snapthumb-${result.videoId}-${variant.key}-${variant.width}x${variant.height}.jpg`,
            blob,
          );
        }
      }
      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      triggerBlobDownload(zipBlob, `snapthumb-${result.videoId}-all.zip`);
      onRecordActivity({
        toolName: 'thumbnail_grabber',
        summary: `Packaged ${available.length} thumbnail sizes for ${result.videoId}`,
        inputBytes: totalBytes,
        outputBytes: zipBlob.size,
        itemCount: available.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build thumbnail ZIP.');
    } finally {
      setZippingAll(false);
    }
  };

  const handleExportPdfCard = async () => {
    if (!result || !activeVariant) return;
    setExportingPdf(true);
    setError(null);
    try {
      const res = await fetch(activeVariant.proxyUrl);
      if (!res.ok) throw new Error('Could not fetch thumbnail image for PDF.');
      const blob = await res.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image for PDF.'));
        reader.readAsDataURL(blob);
      });

      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const margin = 14;
      const contentW = pageW - margin * 2;
      doc.setFillColor(14, 24, 34);
      doc.rect(0, 0, pageW, 24, 'F');
      doc.setTextColor(45, 212, 191);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.text('SnapThumb Creator Sheet', margin, 15);

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      const wrappedTitle = doc.splitTextToSize(result.title || result.videoId, contentW) as string[];
      doc.text(wrappedTitle, margin, 36);

      const metaY = 36 + wrappedTitle.length * 6.5 + 4;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      const metaLine = doc.splitTextToSize(
        `Channel: ${result.authorName || 'Creator'}  |  Video ID: ${result.videoId}  |  ${activeVariant.width}x${activeVariant.height}`,
        contentW,
      ) as string[];
      doc.text(metaLine, margin, metaY);
      const urlY = metaY + metaLine.length * 5 + 2;
      doc.text(`URL: ${result.canonicalUrl}`, margin, urlY, { maxWidth: contentW });

      const maxImgH = doc.internal.pageSize.getHeight() - (urlY + 14) - 14;
      let imgW = contentW;
      let imgH = (imgW * (activeVariant.height || 720)) / (activeVariant.width || 1280);
      if (imgH > maxImgH) {
        imgH = maxImgH;
        imgW = (imgH * (activeVariant.width || 1280)) / (activeVariant.height || 720);
      }
      doc.addImage(dataUrl, 'JPEG', margin + (contentW - imgW) / 2, urlY + 10, imgW, imgH, undefined, 'FAST');

      const pdfBlob = doc.output('blob');
      triggerBlobDownload(pdfBlob, `snapthumb-${result.videoId}.pdf`);
      onRecordActivity({
        toolName: 'pdf_generator',
        summary: `Exported thumbnail sheet PDF (${result.videoId})`,
        inputBytes: blob.size,
        outputBytes: pdfBlob.size,
        itemCount: 1,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setError('Clipboard permission denied.');
    }
  };

  const handleSave = async () => {
    if (!result || !activeVariant) return;
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setSavingVault(true);
    setError(null);
    try {
      await onSaveToVault({
        videoId: result.videoId,
        title: result.title,
        authorName: result.authorName,
        resolution: activeVariant.key,
        notes,
      });
      setSavedNotice('Saved to your Saved Thumbnails page.');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save thumbnail.');
    } finally {
      setSavingVault(false);
    }
  };

  const handleSendToTool = async (toolTab: ToolsSubTab) => {
    if (!result || !activeVariant) return;
    try {
      const res = await fetch(activeVariant.proxyUrl);
      if (!res.ok) throw new Error('Unable to load thumbnail image for editing.');
      const blob = await res.blob();
      const file = new File([blob], `${result.videoId}-${activeVariant.key}.jpg`, {
        type: 'image/jpeg',
      });
      const url = URL.createObjectURL(file);
      onHandoffToTool(toolTab, {
        name: file.name,
        url,
        file,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send thumbnail to editor.');
    }
  };

  const handleSendToAnalyzer = async () => {
    if (!result || !activeVariant) return;
    try {
      const res = await fetch(activeVariant.proxyUrl);
      if (!res.ok) throw new Error('Unable to load thumbnail for Gemini AI analysis.');
      const blob = await res.blob();
      const file = new File([blob], `${result.videoId}-${activeVariant.key}.jpg`, {
        type: 'image/jpeg',
      });
      const url = URL.createObjectURL(file);
      onAnalyzeAsset({
        name: result.title || file.name,
        url,
        file,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send thumbnail to Gemini AI.');
    }
  };

  const startSeconds = parseTimestampToSeconds(startAtInput);
  const timestampShareUrl = result
    ? `https://youtu.be/${result.videoId}${startSeconds > 0 ? `?t=${startSeconds}` : ''}`
    : '';
  const embedHtmlSnippet = result
    ? `<iframe width="560" height="315" src="https://www.youtube-nocookie.com/embed/${result.videoId}${startSeconds > 0 ? `?start=${startSeconds}` : ''}" title="${(result.title || 'YouTube video').replace(/"/g, '&quot;')}" frameborder="0" allowfullscreen></iframe>`
    : '';

  return (
    <div className="space-y-8">
      {/* Primary Focal Hero Workspace: Headline + Input First Above the Fold */}
      <section className="snap-card p-5 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 space-y-4">
            <div className="space-y-2.5">
              <h1 className="font-display text-3xl sm:text-[42px] font-extrabold leading-[1.08] tracking-tight text-[var(--text)]">
                {copy.hero.titleBefore}{' '}
                <span className="text-[var(--accent2)]">{copy.hero.titleHighlight}</span>
              </h1>
              <p className="text-sm sm:text-base font-semibold text-[var(--text-secondary)] leading-relaxed max-w-2xl">
                {copy.hero.subtitle}
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void inspectUrl();
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  id="home-video-url"
                  type="text"
                  aria-label="Paste YouTube video link"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder={copy.hero.inputPlaceholder}
                  autoComplete="off"
                  className="snap-input w-full min-h-[48px] py-3 pl-10 pr-20 text-sm"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {urlInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setUrlInput('');
                        setError(null);
                      }}
                      aria-label="Clear input"
                      title="Clear input"
                      className="grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--panel2)] hover:text-[var(--text)] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePasteFromClipboard()}
                    aria-label="Paste link from clipboard"
                    title="Paste from clipboard"
                    className="grid h-8 w-8 place-items-center rounded-lg text-[var(--accent2)] hover:bg-[var(--accent-soft)] cursor-pointer"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="snap-primary-btn min-h-[48px] px-6 py-3 text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Search className="h-4 w-4" />
                {loading ? copy.hero.fetching : copy.hero.cta}
              </button>
            </form>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300"
              >
                {error}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 flex flex-wrap lg:flex-col items-center lg:items-end justify-between gap-3 pt-4 border-t border-[var(--line)] lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
            <button
              type="button"
              onClick={() => onNavigatePage('settings')}
              title="Customize your name and profile picture in Settings"
              className="inline-flex max-w-full items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel2)] px-3.5 py-2 text-left transition-colors hover:border-[var(--accent-border)] cursor-pointer"
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName || 'Profile avatar'}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-lg object-cover ring-1 ring-[var(--accent-border)] shrink-0"
                />
              ) : (
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--accent)] text-white font-display text-base font-bold shrink-0">
                  {(displayName?.trim() || 'C').slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 font-display text-sm sm:text-base font-bold tracking-tight text-[var(--text)] truncate">
                {copy.hero.greetingPrefix} 👋{' '}
                <span data-no-translate="true">{displayName?.trim() || 'Creator'}</span>
              </div>
            </button>

            <div className="shrink-0">
              <RealTimeWatch3D theme={theme} size="compact" />
            </div>
          </div>
        </div>
      </section>

      {/* Active Thumbnail & Video Inspector Workspace */}
      {result && activeVariant && (
        <section className="snap-card p-5 sm:p-6 space-y-5 snap-page-enter">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
            <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
              <button
                type="button"
                onClick={() => setPreviewMode('thumbnail')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  previewMode === 'thumbnail'
                    ? 'bg-[var(--accent)] text-white shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Thumbnail Preview
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('player')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  previewMode === 'player'
                    ? 'bg-[var(--accent)] text-white shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <Play className="h-3.5 w-3.5" />
                Play Video Here
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-[var(--muted)] font-mono tabular-nums">
              <span>{activeVariant.width}×{activeVariant.height} px</span>
              {activeVariant.sizeBytes > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatBytes(activeVariant.sizeBytes)}</span>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className={`${previewMode === 'player' && theaterMode ? 'lg:col-span-12' : 'lg:col-span-7'} space-y-4`}>
              {previewMode === 'player' ? (
                <InSiteVideoPlayer
                  videoId={result.videoId}
                  title={result.title}
                  authorName={result.authorName}
                  startSeconds={startSeconds}
                  theaterMode={theaterMode}
                  onToggleTheater={() => setTheaterMode((v) => !v)}
                  onSelectVideo={(nextId) => void inspectUrl(nextId, { keepPlayer: true })}
                  initialQueue={[
                    ...feedVideos.map((v) => ({
                      videoId: v.videoId,
                      title: v.title,
                      authorName: v.channelName,
                      thumbnailUrl: v.thumbnailUrl,
                      durationText: v.lengthText,
                    })),
                    ...recentLookups.map((h) => ({
                      videoId: h.videoId,
                      title: h.title,
                      authorName: h.authorName,
                    })),
                  ]}
                />
              ) : (
                <div className="aspect-video w-full overflow-hidden rounded-xl bg-black/60 border border-[var(--line)]">
                  {!previewFailed ? (
                    <img
                      src={`${activeVariant.proxyUrl}&inline=1`}
                      alt={`${result.title} thumbnail`}
                      referrerPolicy="no-referrer"
                      onError={() => setPreviewFailed(true)}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-[var(--muted)]">
                      Preview unavailable for {activeVariant.key}
                    </div>
                  )}
                </div>
              )}

              {previewMode === 'player' && (
                <div className="snap-card-inner p-3 flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-[var(--muted)] whitespace-nowrap">
                      Start at:
                    </span>
                    <input
                      type="text"
                      value={startAtInput}
                      onChange={(e) => setStartAtInput(e.target.value)}
                      placeholder="0:45"
                      className="snap-input w-20 px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                    <button
                      type="button"
                      onClick={() => void handleCopyText('ts-share', timestampShareUrl)}
                      className="snap-secondary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      {copiedKey === 'ts-share' ? (
                        <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                      ) : (
                        <Share2 className="h-3.5 w-3.5 text-[var(--accent2)]" />
                      )}
                      {copiedKey === 'ts-share' ? 'Copied Link' : 'Copy Share Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyText('embed', embedHtmlSnippet)}
                      className="snap-secondary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      {copiedKey === 'embed' ? (
                        <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                      ) : (
                        <Code2 className="h-3.5 w-3.5" />
                      )}
                      {copiedKey === 'embed' ? 'Copied Embed' : 'Copy Embed'}
                    </button>
                  </div>
                </div>
              )}

              {/* Organized 2-Tier Button Placement */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDownloadVariant(activeVariant)}
                    className="snap-primary-btn min-h-[42px] px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download {activeVariant.width}×{activeVariant.height}
                  </button>
                  <button
                    type="button"
                    disabled={zippingAll}
                    onClick={() => void handleDownloadAllZip()}
                    className="snap-secondary-btn min-h-[42px] px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Archive className="h-3.5 w-3.5 text-[var(--accent2)]" />
                    {zippingAll ? 'Zipping...' : 'All Sizes (.zip)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(`img-${activeVariant.key}`, activeVariant.directUrl)}
                    className="snap-secondary-btn min-h-[42px] px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    {copiedKey === `img-${activeVariant.key}` ? (
                      <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === `img-${activeVariant.key}` ? 'Link Copied' : 'Copy Image URL'}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSendToAnalyzer()}
                    className="snap-secondary-btn min-h-[40px] px-2.5 sm:px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 min-w-0 cursor-pointer border-[var(--accent-border)] text-[var(--accent2)]"
                  >
                    <Bot className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Ask SnapThumb Bot</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInspector(result.videoId)}
                    className="snap-secondary-btn min-h-[40px] px-2.5 sm:px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 min-w-0 cursor-pointer border-[var(--accent-border)] text-[var(--accent2)]"
                  >
                    <Eye className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Inspect Full Page</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendToTool('compress')}
                    className="snap-secondary-btn min-h-[40px] px-2.5 sm:px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 min-w-0 cursor-pointer"
                  >
                    <Minimize2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Compress</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendToTool('resize')}
                    className="snap-secondary-btn min-h-[40px] px-2.5 sm:px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 min-w-0 cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Resize W×H</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendToTool('safezone')}
                    className="snap-secondary-btn min-h-[40px] px-2.5 sm:px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 min-w-0 cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Feed Preview</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={() => void handleExportPdfCard()}
                    className="snap-secondary-btn min-h-[40px] px-2.5 sm:px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 min-w-0 cursor-pointer disabled:opacity-50"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{exportingPdf ? 'Exporting...' : 'Export PDF'}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className={`${previewMode === 'player' && theaterMode ? 'lg:col-span-12' : 'lg:col-span-5'} flex flex-col justify-between gap-4`}>
              <div className="space-y-3.5">
                <div>
                  <h2
                    data-no-translate="true"
                    className="text-base sm:text-lg font-bold text-[var(--text)] leading-snug"
                  >
                    {result.title}
                  </h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                    <span data-no-translate="true" className="font-medium text-[var(--text-secondary)]">
                      {result.authorName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{result.videoId}</span>
                    <a
                      href={result.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[var(--accent2)] font-semibold hover:underline ml-auto"
                    >
                      YouTube <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {result.variants.map((variant) => {
                    const active = variant.key === activeVariant.key;
                    return (
                      <div
                        key={variant.key}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                          active
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text)]'
                            : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--muted)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedKey(variant.key);
                            setPreviewFailed(false);
                          }}
                          className="flex-1 min-w-0 text-left cursor-pointer py-0.5"
                        >
                          <div className="font-bold text-[var(--text)] truncate">
                            {variant.label}
                          </div>
                          <div className="text-xs font-mono tabular-nums">
                            {variant.available
                              ? variant.sizeBytes > 0
                                ? formatBytes(variant.sizeBytes)
                                : 'Available'
                              : 'Not generated'}
                          </div>
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={!variant.available}
                            onClick={() => void handleCopyText(variant.key, variant.directUrl)}
                            title="Copy thumbnail URL"
                            className="snap-secondary-btn grid h-8 w-8 place-items-center disabled:opacity-40 cursor-pointer"
                          >
                            {copiedKey === variant.key ? (
                              <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={!variant.available}
                            onClick={() => void handleDownloadVariant(variant)}
                            title="Download JPG"
                            className="snap-secondary-btn grid h-8 w-8 place-items-center disabled:opacity-40 cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-[var(--line)] pt-3.5 space-y-2.5">
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional note (e.g., high contrast, clean face crop)"
                  className="snap-input w-full px-3.5 py-2.5 text-xs"
                />
                <button
                  type="button"
                  disabled={savingVault}
                  onClick={() => void handleSave()}
                  className="snap-secondary-btn w-full min-h-[42px] py-2.5 px-3 text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Bookmark className="h-3.5 w-3.5 text-[var(--accent2)]" />
                  {savingVault
                    ? 'Saving...'
                    : isAuthenticated
                      ? 'Save Thumbnail to Cloud Library'
                      : 'Sign in to Save'}
                </button>
                {savedNotice && (
                  <p className="text-xs font-semibold text-[var(--green)]">{savedNotice}</p>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Clean Single-Elevation Creator Suite Directory */}
      <section id="features" className="snap-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-4">
          <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--text)]">
            {copy.suite.heading}
          </h2>
          <div className="flex items-center gap-4">
            <a
              href="/guide"
              onClick={(e) => {
                e.preventDefault();
                onNavigatePage('guide');
              }}
              className="text-xs sm:text-sm font-semibold text-[var(--muted)] hover:text-[var(--accent2)] whitespace-nowrap"
            >
              Features Guide →
            </a>
            <a
              href="/tools"
              onClick={(e) => {
                e.preventDefault();
                onNavigatePage('tools');
              }}
              className="text-xs sm:text-sm font-bold text-[var(--accent2)] hover:underline whitespace-nowrap"
            >
              {copy.suite.openTools}
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {[
            {
              href: '/',
              icon: Download,
              title: 'HD Thumbnail Downloader',
              onClick: () => document.getElementById('home-video-url')?.focus(),
            },
            {
              href: '/snapthumb-bot',
              icon: Bot,
              title: 'SnapThumb Bot',
              onClick: () => onNavigatePage('bot'),
            },
            {
              href: '/tools/title-synergy',
              icon: Target,
              title: 'SnapThumb Title Synergy',
              onClick: () => onNavigatePage('tools', 'synergy'),
            },
            {
              href: '/bulk-downloader',
              icon: Layers,
              title: 'Bulk Downloader (.ZIP)',
              onClick: () => onNavigatePage('tools', 'bulk'),
            },
            {
              href: '/tools/pdf',
              icon: FileText,
              title: 'Image & Text to PDF',
              onClick: () => onNavigatePage('tools', 'pdf'),
            },
            {
              href: '/tools/zip',
              icon: Archive,
              title: 'File to ZIP Converter',
              onClick: () => onNavigatePage('tools', 'zip'),
            },
            {
              href: '/tools/compress',
              icon: Minimize2,
              title: 'Image Compressor',
              onClick: () => onNavigatePage('tools', 'compress'),
            },
            {
              href: '/tools/size-target',
              icon: Gauge,
              title: 'Under 2 MB / KB Optimizer',
              onClick: () => onNavigatePage('tools', 'filesize'),
            },
            {
              href: '/tools/resize',
              icon: Maximize2,
              title: 'Width × Height Resizer',
              onClick: () => onNavigatePage('tools', 'resize'),
            },
            {
              href: '/tools/qr-code',
              icon: QrCode,
              title: 'QR Code Studio (PNG/SVG)',
              onClick: () => onNavigatePage('tools', 'qrcode'),
            },
            {
              href: '/tools/safe-zone',
              icon: Eye,
              title: 'Feed & Safe-Zone Preview',
              onClick: () => onNavigatePage('tools', 'safezone'),
            },
            {
              href: '/tools/video-id',
              icon: Hash,
              title: 'Video ID Extractor',
              onClick: () => onNavigatePage('tools', 'quickid'),
            },
            {
              href: '/discover',
              icon: Radio,
              title: 'Discover Live Videos',
              onClick: () => onNavigatePage('discover'),
            },
            {
              href: '/saved',
              icon: Bookmark,
              title: 'Saved Library & History',
              onClick: () => onNavigatePage('saved'),
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <a
                key={feat.title}
                href={feat.href}
                onClick={(e) => {
                  e.preventDefault();
                  feat.onClick();
                }}
                className="group rounded-xl border border-transparent px-3 py-2.5 flex items-center gap-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--line)] hover:bg-[var(--panel2)] active:scale-[0.99]"
              >
                <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent2)] transition-transform duration-150 group-hover:scale-105">
                  <Icon className="h-4 w-4" />
                </div>
                <span className="flex-1 text-sm font-extrabold text-[var(--text)] leading-snug group-hover:text-[var(--accent2)] transition-colors truncate">
                  {feat.title}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[var(--muted)] opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent2)] transition-all shrink-0" />
              </a>
            );
          })}
        </div>
      </section>

      <AdSlot placement="home-feed" />

      {/* Recent Activity / Lookups Strip */}
      {recentLookups.length > 0 && (
        <section className="snap-card p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[var(--text)] inline-flex items-center gap-2">
              <Clock className="h-4 w-4 text-[var(--accent2)]" />
              Recent lookups
            </h2>
            <button
              type="button"
              onClick={() => onNavigatePage('history')}
              className="text-xs sm:text-sm font-bold text-[var(--accent2)] hover:underline whitespace-nowrap cursor-pointer"
            >
              Full history →
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {recentLookups.map((item) => (
              <button
                key={`${item.videoId}-${item.lookedUpAt}`}
                type="button"
                onClick={() => void inspectUrl(item.videoId)}
                className="group snap-card-inner p-2.5 flex items-center gap-3 text-left hover:border-[var(--accent-border)] cursor-pointer"
              >
                <img
                  src={`/api/thumbnail/download?videoId=${encodeURIComponent(item.videoId)}&variant=hqdefault&inline=1`}
                  alt={item.title || item.videoId}
                  referrerPolicy="no-referrer"
                  className="h-12 w-20 rounded-lg object-cover bg-black/50 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div
                    data-no-translate="true"
                    className="text-xs font-bold text-[var(--text)] truncate group-hover:text-[var(--accent2)] transition-colors"
                  >
                    {item.title || item.videoId}
                  </div>
                  <div className="mt-0.5 text-xs font-mono text-[var(--muted)] truncate">
                    {item.videoId}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Live & Trending Videos Feed */}
      <section className="snap-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--text)] inline-flex items-center gap-2">
            <Radio className="h-4 w-4 text-rose-500" />
            Live &amp; Trending Videos
          </h2>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadLiveFeed(feedCategory, true)}
              disabled={feedLoading}
              className="snap-secondary-btn px-3 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${feedLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => onNavigatePage('discover')}
              className="text-xs sm:text-sm font-bold text-[var(--accent2)] hover:underline whitespace-nowrap cursor-pointer"
            >
              Discover Hub →
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FEED_CATEGORIES.map((cat) => {
            const active = feedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFeedCategory(cat.id)}
                className={`rounded-xl border px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                    : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {feedError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300 flex items-center justify-between gap-2">
            <span>{feedError}</span>
            <button
              type="button"
              onClick={() => void loadLiveFeed(feedCategory, true)}
              className="font-bold underline cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {feedLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel2)] overflow-hidden animate-pulse"
              >
                <div className="aspect-video w-full bg-[var(--bg)]/60" />
                <div className="p-3.5 space-y-2">
                  <div className="h-3.5 w-4/5 rounded bg-[var(--bg)]/60" />
                  <div className="h-3 w-1/2 rounded bg-[var(--bg)]/60" />
                </div>
              </div>
            ))}
          </div>
        ) : feedVideos.length === 0 ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel2)] p-8 text-center text-sm text-[var(--muted)]">
            No streams found. Switch category or use Search in the top bar.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {feedVideos.slice(0, 9).map((video) => (
              <article
                key={video.videoId}
                className="group overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--panel2)] transition-colors hover:border-[var(--accent-border)] flex flex-col"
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
                  {video.isLive ? (
                    <span className="absolute left-2.5 top-2.5 rounded-md bg-rose-600 px-2 py-0.5 text-xs font-extrabold uppercase tracking-wider text-white shadow">
                      LIVE
                    </span>
                  ) : null}
                  {video.lengthText && (
                    <span className="absolute bottom-2 right-2 rounded-md bg-black/85 px-2 py-0.5 text-xs font-mono font-bold text-white tabular-nums">
                      {video.lengthText}
                    </span>
                  )}
                </button>
                <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                  <div className="space-y-1">
                    <button
                      type="button"
                      data-no-translate="true"
                      onClick={() => onOpenInspector(video.videoId)}
                      className="text-left text-sm font-bold text-[var(--text)] line-clamp-2 leading-snug hover:text-[var(--accent2)] transition-colors cursor-pointer"
                    >
                      {video.title}
                    </button>
                    <div data-no-translate="true" className="text-xs text-[var(--muted)] truncate">
                      {video.channelName}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[var(--line)] text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        void inspectUrl(video.videoId, { initialMode: 'player' });
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-[var(--text)] hover:bg-[var(--panel-hover)] hover:text-[var(--accent2)] cursor-pointer min-h-[30px]"
                    >
                      <Play className="h-3 w-3" />
                      Play
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void inspectUrl(video.videoId, { initialMode: 'thumbnail' });
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-[var(--text)] hover:bg-[var(--panel-hover)] hover:text-[var(--accent2)] cursor-pointer min-h-[30px]"
                    >
                      <Download className="h-3 w-3" />
                      Thumb
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInspector(video.videoId)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-bold text-[var(--accent2)] hover:bg-[var(--accent-soft)] cursor-pointer ml-auto min-h-[30px]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Inspect
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Public Visitor Reviews Box */}
      <ReviewsSection defaultName={displayName} />
    </div>
  );
}

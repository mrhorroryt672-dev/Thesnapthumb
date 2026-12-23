import { useMemo, useState } from 'react';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileText,
  Layers,
  Search,
  Trash2,
} from 'lucide-react';
import { FREE_PLAN_LIMITS } from '../config/planLimits';
import type { InspectedThumbnail, ThumbnailVariant } from '../types';
import { formatBytes, triggerBlobDownload } from '../utils/media';
import { extractYouTubeVideoId } from '../utils/youtube';
import { PageHeader } from './PageHeader';

interface BulkDownloaderPageProps {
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
  onOpenInHome: (videoId: string) => void;
  embedded?: boolean;
}

type BulkQualityChoice = 'best' | 'maxresdefault' | 'sddefault' | 'hqdefault' | 'mqdefault';

function pickVariant(item: InspectedThumbnail, pref: BulkQualityChoice): ThumbnailVariant {
  if (pref !== 'best') {
    const exact = item.variants.find((v) => v.key === pref && v.available);
    if (exact) return exact;
  }
  return item.variants.find((v) => v.available) ?? item.variants[0];
}

function blobToJpegDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 640;
        canvas.height = img.naturalHeight || 360;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image decode failed'));
    };
    img.src = url;
  });
}

function asciiCaption(text: string): string {
  return text.replace(/[^\x20-\x7E]/g, '').trim() || 'YouTube Video';
}

export function BulkDownloaderPage({
  onRecordLookup,
  onRecordActivity,
  onOpenInHome,
  embedded = false,
}: BulkDownloaderPageProps) {
  const [rawText, setRawText] = useState('');
  const [loading, setLoading] = useState(false);
  const [progressDone, setProgressDone] = useState(0);
  const [progressTotal, setProgressTotal] = useState(0);
  const [zipping, setZipping] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [qualityPref, setQualityPref] = useState<BulkQualityChoice>('best');
  const [error, setError] = useState<string | null>(null);
  const [failedLines, setFailedLines] = useState<string[]>([]);
  const [items, setItems] = useState<InspectedThumbnail[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const parsedEntries = useMemo(() => {
    const rawTokens = rawText
      .split(/[\n,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const seenKeys = new Set<string>();
    const uniqueTokens: { raw: string; videoId: string | null }[] = [];

    for (const token of rawTokens) {
      const vid = extractYouTubeVideoId(token);
      const dedupeKey = vid ?? `raw:${token}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      uniqueTokens.push({ raw: token, videoId: vid });
    }
    return uniqueTokens;
  }, [rawText]);

  const handlePasteClipboard = async () => {
    setError(null);
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        setError('Clipboard is empty.');
        return;
      }
      setRawText((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text));
    } catch {
      setError('Clipboard access was blocked. Paste manually into the box.');
    }
  };

  const handleRunBulk = async () => {
    const entries = parsedEntries;
    setError(null);
    setFailedLines([]);

    if (entries.length === 0) {
      setError('Paste at least one YouTube link or video ID.');
      return;
    }
    if (entries.length > FREE_PLAN_LIMITS.bulkMaxBatch) {
      setError(
        `Free Plan supports up to ${FREE_PLAN_LIMITS.bulkMaxBatch} unique videos per batch. Remove ${entries.length - FREE_PLAN_LIMITS.bulkMaxBatch} link${entries.length - FREE_PLAN_LIMITS.bulkMaxBatch === 1 ? '' : 's'} and try again.`,
      );
      return;
    }

    setLoading(true);
    setProgressDone(0);
    setProgressTotal(entries.length);
    try {
      const failed: string[] = [];
      const results = await Promise.all(
        entries.map(async ({ raw, videoId }) => {
          if (!videoId) {
            failed.push(raw);
            setProgressDone((c) => c + 1);
            return null;
          }
          try {
            const res = await fetch(`/api/thumbnail/inspect?url=${encodeURIComponent(videoId)}`);
            if (!res.ok) {
              failed.push(raw);
              return null;
            }
            return (await res.json()) as InspectedThumbnail;
          } catch {
            failed.push(raw);
            return null;
          } finally {
            setProgressDone((c) => c + 1);
          }
        }),
      );

      const orderedUnique: InspectedThumbnail[] = [];
      const seen = new Set<string>();
      for (const item of results) {
        if (item && !seen.has(item.videoId)) {
          seen.add(item.videoId);
          orderedUnique.push(item);
          onRecordLookup({
            videoId: item.videoId,
            title: item.title,
            authorName: item.authorName,
          });
        }
      }

      setItems(orderedUnique);
      setSelectedIds(new Set(orderedUnique.map((it) => it.videoId)));
      setFailedLines(failed);

      if (orderedUnique.length === 0) {
        setError('No valid YouTube links found. Check the URLs and try again.');
      } else {
        onRecordActivity({
          toolName: 'bulk_downloader',
          summary: `Inspected ${orderedUnique.length} thumbnail(s) in batch`,
          inputBytes: 0,
          outputBytes: 0,
          itemCount: orderedUnique.length,
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const selectedItems = items.filter((it) => selectedIds.has(it.videoId));
  const exportTargets = selectedItems.length > 0 ? selectedItems : items;

  const toggleSelect = (videoId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((it) => it.videoId)));
    }
  };

  const handleDownloadAllZip = async () => {
    if (exportTargets.length === 0) return;
    setZipping(true);
    setError(null);
    try {
      const zip = new JSZip();
      let totalBytes = 0;
      let count = 0;

      for (const item of exportTargets) {
        const chosen = pickVariant(item, qualityPref);
        if (!chosen) continue;
        const res = await fetch(chosen.proxyUrl);
        if (res.ok) {
          const blob = await res.blob();
          totalBytes += blob.size;
          count++;
          zip.file(`${item.videoId}-${chosen.key}.jpg`, blob);
        }
      }

      if (count === 0) {
        setError('Could not fetch thumbnail files for ZIP.');
        return;
      }

      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      triggerBlobDownload(zipBlob, `snapthumb-bulk-${count}-${qualityPref}.zip`);
      onRecordActivity({
        toolName: 'bulk_downloader',
        summary: `Exported ${count} bulk thumbnails (${qualityPref}) as ZIP`,
        inputBytes: totalBytes,
        outputBytes: zipBlob.size,
        itemCount: count,
      });
    } catch {
      setError('Failed to build bulk ZIP archive.');
    } finally {
      setZipping(false);
    }
  };

  const handleExportPdfSheet = async () => {
    if (exportTargets.length === 0) return;
    setExportingPdf(true);
    setError(null);
    try {
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margin = 36;
      const gap = 16;
      const colW = (pageW - margin * 2 - gap) / 2;
      const imgH = colW * (9 / 16);
      const cardH = imgH + 42;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text('SnapThumb Bulk Thumbnail Sheet', margin, margin + 6);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(`${exportTargets.length} items · Quality: ${qualityPref}`, margin, margin + 22);

      let cursorY = margin + 40;
      let col = 0;

      for (const item of exportTargets) {
        const chosen = pickVariant(item, qualityPref);
        if (!chosen) continue;

        if (cursorY + cardH > pageH - margin) {
          doc.addPage();
          cursorY = margin;
          col = 0;
        }

        const x = margin + col * (colW + gap);
        try {
          const res = await fetch(chosen.proxyUrl);
          if (res.ok) {
            const blob = await res.blob();
            const dataUrl = await blobToJpegDataUrl(blob);
            doc.addImage(dataUrl, 'JPEG', x, cursorY, colW, imgH, undefined, 'MEDIUM');
          }
        } catch {
          doc.setFillColor(241, 245, 249);
          doc.rect(x, cursorY, colW, imgH, 'F');
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(15, 23, 42);
        const safeTitle = asciiCaption(item.title).slice(0, 42);
        doc.text(safeTitle, x, cursorY + imgH + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(`${item.videoId} · ${chosen.width}x${chosen.height}`, x, cursorY + imgH + 27);

        if (col === 1) {
          col = 0;
          cursorY += cardH + 10;
        } else {
          col = 1;
        }
      }

      const pdfBlob = doc.output('blob');
      triggerBlobDownload(pdfBlob, `snapthumb-sheet-${exportTargets.length}.pdf`);
      onRecordActivity({
        toolName: 'bulk_downloader',
        summary: `Exported ${exportTargets.length} bulk thumbnails as PDF sheet`,
        inputBytes: 0,
        outputBytes: pdfBlob.size,
        itemCount: exportTargets.length,
      });
    } catch {
      setError('Failed to generate batch PDF contact sheet.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadOne = async (item: InspectedThumbnail) => {
    const chosen = pickVariant(item, qualityPref);
    if (!chosen) return;
    setError(null);
    try {
      const res = await fetch(chosen.proxyUrl);
      if (!res.ok) throw new Error('Could not download this thumbnail variant.');
      const blob = await res.blob();
      if (blob.size === 0) throw new Error('Received empty thumbnail file.');
      triggerBlobDownload(blob, `snapthumb-${item.videoId}-${chosen.key}.jpg`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const pct = progressTotal > 0 ? Math.round((progressDone / progressTotal) * 100) : 0;

  return (
    <div className="space-y-5">
      {!embedded && (
        <PageHeader
          icon={Layers}
          title="Bulk Thumbnail Downloader"
          subtitle="Scan multiple YouTube URLs at once, choose exact resolution, and export as ZIP or PDF contact sheet."
          actions={
            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel2)] px-3.5 py-2 text-xs font-mono font-bold tabular-nums text-[var(--muted)]">
              <span className={parsedEntries.length > FREE_PLAN_LIMITS.bulkMaxBatch ? 'text-rose-600 dark:text-rose-300 font-bold' : 'text-[var(--text)] font-bold'}>
                {parsedEntries.length}
              </span>{' '}
              / {FREE_PLAN_LIMITS.bulkMaxBatch} URLs queued
            </div>
          }
        />
      )}

      <section className="snap-card p-4 sm:p-5 space-y-4">
        {embedded && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-[var(--text)]">Bulk YouTube Thumbnail Downloader</h2>
              <p className="mt-0.5 text-xs font-bold text-[var(--text-secondary)]">
                Auto-deduplicates repeated links and exports selected thumbnails as .ZIP or .PDF sheet.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel2)] px-3 py-1.5 text-xs font-mono font-bold tabular-nums text-[var(--muted)]">
              <span className={parsedEntries.length > FREE_PLAN_LIMITS.bulkMaxBatch ? 'text-rose-600 dark:text-rose-300 font-bold' : 'text-[var(--text)] font-bold'}>
                {parsedEntries.length}
              </span>{' '}
              / {FREE_PLAN_LIMITS.bulkMaxBatch} unique
            </div>
          </div>
        )}
        <textarea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          rows={5}
          placeholder={`Paste up to ${FREE_PLAN_LIMITS.bulkMaxBatch} video links (newline, space, or comma-separated)\nhttps://youtu.be/aqz-KE-bpKQ\nhttps://www.youtube.com/watch?v=dQw4w9WgXcQ`}
          className="snap-input w-full p-3.5 sm:p-4 text-sm font-mono font-bold leading-relaxed"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRunBulk()}
            className="snap-primary-btn px-5 py-2.5 text-sm inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60 min-h-[42px]"
          >
            <Search className="h-4 w-4" />
            {loading ? `Scanning ${progressDone}/${progressTotal}...` : 'Find thumbnails'}
          </button>
          <button
            type="button"
            onClick={() => void handlePasteClipboard()}
            className="snap-secondary-btn px-3.5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[42px]"
          >
            <ClipboardPaste className="h-3.5 w-3.5 text-[var(--accent2)]" />
            Paste
          </button>
          <button
            type="button"
            onClick={() => {
              setRawText(
                'https://www.youtube.com/watch?v=aqz-KE-bpKQ\nhttps://www.youtube.com/watch?v=dQw4w9WgXcQ\nhttps://youtu.be/jNQXAC9IVRw',
              );
              setFailedLines([]);
            }}
            className="snap-secondary-btn px-3.5 py-2.5 text-xs font-bold whitespace-nowrap cursor-pointer min-h-[42px]"
          >
            Sample Batch
          </button>
          <button
            type="button"
            onClick={() => {
              setRawText('');
              setItems([]);
              setSelectedIds(new Set());
              setFailedLines([]);
              setError(null);
            }}
            className="snap-secondary-btn px-3.5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[42px]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>

        {loading && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-mono font-bold tabular-nums text-[var(--muted)]">
              <span>Inspecting batch...</span>
              <span>{pct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className="h-full rounded-full bg-[var(--accent2)] transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs font-bold text-rose-600 dark:text-rose-300 break-words"
          >
            {error}
          </div>
        )}

        {failedLines.length > 0 && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 space-y-1 text-xs">
            <div className="inline-flex items-center gap-1.5 font-extrabold text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Skipped {failedLines.length} invalid or unavailable link{failedLines.length === 1 ? '' : 's'}
            </div>
            <div className="font-mono text-[11px] font-bold text-[var(--muted)] break-all">
              {failedLines.slice(0, 5).join(' · ')}
              {failedLines.length > 5 ? ` · +${failedLines.length - 5} more` : ''}
            </div>
          </div>
        )}
      </section>

      {loading && (
        <div className="space-y-2.5">
          {Array.from({ length: Math.min(Math.max(parsedEntries.length, 2), 4) }).map((_, i) => (
            <div
              key={i}
              className="snap-card-inner p-3 flex flex-col sm:flex-row sm:items-center gap-3.5 animate-pulse"
            >
              <div className="w-full sm:w-32 aspect-video rounded-lg bg-[var(--bg-elevated)] shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-3/5 rounded bg-[var(--bg-elevated)]" />
                <div className="h-3 w-2/5 rounded bg-[var(--bg-elevated)]" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && items.length > 0 && (
        <section className="snap-card p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-[var(--line)]">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[var(--text)]">
                <CheckCircle2 className="h-4 w-4 text-[var(--green)] shrink-0" />
                <span className="tabular-nums">{exportTargets.length}</span> of {items.length} selected
              </div>
              <button
                type="button"
                onClick={toggleSelectAll}
                className="text-xs font-bold text-[var(--accent2)] hover:underline cursor-pointer"
              >
                {selectedIds.size === items.length ? 'Deselect All' : 'Select All'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Export thumbnail resolution"
                value={qualityPref}
                onChange={(e) => setQualityPref(e.target.value as BulkQualityChoice)}
                className="snap-input px-3 py-2 text-xs font-bold min-h-[38px]"
              >
                <option value="best">Best Available</option>
                <option value="maxresdefault">HD 1280×720</option>
                <option value="sddefault">SD 640×480</option>
                <option value="hqdefault">HQ 480×360</option>
                <option value="mqdefault">MQ 320×180</option>
              </select>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleExportPdfSheet()}
                className="snap-secondary-btn px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[38px]"
              >
                <FileText className="h-3.5 w-3.5 text-[var(--accent2)] shrink-0" />
                {exportingPdf ? 'Building PDF...' : `PDF Sheet (${exportTargets.length})`}
              </button>
              <button
                type="button"
                disabled={zipping}
                onClick={() => void handleDownloadAllZip()}
                className="snap-secondary-btn px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 text-[var(--accent2)] border-[var(--accent-border)] bg-[var(--accent-soft)] whitespace-nowrap cursor-pointer min-h-[38px]"
              >
                <Archive className="h-3.5 w-3.5 shrink-0" />
                {zipping ? 'Building ZIP...' : `Download (${exportTargets.length}) .zip`}
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {items.map((item) => {
              const chosen = pickVariant(item, qualityPref);
              const checked = selectedIds.has(item.videoId);
              return (
                <div
                  key={item.videoId}
                  className={`snap-card-inner p-3 flex flex-col sm:flex-row sm:items-center gap-3.5 min-w-0 transition-colors ${
                    checked ? 'border-[var(--accent-border)]' : 'opacity-70'
                  }`}
                >
                  <label className="flex items-center gap-3 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(item.videoId)}
                      className="h-4 w-4 rounded accent-[#149e99]"
                    />
                    <img
                      src={`${chosen.proxyUrl}&inline=1`}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full sm:w-36 aspect-video rounded-lg object-cover bg-black/50 shrink-0"
                    />
                  </label>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-extrabold text-[var(--text)] truncate">
                      {item.title}
                    </div>
                    <div className="mt-1 text-xs font-mono font-bold text-[var(--muted)] truncate tabular-nums">
                      {item.authorName} · {item.videoId} · {chosen.width}×{chosen.height}
                      {chosen.sizeBytes > 0 ? ` · ${formatBytes(chosen.sizeBytes)}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenInHome(item.videoId)}
                      className="snap-secondary-btn flex-1 sm:flex-none px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[38px]"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Inspect
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadOne(item)}
                      className="snap-primary-btn flex-1 sm:flex-none px-3.5 py-2 text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[38px]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

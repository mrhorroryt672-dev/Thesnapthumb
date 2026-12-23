import { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  BookmarkPlus,
  Download,
  Gauge,
  Image as ImageIcon,
  Layers,
  MoveHorizontal,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { validateClientImageFile } from '../config/planLimits';
import type { HandoffImageAsset, ImageOutputFormat, MediaPresetRow, ToolsSubTab } from '../types';
import {
  compressImageFile,
  extensionForFormat,
  fetchLocalAssetAsFile,
  formatBytes,
  formatPercentSaved,
  stripExtension,
  triggerBlobDownload,
} from '../utils/media';
import sampleThumbImg from '../assets/images/sample_youtube_thumbnail_1797338285647.jpg';

interface CompressedItem {
  id: string;
  originalFile: File;
  originalUrl: string;
  compressedBlob?: Blob;
  compressedUrl?: string;
  width?: number;
  height?: number;
  originalWidth?: number;
  originalHeight?: number;
}

interface ImageCompressorProps {
  handoffAsset: HandoffImageAsset | null;
  onClearHandoff: () => void;
  onHandoffToTool?: (tab: ToolsSubTab, asset: HandoffImageAsset) => void;
  isAuthenticated: boolean;
  presets: MediaPresetRow[];
  onSavePreset: (name: string, configJson: Record<string, unknown>) => Promise<void>;
  onRequireAuth: () => void;
  onRecordActivity: (payload: {
    toolName: string;
    summary: string;
    inputBytes: number;
    outputBytes: number;
    itemCount: number;
  }) => void;
}

const SAMPLE_THUMBNAIL_URL = sampleThumbImg;

export function ImageCompressor({
  handoffAsset,
  onClearHandoff,
  onHandoffToTool,
  isAuthenticated,
  presets,
  onSavePreset,
  onRequireAuth,
  onRecordActivity,
}: ImageCompressorProps) {
  const [items, setItems] = useState<CompressedItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [format, setFormat] = useState<ImageOutputFormat>('image/webp');
  const [quality, setQuality] = useState(80);
  const [maxWidth, setMaxWidth] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [compareSplit, setCompareSplit] = useState(50);
  const [presetName, setPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<CompressedItem[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((i) => {
        URL.revokeObjectURL(i.originalUrl);
        if (i.compressedUrl) URL.revokeObjectURL(i.compressedUrl);
      });
    };
  }, []);

  const runCompression = async (
    targetItems: CompressedItem[],
    nextFormat = format,
    nextQuality = quality,
    nextMaxWidth = maxWidth,
  ) => {
    if (targetItems.length === 0) return;
    setProcessing(true);
    setError(null);
    try {
      const updated = await Promise.all(
        targetItems.map(async (item) => {
          if (item.compressedUrl) URL.revokeObjectURL(item.compressedUrl);
          const result = await compressImageFile(item.originalFile, {
            format: nextFormat,
            quality: nextQuality / 100,
            maxWidth: nextMaxWidth,
          });
          return {
            ...item,
            compressedBlob: result.blob,
            compressedUrl: result.url,
            width: result.width,
            height: result.height,
            originalWidth: result.originalWidth,
            originalHeight: result.originalHeight,
          };
        }),
      );
      setItems(updated);

      const inBytes = updated.reduce((s, i) => s + i.originalFile.size, 0);
      const outBytes = updated.reduce((s, i) => s + (i.compressedBlob?.size ?? 0), 0);
      onRecordActivity({
        toolName: 'image_compressor',
        summary: `Compressed ${updated.length} image(s) as ${extensionForFormat(nextFormat).toUpperCase()} @ ${nextQuality}%`,
        inputBytes: inBytes,
        outputBytes: outBytes,
        itemCount: updated.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Compression failed.');
    } finally {
      setProcessing(false);
    }
  };

  useEffect(() => {
    if (handoffAsset?.file) {
      const file = handoffAsset.file;
      const newItem: CompressedItem = {
        id: `handoff-${Date.now()}`,
        originalFile: file,
        originalUrl: URL.createObjectURL(file),
      };
      setItems((prev) => {
        const next = [newItem, ...prev];
        void runCompression(next);
        return next;
      });
      setSelectedId(newItem.id);
      onClearHandoff();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoffAsset]);

  const handleFilesAdded = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const valid: File[] = [];
    const rejectedMessages: string[] = [];
    for (const file of Array.from(fileList)) {
      const err = await validateClientImageFile(file);
      if (err) {
        rejectedMessages.push(`${file.name}: ${err}`);
      } else {
        valid.push(file);
      }
    }
    if (rejectedMessages.length > 0) {
      setError(rejectedMessages[0]);
    }
    if (valid.length === 0) {
      return;
    }
    const created: CompressedItem[] = valid.map((file, idx) => ({
      id: `${file.name}-${Date.now()}-${idx}`,
      originalFile: file,
      originalUrl: URL.createObjectURL(file),
    }));
    const next = [...items, ...created];
    setItems(next);
    if (!selectedId) setSelectedId(created[0].id);
    void runCompression(next);
  };

  const handleLoadSample = async () => {
    try {
      const sampleFile = await fetchLocalAssetAsFile(
        SAMPLE_THUMBNAIL_URL,
        'studio-camera-thumbnail.jpg',
      );
      const created: CompressedItem = {
        id: `sample-${Date.now()}`,
        originalFile: sampleFile,
        originalUrl: URL.createObjectURL(sampleFile),
      };
      const next = [created, ...items];
      setItems(next);
      setSelectedId(created.id);
      void runCompression(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sample image.');
    }
  };

  const handleDownloadOne = (item: CompressedItem) => {
    if (!item.compressedBlob) return;
    const ext = extensionForFormat(format);
    triggerBlobDownload(item.compressedBlob, `${stripExtension(item.originalFile.name)}-compressed.${ext}`);
  };

  const handleDownloadAllZip = async () => {
    const ready = items.filter((i) => i.compressedBlob);
    if (ready.length === 0) return;
    const zip = new JSZip();
    const ext = extensionForFormat(format);
    let inTotal = 0;
    for (const item of ready) {
      if (item.compressedBlob) {
        inTotal += item.originalFile.size;
        zip.file(`${stripExtension(item.originalFile.name)}-compressed.${ext}`, item.compressedBlob);
      }
    }
    const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    triggerBlobDownload(zipBlob, 'snapthumb-compressed-images.zip');
    onRecordActivity({
      toolName: 'image_compressor',
      summary: `Exported ${ready.length} compressed images (.zip)`,
      inputBytes: inTotal,
      outputBytes: zipBlob.size,
      itemCount: ready.length,
    });
  };

  const handleHandoffActive = (tab: ToolsSubTab) => {
    if (!onHandoffToTool || !activeItem?.compressedBlob) return;
    const ext = extensionForFormat(format);
    const outFile = new File(
      [activeItem.compressedBlob],
      `${stripExtension(activeItem.originalFile.name)}-compressed.${ext}`,
      { type: format },
    );
    onHandoffToTool(tab, {
      name: outFile.name,
      url: URL.createObjectURL(outFile),
      file: outFile,
    });
  };

  const handleSavePreset = async () => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    if (!presetName.trim()) {
      setError('Enter a preset name before saving.');
      return;
    }
    setSavingPreset(true);
    setError(null);
    try {
      await onSavePreset(presetName.trim(), {
        format,
        quality,
        maxWidth,
      });
      setPresetName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preset.');
    } finally {
      setSavingPreset(false);
    }
  };

  const applyPreset = (preset: MediaPresetRow) => {
    const cfg = preset.configJson;
    const nextFmt =
      cfg.format === 'image/jpeg' || cfg.format === 'image/png' || cfg.format === 'image/webp'
        ? cfg.format
        : 'image/webp';
    const nextQ = typeof cfg.quality === 'number' ? cfg.quality : 80;
    const nextMaxW = typeof cfg.maxWidth === 'number' ? cfg.maxWidth : null;
    setFormat(nextFmt);
    setQuality(nextQ);
    setMaxWidth(nextMaxW);
    if (items.length > 0) {
      void runCompression(items, nextFmt, nextQ, nextMaxW);
    }
  };

  const activeItem = items.find((i) => i.id === selectedId) ?? items[0];
  const totalInputBytes = items.reduce((s, i) => s + i.originalFile.size, 0);
  const totalOutputBytes = items.reduce((s, i) => s + (i.compressedBlob?.size ?? 0), 0);
  const compressPresets = presets.filter((p) => p.toolType === 'compress');

  return (
    <div className="space-y-5">
      <div className="snap-card p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-bold tracking-tight text-[var(--text)]">
            Image Compression Studio
          </h2>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleLoadSample()}
              className="snap-secondary-btn px-3.5 py-2 text-xs whitespace-nowrap cursor-pointer min-h-[38px]"
            >
              Load Sample Thumbnail
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="snap-primary-btn inline-flex items-center gap-2 px-4 py-2 text-xs whitespace-nowrap cursor-pointer min-h-[38px]"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Images
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleFilesAdded(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300"
          >
            {error}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-4 space-y-5">
          <div className="snap-card p-5 space-y-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
              <SlidersHorizontal className="h-4 w-4 text-[var(--accent2)]" />
              <span>Compression Controls</span>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[var(--muted)]">
                Output Format
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
                {(
                  [
                    { value: 'image/webp', label: 'WebP' },
                    { value: 'image/jpeg', label: 'JPEG' },
                    { value: 'image/png', label: 'PNG' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setFormat(opt.value);
                      if (items.length > 0) void runCompression(items, opt.value, quality, maxWidth);
                    }}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer min-h-[34px] ${
                      format === opt.value
                        ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                        : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--muted)]">
                  Encoder Quality
                </span>
                <span className="font-mono tabular-nums text-[var(--text)]">
                  {format === 'image/png' ? 'Lossless PNG' : `${quality}%`}
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={1}
                disabled={format === 'image/png'}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                onMouseUp={() => {
                  if (items.length > 0) void runCompression(items, format, quality, maxWidth);
                }}
                onTouchEnd={() => {
                  if (items.length > 0) void runCompression(items, format, quality, maxWidth);
                }}
                className="w-full accent-[#149e99] disabled:opacity-40 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[var(--muted)]">
                Max Width Cap
              </span>
              <div className="grid grid-cols-4 gap-1 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
                {[
                  { label: 'Orig', val: null },
                  { label: '1920px', val: 1920 },
                  { label: '1280px', val: 1280 },
                  { label: '720px', val: 720 },
                ].map((cap) => (
                  <button
                    key={cap.label}
                    type="button"
                    onClick={() => {
                      setMaxWidth(cap.val);
                      if (items.length > 0) void runCompression(items, format, quality, cap.val);
                    }}
                    className={`rounded-lg py-1.5 text-xs font-mono transition-colors cursor-pointer min-h-[34px] ${
                      maxWidth === cap.val
                        ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                        : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {cap.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={items.length === 0 || processing}
              onClick={() => void runCompression(items)}
              className="snap-primary-btn w-full px-4 py-2.5 text-xs disabled:opacity-40 cursor-pointer min-h-[40px]"
            >
              {processing ? 'Compressing...' : 'Re-Run Compression'}
            </button>

            <div className="border-t border-[var(--line)] pt-4 space-y-2.5">
              <span className="block text-xs font-semibold text-[var(--muted)]">
                Save Preset to Cloud Account
              </span>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="e.g., WebP 80% 1280px"
                  className="snap-input min-w-0 flex-1 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={savingPreset}
                  onClick={() => void handleSavePreset()}
                  className="snap-secondary-btn inline-flex items-center gap-1 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  Save
                </button>
              </div>
              {compressPresets.length > 0 && (
                <div className="space-y-1 pt-1">
                  {compressPresets.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p)}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--text)] hover:bg-[var(--panel-hover)] cursor-pointer"
                    >
                      <span className="truncate font-medium">{p.name}</span>
                      <span className="font-mono text-xs text-[var(--accent2)]">Apply</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="xl:col-span-8 space-y-5">
          {activeItem ? (
            <div className="snap-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3.5">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--text)] truncate">
                    {activeItem.originalFile.name}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[var(--muted)]">
                    {formatBytes(activeItem.originalFile.size)} {'->'}{' '}
                    {activeItem.compressedBlob ? formatBytes(activeItem.compressedBlob.size) : '...'}
                    {activeItem.compressedBlob &&
                      ` (${formatPercentSaved(activeItem.originalFile.size, activeItem.compressedBlob.size)})`}
                    {activeItem.width && activeItem.height
                      ? ` · ${activeItem.width}×${activeItem.height}`
                      : ''}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onHandoffToTool && activeItem.compressedBlob && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleHandoffActive('filesize')}
                        title="Send to Under 2 MB Optimizer"
                        className="snap-secondary-btn inline-flex items-center gap-1 px-2.5 py-2 text-xs whitespace-nowrap cursor-pointer min-h-[36px]"
                      >
                        <Gauge className="h-3.5 w-3.5 text-[var(--accent2)]" />
                        &lt; 2 MB
                      </button>
                      <button
                        type="button"
                        onClick={() => handleHandoffActive('safezone')}
                        title="Test in Feed Safe-Zone"
                        className="snap-secondary-btn inline-flex items-center gap-1 px-2.5 py-2 text-xs whitespace-nowrap cursor-pointer min-h-[36px]"
                      >
                        <Layers className="h-3.5 w-3.5 text-[var(--accent2)]" />
                        Safe-Zone
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownloadOne(activeItem)}
                    disabled={!activeItem.compressedBlob}
                    className="snap-primary-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-40 whitespace-nowrap cursor-pointer min-h-[36px]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void handleDownloadAllZip()}
                      className="snap-secondary-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs whitespace-nowrap cursor-pointer min-h-[36px]"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      All ({items.length}) .zip
                    </button>
                  )}
                </div>
              </div>

              {activeItem.compressedBlob &&
                activeItem.compressedBlob.size > activeItem.originalFile.size &&
                format === 'image/png' && (
                  <div className="border-b border-[var(--line)] bg-amber-500/10 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-amber-600 dark:text-amber-300">
                      Lossless PNG is larger than your input photo. Switch to WebP for massive size savings!
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setFormat('image/webp');
                        void runCompression(items, 'image/webp', quality, maxWidth);
                      }}
                      className="rounded-lg bg-amber-500 px-3 py-1 text-[11px] font-extrabold text-slate-950 cursor-pointer"
                    >
                      Switch to WebP
                    </button>
                  </div>
                )}

              <div className="relative aspect-video w-full bg-[var(--bg-elevated)] overflow-hidden select-none">
                <img
                  src={activeItem.compressedUrl ?? activeItem.originalUrl}
                  alt="Compressed image preview"
                  className="h-full w-full object-contain"
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
                >
                  <img
                    src={activeItem.originalUrl}
                    alt="Original image preview"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div
                  className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)]"
                  style={{ left: `${compareSplit}%` }}
                >
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 grid h-8 w-8 place-items-center rounded-full bg-white text-slate-900 shadow-md border border-slate-300">
                    <MoveHorizontal className="h-4 w-4" />
                  </div>
                </div>
                <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-black/80 px-2 py-1 text-xs font-mono text-white">
                  Original ({formatBytes(activeItem.originalFile.size)})
                </div>
                <div className="pointer-events-none absolute bottom-3 right-3 rounded-md bg-black/80 px-2 py-1 text-xs font-mono text-white">
                  Output ({activeItem.compressedBlob ? formatBytes(activeItem.compressedBlob.size) : '...'})
                </div>
              </div>

              <div className="border-t border-[var(--line)] px-5 py-3 flex items-center gap-4">
                <span className="text-xs font-semibold text-[var(--muted)] whitespace-nowrap">
                  Split Compare
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={compareSplit}
                  onChange={(e) => setCompareSplit(Number(e.target.value))}
                  aria-label="Before and after split slider"
                  className="w-full accent-[#149e99] cursor-pointer"
                />
              </div>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void handleFilesAdded(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`snap-card p-10 sm:p-12 text-center border-2 border-dashed cursor-pointer transition-colors ${
                dragging
                  ? 'border-[var(--accent2)] bg-[var(--accent-soft)]'
                  : 'border-[var(--line-strong)] hover:border-[var(--accent-border)]'
              }`}
            >
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--panel2)] text-[var(--accent2)]">
                <ImageIcon className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-base font-bold text-[var(--text)]">
                Drop images to compare before and after
              </h3>
              <p className="mt-1 text-xs text-[var(--muted)] max-w-md mx-auto">
                Click or drop thumbnails here, or click Load Sample Thumbnail above to test WebP, JPEG, and PNG compression.
              </p>
            </div>
          )}

          {items.length > 0 && (
            <div className="snap-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-5 py-3 text-xs">
                <span className="font-bold text-[var(--text)]">
                  Batch Queue (<span className="tabular-nums">{items.length}</span>)
                </span>
                <div className="flex items-center gap-3">
                  <span className="font-mono tabular-nums text-[var(--muted)]">
                    {formatBytes(totalInputBytes)} {'->'} {formatBytes(totalOutputBytes)} (
                    {formatPercentSaved(totalInputBytes, totalOutputBytes)})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      items.forEach((i) => {
                        URL.revokeObjectURL(i.originalUrl);
                        if (i.compressedUrl) URL.revokeObjectURL(i.compressedUrl);
                      });
                      setItems([]);
                      setSelectedId(null);
                    }}
                    className="font-semibold text-[var(--muted)] hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer whitespace-nowrap"
                  >
                    Clear All
                  </button>
                </div>
              </div>
              <div className="divide-y divide-[var(--line)]">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-3 px-5 py-2.5 ${
                      item.id === activeItem?.id ? 'bg-[var(--accent-soft)]' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="text-sm font-semibold text-[var(--text)] truncate">
                        {item.originalFile.name}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-[var(--muted)]">
                        {formatBytes(item.originalFile.size)} {'->'}{' '}
                        {item.compressedBlob ? formatBytes(item.compressedBlob.size) : '...'}
                        {item.compressedBlob &&
                          ` · ${formatPercentSaved(item.originalFile.size, item.compressedBlob.size)}`}
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDownloadOne(item)}
                        disabled={!item.compressedBlob}
                        aria-label={`Download ${item.originalFile.name}`}
                        className="grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--panel-hover)] hover:text-[var(--text)] cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          URL.revokeObjectURL(item.originalUrl);
                          if (item.compressedUrl) URL.revokeObjectURL(item.compressedUrl);
                          setItems((prev) => prev.filter((x) => x.id !== item.id));
                        }}
                        aria-label={`Remove ${item.originalFile.name}`}
                        className="grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

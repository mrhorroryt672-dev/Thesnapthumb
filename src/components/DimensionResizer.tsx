import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  BookmarkPlus,
  Download,
  FlipHorizontal2,
  Lock,
  Maximize2,
  RotateCw,
  Unlock,
  Upload,
} from 'lucide-react';
import { FREE_PLAN_LIMITS, validateClientImageFile } from '../config/planLimits';
import type {
  HandoffImageAsset,
  ImageOutputFormat,
  MediaPresetRow,
  ResizeFitMode,
  ToolsSubTab,
} from '../types';
import {
  extensionForFormat,
  fetchLocalAssetAsFile,
  fileToImageDimensions,
  formatBytes,
  resizeImageFile,
  stripExtension,
  triggerBlobDownload,
} from '../utils/media';
import sampleAvatarImg from '../assets/images/sample_avatar_creator_1797338286084.jpg';

interface DimensionResizerProps {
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

const YOUTUBE_SIZE_PRESETS = [
  { label: 'Thumbnail (1280×720)', width: 1280, height: 720 },
  { label: 'Channel Banner (2560×1440)', width: 2560, height: 1440 },
  { label: 'Channel Avatar (800×800)', width: 800, height: 800 },
  { label: 'Shorts Cover (1080×1920)', width: 1080, height: 1920 },
  { label: 'Instagram Square (1080×1080)', width: 1080, height: 1080 },
  { label: 'X Header (1500×500)', width: 1500, height: 500 },
  { label: '4K Frame (3840×2160)', width: 3840, height: 2160 },
  { label: 'HD Story (720×1280)', width: 720, height: 1280 },
];

export function DimensionResizer({
  handoffAsset,
  onClearHandoff,
  onHandoffToTool,
  isAuthenticated,
  presets,
  onSavePreset,
  onRequireAuth,
  onRecordActivity,
}: DimensionResizerProps) {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceDims, setSourceDims] = useState<{ width: number; height: number } | null>(null);
  const [targetWidth, setTargetWidth] = useState(1280);
  const [targetHeight, setTargetHeight] = useState(720);
  const [lockAspect, setLockAspect] = useState(false);
  const [fitMode, setFitMode] = useState<ResizeFitMode>('cover');
  const [format, setFormat] = useState<ImageOutputFormat>('image/png');
  const [backgroundColor, setBackgroundColor] = useState('#0F172A');
  const [quality, setQuality] = useState(92);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [flipHorizontal, setFlipHorizontal] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<{
    blob: Blob;
    url: string;
    width: number;
    height: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const outputUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
    };
  }, []);

  const runResize = async (
    file: File,
    w = targetWidth,
    h = targetHeight,
    fit = fitMode,
    fmt = format,
    bg = backgroundColor,
    q = quality,
    rot = rotation,
    flip = flipHorizontal,
  ) => {
    setProcessing(true);
    setError(null);
    try {
      const res = await resizeImageFile(file, {
        width: w,
        height: h,
        fit,
        format: fmt,
        quality: q / 100,
        backgroundColor: bg,
        rotation: rot,
        flipHorizontal: flip,
      });
      if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
      outputUrlRef.current = res.url;
      setOutput(res);
      onRecordActivity({
        toolName: 'dimension_resizer',
        summary: `Resized ${file.name} to ${res.width}x${res.height} (${fit})`,
        inputBytes: file.size,
        outputBytes: res.blob.size,
        itemCount: 1,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resize failed.');
    } finally {
      setProcessing(false);
    }
  };

  const loadSourceFile = async (file: File) => {
    try {
      setError(null);
      const validationError = await validateClientImageFile(file);
      if (validationError) {
        setError(validationError);
        return;
      }
      const info = await fileToImageDimensions(file);
      URL.revokeObjectURL(info.objectUrl);
      setSourceFile(file);
      setSourceDims({ width: info.width, height: info.height });
      await runResize(
        file,
        targetWidth,
        targetHeight,
        fitMode,
        format,
        backgroundColor,
        quality,
        rotation,
        flipHorizontal,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read image dimensions.');
    }
  };

  useEffect(() => {
    if (handoffAsset?.file) {
      void loadSourceFile(handoffAsset.file);
      onClearHandoff();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoffAsset]);

  const handleWidthChange = (nextW: number) => {
    const safeW = Math.max(1, Math.min(FREE_PLAN_LIMITS.maxImageDimension, nextW || 1));
    setTargetWidth(safeW);
    if (lockAspect && sourceDims) {
      const ratio = sourceDims.height / sourceDims.width;
      setTargetHeight(
        Math.max(1, Math.min(FREE_PLAN_LIMITS.maxImageDimension, Math.round(safeW * ratio))),
      );
    }
  };

  const handleHeightChange = (nextH: number) => {
    const safeH = Math.max(1, Math.min(FREE_PLAN_LIMITS.maxImageDimension, nextH || 1));
    setTargetHeight(safeH);
    if (lockAspect && sourceDims) {
      const ratio = sourceDims.width / sourceDims.height;
      setTargetWidth(
        Math.max(1, Math.min(FREE_PLAN_LIMITS.maxImageDimension, Math.round(safeH * ratio))),
      );
    }
  };

  const handleSwap = () => {
    const prevW = targetWidth;
    const prevH = targetHeight;
    setLockAspect(false);
    setTargetWidth(prevH);
    setTargetHeight(prevW);
    if (sourceFile) {
      void runResize(
        sourceFile,
        prevH,
        prevW,
        fitMode,
        format,
        backgroundColor,
        quality,
        rotation,
        flipHorizontal,
      );
    }
  };

  const handleRotateStep = () => {
    const next = (((rotation + 90) % 360) as 0 | 90 | 180 | 270);
    setRotation(next);
    if (sourceFile) {
      void runResize(
        sourceFile,
        targetWidth,
        targetHeight,
        fitMode,
        format,
        backgroundColor,
        quality,
        next,
        flipHorizontal,
      );
    }
  };

  const handleFlipToggle = () => {
    const next = !flipHorizontal;
    setFlipHorizontal(next);
    if (sourceFile) {
      void runResize(
        sourceFile,
        targetWidth,
        targetHeight,
        fitMode,
        format,
        backgroundColor,
        quality,
        rotation,
        next,
      );
    }
  };

  const handleLoadSample = async () => {
    try {
      const file = await fetchLocalAssetAsFile(
        sampleAvatarImg,
        'creator-portrait.jpg',
      );
      await loadSourceFile(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sample image.');
    }
  };

  const handleSavePreset = async () => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    if (!presetName.trim()) {
      setError('Enter a name for this dimension preset.');
      return;
    }
    setSavingPreset(true);
    setError(null);
    try {
      await onSavePreset(presetName.trim(), {
        width: targetWidth,
        height: targetHeight,
        fitMode,
        format,
      });
      setPresetName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save preset.');
    } finally {
      setSavingPreset(false);
    }
  };

  const applyCustomPreset = (preset: MediaPresetRow) => {
    const cfg = preset.configJson;
    const w = typeof cfg.width === 'number' ? cfg.width : 1280;
    const h = typeof cfg.height === 'number' ? cfg.height : 720;
    const fit =
      cfg.fitMode === 'cover' || cfg.fitMode === 'contain' || cfg.fitMode === 'stretch'
        ? cfg.fitMode
        : 'cover';
    const fmt =
      cfg.format === 'image/png' || cfg.format === 'image/jpeg' || cfg.format === 'image/webp'
        ? cfg.format
        : 'image/png';
    setLockAspect(false);
    setTargetWidth(w);
    setTargetHeight(h);
    setFitMode(fit);
    setFormat(fmt);
    if (sourceFile) {
      void runResize(sourceFile, w, h, fit, fmt, backgroundColor, quality, rotation, flipHorizontal);
    }
  };

  const handleHandoff = (tab: ToolsSubTab) => {
    if (!output || !sourceFile || !onHandoffToTool) return;
    const nextFile = new File(
      [output.blob],
      `${stripExtension(sourceFile.name)}-${output.width}x${output.height}.${extensionForFormat(format)}`,
      { type: format },
    );
    const url = URL.createObjectURL(nextFile);
    onHandoffToTool(tab, {
      file: nextFile,
      url,
      name: nextFile.name,
    });
  };

  const resizePresets = presets.filter((p) => p.toolType === 'resize');

  return (
    <div className="space-y-5">
      <div className="snap-card p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-[var(--text)]">
              Image Width &amp; Height Changer
            </h2>
            <p className="mt-0.5 text-xs font-bold text-[var(--text-secondary)]">
              Resize, rotate, flip, and export exact pixels for YouTube, Shorts, Instagram, and X.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleLoadSample()}
              className="snap-secondary-btn px-3.5 py-2 text-xs font-bold whitespace-nowrap cursor-pointer min-h-[38px]"
            >
              Load Sample Portrait
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="snap-primary-btn inline-flex items-center gap-2 px-4 py-2 text-xs whitespace-nowrap cursor-pointer min-h-[38px]"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Image
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void loadSourceFile(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs font-bold text-rose-600 dark:text-rose-300"
          >
            {error}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-5 snap-card p-5 space-y-5 h-fit">
          <div className="space-y-2">
            <span className="block text-xs font-bold text-[var(--muted)]">
              Creator &amp; Social Presets
            </span>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {YOUTUBE_SIZE_PRESETS.map((preset) => {
                const active = targetWidth === preset.width && targetHeight === preset.height;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setLockAspect(false);
                      setTargetWidth(preset.width);
                      setTargetHeight(preset.height);
                      if (sourceFile) {
                        void runResize(
                          sourceFile,
                          preset.width,
                          preset.height,
                          fitMode,
                          format,
                          backgroundColor,
                          quality,
                          rotation,
                          flipHorizontal,
                        );
                      }
                    }}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors cursor-pointer min-h-[36px] ${
                      active
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                        : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--text)] hover:bg-[var(--panel-hover)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <div className="space-y-1">
              <label
                htmlFor="resize-width"
                className="block text-xs font-bold text-[var(--muted)]"
              >
                Width (px)
              </label>
              <input
                id="resize-width"
                type="number"
                min={1}
                max={FREE_PLAN_LIMITS.maxImageDimension}
                value={targetWidth}
                onChange={(e) => handleWidthChange(Number(e.target.value))}
                className="snap-input w-full px-3 py-2 text-sm font-mono font-bold tabular-nums"
              />
            </div>

            <div className="flex items-center gap-1 pb-0.5">
              <button
                type="button"
                onClick={() => setLockAspect((prev) => !prev)}
                title={lockAspect ? 'Unlock aspect ratio' : 'Lock original aspect ratio'}
                className={`rounded-xl border p-2.5 cursor-pointer transition-colors ${
                  lockAspect
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                    : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                {lockAspect ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleSwap}
                title="Swap width and height"
                className="snap-secondary-btn p-2.5 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="resize-height"
                className="block text-xs font-bold text-[var(--muted)]"
              >
                Height (px)
              </label>
              <input
                id="resize-height"
                type="number"
                min={1}
                max={FREE_PLAN_LIMITS.maxImageDimension}
                value={targetHeight}
                onChange={(e) => handleHeightChange(Number(e.target.value))}
                className="snap-input w-full px-3 py-2 text-sm font-mono font-bold tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-[var(--muted)]">
              Orientation &amp; Mirror
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleRotateStep}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer min-h-[38px] transition-colors ${
                  rotation !== 0
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                    : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--text)] hover:bg-[var(--panel-hover)]'
                }`}
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate ({rotation}°)
              </button>
              <button
                type="button"
                onClick={handleFlipToggle}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer min-h-[38px] transition-colors ${
                  flipHorizontal
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                    : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--text)] hover:bg-[var(--panel-hover)]'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                Flip {flipHorizontal ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-[var(--muted)]">
              Scaling Mode
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
              {(
                [
                  { val: 'cover', label: 'Cover Crop' },
                  { val: 'contain', label: 'Contain Fit' },
                  { val: 'stretch', label: 'Stretch' },
                ] as const
              ).map((m) => (
                <button
                  key={m.val}
                  type="button"
                  onClick={() => {
                    setFitMode(m.val);
                    if (sourceFile) {
                      void runResize(
                        sourceFile,
                        targetWidth,
                        targetHeight,
                        m.val,
                        format,
                        backgroundColor,
                        quality,
                        rotation,
                        flipHorizontal,
                      );
                    }
                  }}
                  className={`rounded-lg py-1.5 text-xs font-bold cursor-pointer min-h-[34px] transition-colors ${
                    fitMode === m.val
                      ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                      : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="block text-xs font-bold text-[var(--muted)]">
                Format
              </span>
              <select
                value={format}
                onChange={(e) => {
                  const nextFmt = e.target.value as ImageOutputFormat;
                  setFormat(nextFmt);
                  if (sourceFile) {
                    void runResize(
                      sourceFile,
                      targetWidth,
                      targetHeight,
                      fitMode,
                      nextFmt,
                      backgroundColor,
                      quality,
                      rotation,
                      flipHorizontal,
                    );
                  }
                }}
                className="snap-input w-full px-3 py-2 text-xs font-bold"
              >
                <option value="image/png">PNG (Lossless)</option>
                <option value="image/jpeg">JPEG</option>
                <option value="image/webp">WebP</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <span className="block text-xs font-bold text-[var(--muted)]">
                Matte Color (Contain)
              </span>
              <div className="snap-input flex items-center gap-2 px-2.5 py-1.5">
                <input
                  type="color"
                  value={backgroundColor}
                  onChange={(e) => {
                    const nextBg = e.target.value;
                    setBackgroundColor(nextBg);
                    if (sourceFile && fitMode === 'contain') {
                      void runResize(
                        sourceFile,
                        targetWidth,
                        targetHeight,
                        fitMode,
                        format,
                        nextBg,
                        quality,
                        rotation,
                        flipHorizontal,
                      );
                    }
                  }}
                  className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                />
                <span className="text-xs font-mono font-bold text-[var(--text)]">
                  {backgroundColor.toUpperCase()}
                </span>
              </div>
            </div>
          </div>

          {format !== 'image/png' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[var(--muted)]">Encoder Quality</span>
                <span className="font-mono text-[var(--accent2)]">{quality}%</span>
              </div>
              <input
                type="range"
                min={40}
                max={100}
                step={2}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                onMouseUp={() =>
                  sourceFile &&
                  void runResize(
                    sourceFile,
                    targetWidth,
                    targetHeight,
                    fitMode,
                    format,
                    backgroundColor,
                    quality,
                    rotation,
                    flipHorizontal,
                  )
                }
                onTouchEnd={() =>
                  sourceFile &&
                  void runResize(
                    sourceFile,
                    targetWidth,
                    targetHeight,
                    fitMode,
                    format,
                    backgroundColor,
                    quality,
                    rotation,
                    flipHorizontal,
                  )
                }
                className="w-full accent-[#149e99] cursor-pointer"
              />
            </div>
          )}

          <button
            type="button"
            disabled={!sourceFile || processing}
            onClick={() => sourceFile && void runResize(sourceFile)}
            className="snap-primary-btn w-full px-4 py-2.5 text-sm disabled:opacity-40 cursor-pointer min-h-[42px]"
          >
            {processing ? 'Rendering Dimensions...' : `Apply ${targetWidth} × ${targetHeight}`}
          </button>

          <div className="border-t border-[var(--line)] pt-4 space-y-2">
            <span className="block text-xs font-bold text-[var(--muted)]">
              Save Custom Dimension Preset
            </span>
            <div className="flex gap-2">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="e.g., Podcast Cover 1400x1400"
                className="snap-input min-w-0 flex-1 px-3 py-1.5 text-xs font-bold"
              />
              <button
                type="button"
                disabled={savingPreset}
                onClick={() => void handleSavePreset()}
                className="snap-secondary-btn inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                Save
              </button>
            </div>
            {resizePresets.length > 0 && (
              <div className="space-y-1 pt-1">
                {resizePresets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyCustomPreset(p)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--text)] hover:bg-[var(--panel-hover)] cursor-pointer"
                  >
                    <span className="truncate font-bold">{p.name}</span>
                    <span className="font-mono text-xs font-bold text-[var(--accent2)]">
                      {String(p.configJson.width ?? '?')}×{String(p.configJson.height ?? '?')}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void loadSourceFile(f);
          }}
          className={`xl:col-span-7 snap-card overflow-hidden transition-colors ${
            isDragging ? 'ring-2 ring-[var(--accent2)] bg-[var(--accent-soft)]' : ''
          }`}
        >
          {sourceFile && output ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3.5">
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-[var(--text)] truncate">
                    {sourceFile.name}
                  </div>
                  <div className="text-xs font-mono font-bold tabular-nums text-[var(--muted)]">
                    {sourceDims ? `${sourceDims.width}×${sourceDims.height}` : '?'} {'->'}{' '}
                    {output.width}×{output.height} px · {formatBytes(output.blob.size)}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onHandoffToTool && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleHandoff('filesize')}
                        className="snap-secondary-btn inline-flex items-center gap-1 px-2.5 py-2 text-xs font-bold cursor-pointer min-h-[38px]"
                      >
                        &lt; 2 MB <ArrowRight className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleHandoff('safezone')}
                        className="snap-secondary-btn inline-flex items-center gap-1 px-2.5 py-2 text-xs font-bold cursor-pointer min-h-[38px]"
                      >
                        Safe-Zone <ArrowRight className="h-3 w-3" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      triggerBlobDownload(
                        output.blob,
                        `${stripExtension(sourceFile.name)}-${output.width}x${output.height}.${extensionForFormat(format)}`,
                      )
                    }
                    className="snap-primary-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download {output.width}×{output.height}
                  </button>
                </div>
              </div>
              <div className="relative flex min-h-[380px] items-center justify-center bg-[var(--bg-elevated)] p-6">
                <img
                  src={output.url}
                  alt={`Resized ${output.width}x${output.height} preview`}
                  className="max-h-[420px] max-w-full rounded-lg border border-[var(--line)] object-contain shadow-sm"
                />
                {isDragging && (
                  <div className="absolute inset-0 grid place-items-center bg-black/55 text-xs font-extrabold text-white">
                    Drop new image to replace
                  </div>
                )}
              </div>
            </>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="m-5 rounded-xl border-2 border-dashed border-[var(--line-strong)] bg-[var(--bg-elevated)] p-12 text-center cursor-pointer hover:border-[var(--accent2)] transition-colors"
            >
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--panel2)] text-[var(--accent2)]">
                <Maximize2 className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-base font-extrabold text-[var(--text)]">
                Drop an image here or click to resize
              </h3>
              <p className="mt-1 text-xs font-bold text-[var(--muted)] max-w-md mx-auto">
                Choose a creator preset or enter custom pixels with Cover, Contain, Stretch, Rotate, and Mirror modes.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

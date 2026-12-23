import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Gauge,
  Upload,
} from 'lucide-react';
import { validateClientImageFile } from '../config/planLimits';
import type { HandoffImageAsset, ToolsSubTab } from '../types';
import {
  compressToTargetFileSize,
  fetchLocalAssetAsFile,
  formatBytes,
  formatPercentSaved,
  stripExtension,
  triggerBlobDownload,
} from '../utils/media';
import sampleBannerImg from '../assets/images/sample_channel_banner_1797338286121.jpg';

interface FileSizeCompressorProps {
  handoffAsset?: HandoffImageAsset | null;
  onClearHandoff?: () => void;
  onHandoffToTool?: (tab: ToolsSubTab, asset: HandoffImageAsset) => void;
  onRecordActivity: (payload: {
    toolName: string;
    summary: string;
    inputBytes: number;
    outputBytes: number;
    itemCount: number;
  }) => void;
}

const TARGET_PRESETS = [
  { label: 'YouTube Thumbnail (< 2 MB)', kb: 1950 },
  { label: 'Channel Banner (< 6 MB)', kb: 5800 },
  { label: 'Web Embed (< 500 KB)', kb: 500 },
  { label: 'Lightweight (< 150 KB)', kb: 150 },
];

export function FileSizeCompressor({
  handoffAsset,
  onClearHandoff,
  onHandoffToTool,
  onRecordActivity,
}: FileSizeCompressorProps) {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [targetKb, setTargetKb] = useState<number>(1950);
  const [format, setFormat] = useState<'image/jpeg' | 'image/webp'>('image/jpeg');
  const [allowDownscale, setAllowDownscale] = useState(true);
  const [solving, setSolving] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    blob: Blob;
    url: string;
    width: number;
    height: number;
    qualityUsed: number;
    iterations: number;
    metTarget: boolean;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const resultUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  const runTargetSolver = async (
    file: File,
    kb = targetKb,
    fmt = format,
    downscale = allowDownscale,
  ) => {
    setSolving(true);
    setError(null);
    try {
      const targetBytes = Math.max(10 * 1024, Math.round(kb * 1024));
      const solved = await compressToTargetFileSize(file, {
        targetBytes,
        format: fmt,
        allowDownscale: downscale,
      });
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = solved.url;
      setResult(solved);

      onRecordActivity({
        toolName: 'size_target',
        summary: `Solved ${file.name} to ${formatBytes(solved.blob.size)} (target <= ${kb} KB)`,
        inputBytes: file.size,
        outputBytes: solved.blob.size,
        itemCount: 1,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compress to target file size.');
    } finally {
      setSolving(false);
    }
  };

  const handleSelectFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const validationError = await validateClientImageFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    setSourceFile(file);
    void runTargetSolver(file);
  };

  useEffect(() => {
    if (handoffAsset?.file) {
      void handleSelectFile(handoffAsset.file);
      onClearHandoff?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoffAsset]);

  const handleLoadSample = async () => {
    try {
      const sample = await fetchLocalAssetAsFile(
        sampleBannerImg,
        'channel-studio-banner.jpg',
      );
      await handleSelectFile(sample);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sample banner.');
    }
  };

  const handleDownload = () => {
    if (!result || !sourceFile) return;
    const ext = format === 'image/webp' ? 'webp' : 'jpg';
    triggerBlobDownload(result.blob, `${stripExtension(sourceFile.name)}-${targetKb}kb.${ext}`);
  };

  const handleHandoff = (tab: ToolsSubTab) => {
    if (!result || !sourceFile || !onHandoffToTool) return;
    const ext = format === 'image/webp' ? 'webp' : 'jpg';
    const nextFile = new File(
      [result.blob],
      `${stripExtension(sourceFile.name)}-${targetKb}kb.${ext}`,
      { type: format },
    );
    const url = URL.createObjectURL(nextFile);
    onHandoffToTool(tab, {
      file: nextFile,
      url,
      name: nextFile.name,
    });
  };

  return (
    <div className="space-y-5">
      <div className="snap-card p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-[var(--text)]">
              Target File Size Compressor
            </h2>
            <p className="mt-0.5 text-xs font-bold text-[var(--text-secondary)]">
              Binary-search encoder hits your exact KB/MB upload limit cleanly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleLoadSample()}
              className="snap-secondary-btn px-3.5 py-2 text-xs font-bold whitespace-nowrap cursor-pointer min-h-[38px]"
            >
              Load Sample Asset
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="snap-primary-btn inline-flex items-center gap-2 px-4 py-2 text-xs whitespace-nowrap cursor-pointer min-h-[38px]"
            >
              <Upload className="h-3.5 w-3.5" />
              Select Image
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                void handleSelectFile(e.target.files?.[0]);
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
          <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--text)]">
            <Gauge className="h-4 w-4 text-[var(--accent2)]" />
            <span>Exact Byte Budget</span>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-bold text-[var(--muted)]">
              Platform Upload Presets
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {TARGET_PRESETS.map((preset) => {
                const active = targetKb === preset.kb;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setTargetKb(preset.kb);
                      if (sourceFile) void runTargetSolver(sourceFile, preset.kb, format, allowDownscale);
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

          <div className="space-y-1.5">
            <label
              htmlFor="target-kb-input"
              className="block text-xs font-bold text-[var(--muted)]"
            >
              Custom Max File Size (KB)
            </label>
            <div className="snap-input flex items-center overflow-hidden">
              <input
                id="target-kb-input"
                type="number"
                min={10}
                max={25000}
                value={targetKb}
                onChange={(e) => setTargetKb(Math.max(10, Number(e.target.value) || 10))}
                className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm font-mono font-bold tabular-nums text-[var(--text)] focus:outline-none"
              />
              <span className="border-l border-[var(--line)] px-3 py-2 text-xs font-mono font-bold text-[var(--muted)]">
                KB ({(targetKb / 1024).toFixed(2)} MB)
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-[var(--muted)]">
              Output Format
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
              {(
                [
                  { val: 'image/jpeg', label: 'JPEG (Universal)' },
                  { val: 'image/webp', label: 'WebP (Smallest)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => {
                    setFormat(opt.val);
                    if (sourceFile) void runTargetSolver(sourceFile, targetKb, opt.val, allowDownscale);
                  }}
                  className={`rounded-lg py-1.5 text-xs font-bold cursor-pointer min-h-[34px] transition-colors ${
                    format === opt.val
                      ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                      : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs font-bold text-[var(--text)] cursor-pointer">
            <input
              type="checkbox"
              checked={allowDownscale}
              onChange={(e) => {
                const next = e.target.checked;
                setAllowDownscale(next);
                if (sourceFile) void runTargetSolver(sourceFile, targetKb, format, next);
              }}
              className="h-4 w-4 rounded accent-[#149e99]"
            />
            <span>Allow progressive downscaling if quality reduction alone exceeds target</span>
          </label>

          <button
            type="button"
            disabled={!sourceFile || solving}
            onClick={() => sourceFile && void runTargetSolver(sourceFile)}
            className="snap-primary-btn w-full px-4 py-2.5 text-sm disabled:opacity-40 cursor-pointer min-h-[42px]"
          >
            {solving ? 'Solving Optimal Quality...' : `Compress Under ${targetKb} KB`}
          </button>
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
            void handleSelectFile(e.dataTransfer.files?.[0]);
          }}
          className={`xl:col-span-7 snap-card overflow-hidden transition-colors ${
            isDragging ? 'ring-2 ring-[var(--accent2)] bg-[var(--accent-soft)]' : ''
          }`}
        >
          {sourceFile && result ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3.5">
                <div className="flex items-center gap-2 min-w-0">
                  {result.metTarget ? (
                    <CheckCircle2 className="h-4 w-4 text-[var(--green)] shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                  )}
                  <span className="text-sm font-extrabold text-[var(--text)] truncate">
                    {result.metTarget
                      ? `Target met: ${formatBytes(result.blob.size)} (${formatPercentSaved(sourceFile.size, result.blob.size)})`
                      : `Smallest achievable: ${formatBytes(result.blob.size)}`}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onHandoffToTool && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleHandoff('resize')}
                        className="snap-secondary-btn inline-flex items-center gap-1 px-2.5 py-2 text-xs font-bold cursor-pointer min-h-[36px]"
                      >
                        Resize <ArrowRight className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleHandoff('safezone')}
                        className="snap-secondary-btn inline-flex items-center gap-1 px-2.5 py-2 text-xs font-bold cursor-pointer min-h-[36px]"
                      >
                        Safe-Zone <ArrowRight className="h-3 w-3" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="snap-primary-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs whitespace-nowrap cursor-pointer min-h-[36px]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                </div>
              </div>

              <div className="aspect-video w-full bg-[var(--bg-elevated)] relative">
                <img
                  src={result.url}
                  alt="Compressed target-size output preview"
                  className="h-full w-full object-contain"
                />
                {isDragging && (
                  <div className="absolute inset-0 grid place-items-center bg-black/55 text-xs font-extrabold text-white">
                    Drop new image to replace
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 divide-x divide-[var(--line)] border-t border-[var(--line)] sm:grid-cols-4">
                <div className="p-4">
                  <div className="text-xs font-bold text-[var(--muted)]">Original Size</div>
                  <div className="mt-1 text-sm font-mono font-bold tabular-nums text-[var(--text)]">
                    {formatBytes(sourceFile.size)}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs font-bold text-[var(--muted)]">Final Size</div>
                  <div className="mt-1 text-sm font-mono font-bold tabular-nums text-[var(--green)]">
                    {formatBytes(result.blob.size)}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs font-bold text-[var(--muted)]">Solved Quality</div>
                  <div className="mt-1 text-sm font-mono font-bold tabular-nums text-[var(--text)]">
                    {result.qualityUsed}% ({result.iterations} passes)
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs font-bold text-[var(--muted)]">Output Dimensions</div>
                  <div className="mt-1 text-sm font-mono font-bold tabular-nums text-[var(--text)]">
                    {result.width}×{result.height}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="m-5 rounded-xl border-2 border-dashed border-[var(--line-strong)] bg-[var(--bg-elevated)] p-12 text-center cursor-pointer hover:border-[var(--accent2)] transition-colors"
            >
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--panel2)] text-[var(--accent2)]">
                <Gauge className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-base font-extrabold text-[var(--text)]">
                Drop an image here or click to select
              </h3>
              <p className="mt-1 text-xs font-bold text-[var(--muted)] max-w-md mx-auto">
                Upload an oversized PNG or 4K photo, pick a target byte limit, and the binary-search encoder will fit it cleanly.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

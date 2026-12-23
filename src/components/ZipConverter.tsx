import { useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  Download,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  PackageOpen,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatBytes, formatPercentSaved, triggerBlobDownload } from '../utils/media';

interface QueuedZipItem {
  id: string;
  file: File;
  archivePath: string;
}

interface ExtractedZipEntry {
  id: string;
  path: string;
  sizeHint: number | null;
  entry: JSZip.JSZipObject;
}

interface ZipConverterProps {
  onRecordActivity: (payload: {
    toolName: string;
    summary: string;
    inputBytes: number;
    outputBytes: number;
    itemCount: number;
  }) => void;
}

function sanitizeZipEntryPath(rawPath: string, fallbackName: string): string {
  const safeFallback = fallbackName.replace(/[\\/]+/g, '_').trim() || 'file';
  const cleaned = rawPath
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..')
    .join('/');
  return cleaned || safeFallback;
}

export function ZipConverter({ onRecordActivity }: ZipConverterProps) {
  const [mode, setMode] = useState<'create' | 'extract'>('create');
  const [items, setItems] = useState<QueuedZipItem[]>([]);
  const [archiveName, setArchiveName] = useState('youtube-project-assets');
  const [wrapInRootFolder, setWrapInRootFolder] = useState(false);
  const [compressionLevel, setCompressionLevel] = useState<number>(6);
  const [building, setBuilding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [lastOutput, setLastOutput] = useState<{
    filename: string;
    inputBytes: number;
    outputBytes: number;
    count: number;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Extract / Inspect mode state
  const [openedZipName, setOpenedZipName] = useState<string | null>(null);
  const [openedEntries, setOpenedEntries] = useState<ExtractedZipEntry[]>([]);
  const [loadingZip, setLoadingZip] = useState(false);
  const [extractingId, setExtractingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const extractInputRef = useRef<HTMLInputElement>(null);

  const addFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const incoming: QueuedZipItem[] = Array.from(fileList).map((file, idx) => {
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
      const cleanRel = sanitizeZipEntryPath(rel && rel.length > 0 ? rel : file.name, file.name);
      return {
        id: `${file.name}-${file.size}-${Date.now()}-${idx}`,
        file,
        archivePath: cleanRel,
      };
    });
    setItems((prev) => [...prev, ...incoming]);
  };

  const totalInputBytes = items.reduce((sum, item) => sum + item.file.size, 0);

  const updateArchivePath = (id: string, nextPath: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, archivePath: nextPath } : item)),
    );
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleBuildZip = async () => {
    if (items.length === 0) return;
    setBuilding(true);
    setProgress(0);
    setError(null);

    try {
      const zip = new JSZip();
      const seenPaths = new Set<string>();
      const folderPrefix = sanitizeZipEntryPath(
        archiveName.trim().replace(/\.zip$/i, '') || 'snapthumb-archive',
        'snapthumb-archive',
      );

      for (const item of items) {
        let cleanPath = sanitizeZipEntryPath(item.archivePath, item.file.name);
        if (wrapInRootFolder) {
          cleanPath = `${folderPrefix}/${cleanPath}`;
        }
        if (seenPaths.has(cleanPath)) {
          const dotIdx = cleanPath.lastIndexOf('.');
          const suffix = `-${seenPaths.size + 1}`;
          cleanPath =
            dotIdx > 0
              ? `${cleanPath.slice(0, dotIdx)}${suffix}${cleanPath.slice(dotIdx)}`
              : `${cleanPath}${suffix}`;
        }
        seenPaths.add(cleanPath);
        zip.file(cleanPath, item.file);
      }

      const blob = await zip.generateAsync(
        {
          type: 'blob',
          compression: compressionLevel === 0 ? 'STORE' : 'DEFLATE',
          compressionOptions: { level: Math.max(1, compressionLevel) },
        },
        (meta) => {
          setProgress(Math.round(meta.percent));
        },
      );

      const safeName = `${folderPrefix}.zip`;
      triggerBlobDownload(blob, safeName);

      setLastOutput({
        filename: safeName,
        inputBytes: totalInputBytes,
        outputBytes: blob.size,
        count: items.length,
      });

      onRecordActivity({
        toolName: 'zip_converter',
        summary: `Created ${safeName} (${items.length} files)`,
        inputBytes: totalInputBytes,
        outputBytes: blob.size,
        itemCount: items.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build ZIP archive.');
    } finally {
      setBuilding(false);
    }
  };

  const handleOpenZipFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setLoadingZip(true);
    try {
      const zip = await JSZip.loadAsync(file);
      const list: ExtractedZipEntry[] = [];
      let idx = 0;
      zip.forEach((relativePath, entry) => {
        if (entry.dir) return;
        const internalData = (
          entry as unknown as { _data?: { uncompressedSize?: number } }
        )._data;
        list.push({
          id: `entry-${idx++}`,
          path: sanitizeZipEntryPath(relativePath, `entry-${idx}`),
          sizeHint:
            typeof internalData?.uncompressedSize === 'number'
              ? internalData.uncompressedSize
              : null,
          entry,
        });
      });
      setOpenedZipName(file.name);
      setOpenedEntries(list);
      onRecordActivity({
        toolName: 'zip_extractor',
        summary: `Inspected ${file.name} (${list.length} files)`,
        inputBytes: file.size,
        outputBytes: 0,
        itemCount: list.length,
      });
    } catch {
      setError('Could not read this file as a valid .ZIP archive.');
      setOpenedZipName(null);
      setOpenedEntries([]);
    } finally {
      setLoadingZip(false);
    }
  };

  const handleDownloadEntry = async (item: ExtractedZipEntry) => {
    setExtractingId(item.id);
    setError(null);
    try {
      const blob = await item.entry.async('blob');
      const basename = item.path.split('/').pop() || 'extracted-file';
      triggerBlobDownload(blob, basename);
    } catch {
      setError(`Failed to extract ${item.path}.`);
    } finally {
      setExtractingId(null);
    }
  };

  const addStarterManifest = () => {
    const readme = new File(
      [
        `SnapThumb Creator Asset Pack\nGenerated: ${new Date().toISOString()}\n\nSuggested Folder Structure:\n- 01_Thumbnails/\n- 02_Audio_SFX/\n- 03_B_Roll/\n- 04_Scripts/\n`,
      ],
      'README-project-notes.txt',
      { type: 'text/plain' },
    );
    const checklist = new File(
      [
        JSON.stringify(
          {
            checklist: [
              'Thumbnail under 2 MB (1280x720)',
              'Title under 60 characters for mobile safety',
              '00:00 Intro chapter added',
              'Pinned comment link ready',
            ],
          },
          null,
          2,
        ),
      ],
      'upload-checklist.json',
      { type: 'application/json' },
    );
    setItems((prev) => [
      ...prev,
      { id: `starter-1-${Date.now()}`, file: readme, archivePath: readme.name },
      { id: `starter-2-${Date.now()}`, file: checklist, archivePath: `docs/${checklist.name}` },
    ]);
  };

  return (
    <div className="space-y-5">
      <div className="snap-card p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-[var(--text)]">
              File to ZIP &amp; Archive Extractor
            </h2>
            <p className="mt-0.5 text-xs font-bold text-[var(--text-secondary)]">
              Bundle creator assets with clean folder paths or inspect and extract existing .ZIP packs locally.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('create');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer min-h-[34px] transition-colors ${
                  mode === 'create'
                    ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                    : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <Archive className="h-3.5 w-3.5" />
                Create .ZIP
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('extract');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer min-h-[34px] transition-colors ${
                  mode === 'extract'
                    ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                    : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <PackageOpen className="h-3.5 w-3.5" />
                Open &amp; Extract
              </button>
            </div>

            {mode === 'create' && (
              <button
                type="button"
                onClick={addStarterManifest}
                className="snap-secondary-btn inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
              >
                Add Sample Creator Files
              </button>
            )}
          </div>
        </div>

        {mode === 'create' ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              addFiles(e.dataTransfer.files);
            }}
            className={`mt-5 rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
              isDragging
                ? 'border-[var(--accent2)] bg-[var(--accent-soft)]'
                : 'border-[var(--line-strong)] bg-[var(--bg-elevated)]'
            }`}
          >
            <Upload className="mx-auto h-8 w-8 text-[var(--accent2)]" />
            <p className="mt-3 text-sm font-extrabold text-[var(--text)]">
              Drop any files here to pack into a ZIP archive
            </p>
            <p className="mt-1 text-xs font-bold text-[var(--muted)]">
              Supports video clips, PSDs, images, audio stems, LUTs, captions (.srt), and folders
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="snap-primary-btn inline-flex items-center gap-2 px-4 py-2 text-xs whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                Choose Files
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="snap-secondary-btn inline-flex items-center gap-2 px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Choose Folder
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              {...({ webkitdirectory: '' } as Record<string, string>)}
              className="hidden"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleOpenZipFile(e.dataTransfer.files?.[0]);
            }}
            className={`mt-5 rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
              isDragging
                ? 'border-[var(--accent2)] bg-[var(--accent-soft)]'
                : 'border-[var(--line-strong)] bg-[var(--bg-elevated)]'
            }`}
          >
            <FolderOpen className="mx-auto h-8 w-8 text-[var(--accent2)]" />
            <p className="mt-3 text-sm font-extrabold text-[var(--text)]">
              Drop a .ZIP archive here to browse &amp; extract individual files
            </p>
            <p className="mt-1 text-xs font-bold text-[var(--muted)]">
              100% client-side extraction — safe path sanitization prevents folder traversal.
            </p>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => extractInputRef.current?.click()}
                className="snap-primary-btn inline-flex items-center gap-2 px-4 py-2 text-xs whitespace-nowrap cursor-pointer min-h-[38px]"
              >
                <PackageOpen className="h-3.5 w-3.5" />
                {loadingZip ? 'Reading Archive...' : 'Select .ZIP File'}
              </button>
              <input
                ref={extractInputRef}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={(e) => {
                  void handleOpenZipFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs font-bold text-rose-600 dark:text-rose-300 break-words"
          >
            {error}
          </div>
        )}
      </div>

      {mode === 'create' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8 snap-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-3.5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--text)]">
                <span>Archive Queue</span>
                <span className="text-xs font-bold font-mono tabular-nums text-[var(--muted)]">
                  {items.length} {items.length === 1 ? 'file' : 'files'} · {formatBytes(totalInputBytes)}
                </span>
              </div>
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={() => setItems([])}
                  className="text-xs font-bold text-[var(--muted)] hover:text-rose-600 dark:hover:text-rose-300 whitespace-nowrap cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>

            {items.length === 0 ? (
              <div className="p-10 text-center text-xs font-bold text-[var(--muted)]">
                No files queued yet. Drop files or select a folder above to inspect paths and build your ZIP.
              </div>
            ) : (
              <div className="divide-y divide-[var(--line)] max-h-[420px] overflow-y-auto">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-[var(--panel-hover)]/50"
                  >
                    <div className="min-w-0 flex-1">
                      <input
                        type="text"
                        value={item.archivePath}
                        onChange={(e) => updateArchivePath(item.id, e.target.value)}
                        aria-label={`Archive path for ${item.file.name}`}
                        className="w-full rounded border border-transparent hover:border-[var(--line-strong)] focus:border-[var(--accent2)] bg-transparent px-1.5 py-0.5 text-sm font-mono font-bold text-[var(--text)] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <span className="text-xs font-mono font-bold tabular-nums text-[var(--muted)]">
                        {formatBytes(item.file.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        aria-label={`Remove ${item.file.name}`}
                        className="grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 snap-card p-5 space-y-5 h-fit">
            <h3 className="text-sm font-extrabold text-[var(--text)]">
              ZIP Output Settings
            </h3>

            <div className="space-y-1.5">
              <label
                htmlFor="zip-filename"
                className="block text-xs font-bold text-[var(--muted)]"
              >
                Archive Filename
              </label>
              <div className="snap-input flex items-center overflow-hidden">
                <input
                  id="zip-filename"
                  type="text"
                  value={archiveName}
                  onChange={(e) => setArchiveName(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm font-bold text-[var(--text)] focus:outline-none"
                />
                <span className="border-l border-[var(--line)] px-3 py-2 text-xs font-mono font-bold text-[var(--muted)]">
                  .zip
                </span>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs font-bold text-[var(--text)] cursor-pointer">
              <input
                type="checkbox"
                checked={wrapInRootFolder}
                onChange={(e) => setWrapInRootFolder(e.target.checked)}
                className="h-4 w-4 rounded accent-[#149e99]"
              />
              <span>Wrap all files inside one root folder</span>
            </label>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[var(--muted)]">
                  DEFLATE Compression
                </span>
                <span className="font-mono tabular-nums text-[var(--text)]">
                  {compressionLevel === 0
                    ? '0 (Store Only)'
                    : compressionLevel <= 3
                      ? `${compressionLevel} (Fast)`
                      : compressionLevel <= 7
                        ? `${compressionLevel} (Balanced)`
                        : `${compressionLevel} (Maximum)`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={9}
                step={1}
                value={compressionLevel}
                onChange={(e) => setCompressionLevel(Number(e.target.value))}
                className="w-full accent-[#149e99] cursor-pointer"
              />
              <div className="flex justify-between text-xs text-[var(--muted)] font-mono font-bold">
                <span>0 Store</span>
                <span>6 Default</span>
                <span>9 Max</span>
              </div>
            </div>

            <button
              type="button"
              disabled={items.length === 0 || building}
              onClick={() => void handleBuildZip()}
              className="snap-primary-btn inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm disabled:opacity-50 whitespace-nowrap cursor-pointer min-h-[42px]"
            >
              <Archive className="h-4 w-4" />
              {building ? `Compressing (${progress}%)...` : 'Convert & Download .ZIP'}
            </button>

            {building && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className="h-full rounded-full bg-[var(--accent2)] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            )}

            {lastOutput && (
              <div className="border-t border-[var(--line)] pt-4 space-y-1 text-xs">
                <div className="font-extrabold text-[var(--green)] truncate">
                  Built {lastOutput.filename}
                </div>
                <div className="font-mono font-bold tabular-nums text-[var(--muted)]">
                  {formatBytes(lastOutput.inputBytes)} {'->'} {formatBytes(lastOutput.outputBytes)} (
                  {formatPercentSaved(lastOutput.inputBytes, lastOutput.outputBytes)})
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="snap-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-3.5">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--text)] min-w-0">
              <PackageOpen className="h-4 w-4 text-[var(--accent2)] shrink-0" />
              <span className="truncate">
                {openedZipName ? openedZipName : 'Archive Contents'}
              </span>
              {openedZipName && (
                <span className="text-xs font-mono font-bold text-[var(--muted)] shrink-0">
                  ({openedEntries.length} {openedEntries.length === 1 ? 'file' : 'files'})
                </span>
              )}
            </div>
            {openedZipName && (
              <button
                type="button"
                onClick={() => {
                  setOpenedZipName(null);
                  setOpenedEntries([]);
                }}
                className="text-xs font-bold text-[var(--muted)] hover:text-rose-500 cursor-pointer"
              >
                Close Archive
              </button>
            )}
          </div>

          {openedEntries.length === 0 ? (
            <div className="p-10 text-center text-xs font-bold text-[var(--muted)]">
              {openedZipName
                ? 'This archive contains no extractable files.'
                : 'Select or drop a .ZIP file above to inspect and download files individually.'}
            </div>
          ) : (
            <div className="divide-y divide-[var(--line)] max-h-[460px] overflow-y-auto">
              {openedEntries.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[var(--panel-hover)]/50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-sm font-mono font-bold text-[var(--text)] truncate">
                      {item.path}
                    </div>
                    {item.sizeHint !== null && (
                      <div className="text-[11px] font-mono font-bold text-[var(--muted)]">
                        Uncompressed: {formatBytes(item.sizeHint)}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={extractingId === item.id}
                    onClick={() => void handleDownloadEntry(item)}
                    className="snap-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold shrink-0 cursor-pointer min-h-[34px]"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--accent2)]" />
                    {extractingId === item.id ? 'Extracting...' : 'Extract'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

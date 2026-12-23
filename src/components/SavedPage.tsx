import { useState } from 'react';
import {
  Activity,
  Bookmark,
  Bot,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  LogIn,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { FREE_PLAN_LIMITS } from '../config/planLimits';
import type {
  ActivityLogRow,
  HandoffImageAsset,
  MediaPresetRow,
  PlanUsage,
  SavedSubTab,
  SavedThumbnailRow,
  WorkspaceStats,
} from '../types';
import { formatBytes } from '../utils/media';
import { sanitizeSafeExternalHref } from '../utils/urlSafety';
import { PageHeader } from './PageHeader';

interface SavedPageProps {
  isAuthenticated: boolean;
  stats: WorkspaceStats | null;
  planUsage: PlanUsage | null;
  savedThumbnails: SavedThumbnailRow[];
  presets: MediaPresetRow[];
  activityLogs: ActivityLogRow[];
  onSignIn: () => void;
  onDeleteThumbnail: (id: number) => Promise<void>;
  onDeletePreset: (id: number) => Promise<void>;
  onOpenInspector: (videoId: string) => void;
  onAnalyzeAsset: (asset: HandoffImageAsset) => void;
}

export function SavedPage({
  isAuthenticated,
  stats,
  planUsage,
  savedThumbnails,
  presets,
  activityLogs,
  onSignIn,
  onDeleteThumbnail,
  onDeletePreset,
  onOpenInspector,
  onAnalyzeAsset,
}: SavedPageProps) {
  const [subTab, setSubTab] = useState<SavedSubTab>('thumbnails');
  const [librarySearch, setLibrarySearch] = useState('');
  const [resolutionFilter, setResolutionFilter] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const uniqueResolutions = Array.from(
    new Set(savedThumbnails.map((item) => item.resolution).filter(Boolean)),
  );

  const filteredThumbnails = savedThumbnails.filter((item) => {
    if (resolutionFilter !== 'all' && item.resolution !== resolutionFilter) return false;
    const q = librarySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.videoId.toLowerCase().includes(q) ||
      item.authorName.toLowerCase().includes(q) ||
      item.notes.toLowerCase().includes(q)
    );
  });

  const handleCopyLink = async (item: SavedThumbnailRow) => {
    try {
      await navigator.clipboard.writeText(item.videoUrl || `https://youtu.be/${item.videoId}`);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard optional
    }
  };

  const handleAnalyzeSaved = async (item: SavedThumbnailRow) => {
    try {
      const imgUrl = `/api/thumbnail/download?videoId=${encodeURIComponent(item.videoId)}&variant=${encodeURIComponent(item.resolution)}&inline=1`;
      const res = await fetch(imgUrl);
      const blob = await res.blob();
      const file = new File([blob], `${item.videoId}-${item.resolution}.jpg`, {
        type: 'image/jpeg',
      });
      onAnalyzeAsset({
        name: item.title || `${item.videoId}.jpg`,
        url: URL.createObjectURL(file),
        file,
      });
    } catch {
      onOpenInspector(item.videoId);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Bookmark}
        title={`Saved Thumbnails (${savedThumbnails.length})`}
        actions={
          !isAuthenticated ? (
            <button
              type="button"
              onClick={onSignIn}
              className="snap-primary-btn px-4 py-2.5 text-xs inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--line)] bg-[var(--panel2)] px-4 py-2 text-xs">
              <div>
                <div className="text-xs font-semibold text-[var(--muted)]">Library Storage</div>
                <div className="font-mono font-bold tabular-nums text-[var(--text)]">
                  {formatBytes(planUsage?.libraryBytesUsed ?? 0)} / {FREE_PLAN_LIMITS.savedLibraryMaxMb} MB
                </div>
              </div>
              <div className="h-7 w-px bg-[var(--line)]" />
              <div>
                <div className="text-xs font-semibold text-[var(--muted)]">Bytes Saved</div>
                <div className="font-mono font-bold tabular-nums text-[var(--text)]">
                  {formatBytes(stats?.totalBytesSaved ?? 0)}
                </div>
              </div>
              <div className="h-7 w-px bg-[var(--line)]" />
              <div>
                <div className="text-xs font-semibold text-[var(--muted)]">Presets</div>
                <div className="font-mono font-bold tabular-nums text-[var(--text)]">
                  {presets.length}
                </div>
              </div>
            </div>
          )
        }
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="inline-flex flex-wrap gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
            <button
              type="button"
              onClick={() => setSubTab('thumbnails')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors min-h-[36px] ${
                subTab === 'thumbnails'
                  ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                  : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              Saved Thumbnails ({savedThumbnails.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('activity')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors min-h-[36px] ${
                subTab === 'activity'
                  ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                  : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              Presets &amp; Activity ({presets.length})
            </button>
          </div>

          {subTab === 'thumbnails' && savedThumbnails.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {uniqueResolutions.length > 1 && (
                <select
                  aria-label="Filter by resolution"
                  value={resolutionFilter}
                  onChange={(e) => setResolutionFilter(e.target.value)}
                  className="snap-input px-3 py-2 text-xs font-semibold"
                >
                  <option value="all">All Sizes</option>
                  {uniqueResolutions.map((res) => (
                    <option key={res} value={res}>
                      {res}
                    </option>
                  ))}
                </select>
              )}
              <div className="relative flex-1 sm:flex-none sm:w-64 min-w-[180px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  type="text"
                  value={librarySearch}
                  onChange={(e) => setLibrarySearch(e.target.value)}
                  placeholder="Filter saved thumbnails..."
                  className="snap-input w-full py-2 pl-9 pr-8 text-xs"
                />
                {librarySearch && (
                  <button
                    type="button"
                    onClick={() => setLibrarySearch('')}
                    aria-label="Clear filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </PageHeader>

      {subTab === 'thumbnails' && (
        <section className="snap-card p-5">
          {!isAuthenticated ? (
            <div className="py-12 text-center space-y-3">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]">
                <Bookmark className="h-6 w-6" />
              </div>
              <div className="text-sm font-bold text-[var(--text)]">
                Sign in to view your saved thumbnails
              </div>
              <p className="text-xs text-[var(--muted)] max-w-md mx-auto">
                Keep your favorite YouTube thumbnails, notes, and custom resolution variants synced across devices.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="snap-primary-btn px-5 py-2.5 text-xs inline-flex items-center gap-2 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign in
              </button>
            </div>
          ) : filteredThumbnails.length === 0 ? (
            <div className="py-12 text-center space-y-2.5">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--panel2)] text-[var(--muted)]">
                <Bookmark className="h-5 w-5" />
              </div>
              <div className="text-sm font-bold text-[var(--text)]">
                {savedThumbnails.length === 0
                  ? 'No saved thumbnails yet'
                  : 'No saved thumbnails match your filter'}
              </div>
              <p className="text-xs text-[var(--muted)] max-w-sm mx-auto">
                Grab any video on Home and click &ldquo;Save Thumbnail to Cloud Library&rdquo; to organize it here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredThumbnails.map((item) => (
                <div
                  key={item.id}
                  className="snap-card-interactive overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-video bg-black/50 overflow-hidden">
                    <img
                      src={`/api/thumbnail/download?videoId=${encodeURIComponent(item.videoId)}&variant=${encodeURIComponent(item.resolution)}&inline=1`}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                    />
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                      <div
                        data-no-translate="true"
                        className="text-xs font-bold text-[var(--text)] line-clamp-2 leading-snug"
                      >
                        {item.title}
                      </div>
                      <div className="text-xs font-mono text-[var(--muted)] truncate">
                        {item.authorName} · {item.resolution}
                      </div>
                      {item.notes && (
                        <p data-no-translate="true" className="text-xs text-[var(--text)]/85 line-clamp-2">
                          {item.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--line)]">
                      <div className="flex items-center gap-3 text-xs">
                        <a
                          href={`/api/thumbnail/download?videoId=${encodeURIComponent(item.videoId)}&variant=${encodeURIComponent(item.resolution)}`}
                          className="inline-flex items-center gap-1 font-bold text-[var(--accent2)] hover:underline min-h-[32px]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          JPG
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleAnalyzeSaved(item)}
                          className="inline-flex items-center gap-1 font-bold text-[var(--text)] hover:text-[var(--accent2)] cursor-pointer min-h-[32px]"
                        >
                          <Bot className="h-3 w-3 text-[var(--accent2)]" />
                          Ask Bot
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInspector(item.videoId)}
                          className="inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer min-h-[32px]"
                        >
                          <Eye className="h-3 w-3" />
                          Details
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleCopyLink(item)}
                          aria-label={`Copy link for ${item.title}`}
                          title="Copy YouTube link"
                          className="grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--panel-hover)] hover:text-[var(--accent2)] cursor-pointer"
                        >
                          {copiedId === item.id ? (
                            <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <a
                          href={sanitizeSafeExternalHref(item.videoUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${item.title} on YouTube`}
                          className="grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--panel-hover)] hover:text-[var(--text)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => void onDeleteThumbnail(item.id)}
                          aria-label={`Remove ${item.title}`}
                          className="grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {subTab === 'activity' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 snap-card p-5 space-y-3 h-fit">
            <h2 className="text-base font-bold text-[var(--text)]">
              Saved Media Presets (<span className="tabular-nums">{presets.length}</span>)
            </h2>
            {!isAuthenticated ? (
              <p className="text-xs text-[var(--muted)]">
                Sign in to view your compression and W×H resize presets.
              </p>
            ) : presets.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">
                Save custom presets inside Compression or Width × Height Changer to manage them here.
              </p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {presets.map((preset) => (
                  <div
                    key={preset.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs min-w-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div data-no-translate="true" className="font-bold text-[var(--text)] truncate">
                        {preset.name}
                      </div>
                      <div className="font-mono text-xs text-[var(--muted)] break-all line-clamp-2">
                        {preset.toolType} · {JSON.stringify(preset.configJson)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeletePreset(preset.id)}
                      aria-label={`Delete preset ${preset.name}`}
                      className="grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 snap-card overflow-hidden min-w-0">
            <div className="border-b border-[var(--line)] px-5 py-3.5">
              <h2 className="text-base font-bold text-[var(--text)]">
                Recent Tool Activity (<span className="tabular-nums">{activityLogs.length}</span>)
              </h2>
            </div>
            {!isAuthenticated ? (
              <div className="p-6 text-xs text-[var(--muted)]">
                Sign in to track ZIP exports, SnapThumb Bot chats, compressions, and resizes.
              </div>
            ) : activityLogs.length === 0 ? (
              <div className="p-6 text-xs text-[var(--muted)]">
                Activity from SnapThumb Bot, thumbnail grabs, ZIP bundles, and resizes appears here.
              </div>
            ) : (
              <div className="divide-y divide-[var(--line)] max-h-96 overflow-y-auto">
                {activityLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-4 px-5 py-3 text-xs min-w-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[var(--text)] truncate">
                        {log.summary}
                      </div>
                      <div className="font-mono text-xs text-[var(--muted)] truncate">
                        {log.toolName} · {new Date(log.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums text-[var(--accent2)] shrink-0">
                      {log.outputBytes > 0 ? formatBytes(log.outputBytes) : 'Done'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

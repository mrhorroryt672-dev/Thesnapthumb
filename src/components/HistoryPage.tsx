import { useState } from 'react';
import { History as HistoryIcon, LogIn, Search, Trash2, X } from 'lucide-react';
import { FREE_PLAN_LIMITS, isWithinRetentionDays } from '../config/planLimits';
import type { LookupHistoryRow } from '../types';
import { PageHeader } from './PageHeader';

interface HistoryPageProps {
  items: LookupHistoryRow[];
  isAuthenticated: boolean;
  confirmClear: boolean;
  onViewInHome: (videoId: string) => void;
  onRemoveItem: (item: LookupHistoryRow) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onSignIn: () => void;
}

export function HistoryPage({
  items,
  isAuthenticated,
  confirmClear,
  onViewInHome,
  onRemoveItem,
  onClearHistory,
  onSignIn,
}: HistoryPageProps) {
  const [query, setQuery] = useState('');
  const [pendingConfirmClear, setPendingConfirmClear] = useState(false);

  const recentItems = items.filter((item) => isWithinRetentionDays(item.lookedUpAt));
  const filtered = recentItems.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      (item.title || '').toLowerCase().includes(q) ||
      item.videoId.toLowerCase().includes(q)
    );
  });

  const handleClearClick = async () => {
    if (confirmClear && !pendingConfirmClear) {
      setPendingConfirmClear(true);
      return;
    }
    setPendingConfirmClear(false);
    await onClearHistory();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={HistoryIcon}
        title={`Lookup History (${recentItems.length})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!isAuthenticated && (
              <button
                type="button"
                onClick={onSignIn}
                className="snap-primary-btn px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[38px]"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign in to Sync
              </button>
            )}
            {items.length > 0 && !pendingConfirmClear && (
              <button
                type="button"
                onClick={() => void handleClearClick()}
                className="snap-secondary-btn px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[38px] hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear history
              </button>
            )}
          </div>
        }
      >
        {items.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title or video ID..."
                className="snap-input w-full py-2 pl-9 pr-8 text-xs"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <span className="text-xs text-[var(--muted)] tabular-nums">
              Showing {filtered.length} of {recentItems.length} (last {FREE_PLAN_LIMITS.historyRetentionDays} days)
            </span>
          </div>
        )}
      </PageHeader>

      {pendingConfirmClear && (
        <div
          role="alertdialog"
          aria-label="Confirm clear history"
          className="snap-card border-rose-500/40 bg-rose-500/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <p className="text-xs font-semibold text-rose-600 dark:text-rose-300">
            Clear all {items.length} lookup history item{items.length === 1 ? '' : 's'}? This cannot be undone.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPendingConfirmClear(false)}
              className="snap-secondary-btn px-3.5 py-2 text-xs cursor-pointer min-h-[36px]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleClearClick()}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-rose-500/50 bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer min-h-[36px]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Yes, Clear All
            </button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="snap-card p-12 text-center space-y-2.5 border-dashed">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--panel2)] text-[var(--muted)]">
            <HistoryIcon className="h-5 w-5" />
          </div>
          <div className="text-sm font-bold text-[var(--text)]">No history yet</div>
          <p className="text-xs text-[var(--muted)] max-w-sm mx-auto">
            Your thumbnail lookups from Home and Bulk will appear here automatically.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="snap-card p-10 text-center space-y-2">
          <div className="text-sm font-bold text-[var(--text)]">No matching lookups</div>
          <p className="text-xs text-[var(--muted)]">
            Try a different title or video ID keyword.
          </p>
        </div>
      ) : (
        <section className="snap-card p-4 sm:p-5 space-y-2.5">
          {filtered.map((item) => (
            <div
              key={`${item.videoId}-${item.id ?? item.lookedUpAt}`}
              className="snap-card-inner p-3 flex flex-col sm:flex-row sm:items-center gap-3.5 min-w-0"
            >
              <img
                src={`/api/thumbnail/download?videoId=${encodeURIComponent(item.videoId)}&variant=hqdefault&inline=1`}
                alt={item.title}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full sm:w-28 aspect-video rounded-lg object-cover bg-black/50 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div data-no-translate="true" className="text-sm font-bold text-[var(--text)] truncate">
                  {item.title || item.videoId}
                </div>
                <div className="mt-0.5 text-xs font-mono text-[var(--muted)] truncate">
                  {item.videoId} · {new Date(item.lookedUpAt).toLocaleString()}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onViewInHome(item.videoId)}
                  className="snap-secondary-btn flex-1 sm:flex-none px-3.5 py-2 text-xs whitespace-nowrap cursor-pointer min-h-[38px]"
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => void onRemoveItem(item)}
                  aria-label={`Remove ${item.videoId}`}
                  className="snap-secondary-btn grid h-[38px] w-[38px] place-items-center text-[var(--muted)] hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

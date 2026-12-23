import {
  Bot,
  CheckCircle2,
  Clock,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Lock,
  Sparkles,
} from 'lucide-react';
import { FREE_PLAN_LIMITS, formatResetCountdown } from '../config/planLimits';
import type { PlanUsage } from '../types';
import { formatBytes } from '../utils/media';

interface PlanOverviewSectionProps {
  isAuthenticated: boolean;
  planUsage: PlanUsage | null;
  onSignIn?: () => void;
}

export function PlanOverviewSection({
  isAuthenticated,
  planUsage,
  onSignIn,
}: PlanOverviewSectionProps) {
  const aiUsed = planUsage?.aiScansUsed ?? 0;
  const aiLimit = planUsage?.aiScansLimit ?? FREE_PLAN_LIMITS.aiScansPerDay;
  const aiRemaining = Math.max(0, aiLimit - aiUsed);
  const aiPct = Math.min(100, Math.round((aiUsed / Math.max(1, aiLimit)) * 100));

  const arenaUsed = planUsage?.arenaToolsUsed ?? 0;
  const arenaLimit = planUsage?.arenaToolsLimit ?? FREE_PLAN_LIMITS.arenaToolsPerDay;
  const arenaRemaining = Math.max(0, arenaLimit - arenaUsed);
  const arenaPct = Math.min(100, Math.round((arenaUsed / Math.max(1, arenaLimit)) * 100));

  const storageUsed = planUsage?.libraryBytesUsed ?? 0;
  const storageLimit = planUsage?.libraryBytesLimit ?? FREE_PLAN_LIMITS.savedLibraryMaxBytes;
  const storagePct = Math.min(100, Math.round((storageUsed / Math.max(1, storageLimit)) * 100));

  const resetLabel = formatResetCountdown(planUsage?.aiResetAt);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Free Plan Usage Card */}
      <section className="lg:col-span-7 snap-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--green)]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Active Plan · Free
            </div>
            <h2 className="mt-1 text-lg font-bold text-[var(--text)]">
              SnapThumb Free Plan
            </h2>
          </div>
          {!isAuthenticated && onSignIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="snap-secondary-btn px-3.5 py-2 text-xs font-semibold cursor-pointer min-h-[36px]"
            >
              Sign in to track usage
            </button>
          )}
        </div>

        {/* AI Bot, Arena Studio & Storage Meters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="snap-card-inner p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-[var(--text)]">
                <Bot className="h-3.5 w-3.5 text-[var(--accent2)]" />
                Bot Chat (Daily)
              </span>
              <span className="font-mono font-bold tabular-nums text-[var(--text)]">
                {isAuthenticated ? `${aiUsed} / ${aiLimit}` : `0 / ${aiLimit}`}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  aiRemaining === 0 && isAuthenticated ? 'bg-amber-400' : 'bg-[var(--accent2)]'
                }`}
                style={{ width: `${isAuthenticated ? aiPct : 0}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--muted)]">
              <span>
                {isAuthenticated
                  ? aiRemaining === 0
                    ? 'Limit reached'
                    : `${aiRemaining} left`
                  : 'Sign in'}
              </span>
              <span className="font-mono">{resetLabel}</span>
            </div>
          </div>

          <div className="snap-card-inner p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-[var(--text)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent2)]" />
                Title Synergy (Daily)
              </span>
              <span className="font-mono font-bold tabular-nums text-[var(--text)]">
                {isAuthenticated ? `${arenaUsed} / ${arenaLimit}` : `0 / ${arenaLimit}`}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  arenaRemaining === 0 && isAuthenticated ? 'bg-amber-400' : 'bg-[var(--accent2)]'
                }`}
                style={{ width: `${isAuthenticated ? arenaPct : 0}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--muted)]">
              <span>
                {isAuthenticated
                  ? arenaRemaining === 0
                    ? 'Limit reached'
                    : `${arenaRemaining} left`
                  : 'Sign in'}
              </span>
              <span className="font-mono">{resetLabel}</span>
            </div>
          </div>

          <div className="snap-card-inner p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-[var(--text)]">
                <HardDrive className="h-3.5 w-3.5 text-[var(--accent2)]" />
                Saved Vault
              </span>
              <span className="font-mono font-bold tabular-nums text-[var(--text)]">
                {formatBytes(storageUsed)} / {FREE_PLAN_LIMITS.savedLibraryMaxMb} MB
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  storagePct >= 90 ? 'bg-rose-400' : 'bg-[var(--green)]'
                }`}
                style={{ width: `${Math.max(storageUsed > 0 ? 2 : 0, storagePct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--muted)]">
              <span>
                {isAuthenticated
                  ? `${Math.max(0, 100 - storagePct)}% free`
                  : 'Cloud SQL'}
              </span>
              <span className="font-mono tabular-nums">{storagePct}%</span>
            </div>
          </div>
        </div>

        {/* Standard Free Plan Allowances */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="snap-card-inner p-3 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--muted)]">
              <ImageIcon className="h-3.5 w-3.5 text-[var(--accent2)]" />
              Image Uploads
            </div>
            <div className="text-xs font-mono font-bold text-[var(--text)]">
              Max {FREE_PLAN_LIMITS.maxImageUploadMb} MB · {FREE_PLAN_LIMITS.maxImageDimension}×{FREE_PLAN_LIMITS.maxImageDimension}
            </div>
          </div>
          <div className="snap-card-inner p-3 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--muted)]">
              <Layers className="h-3.5 w-3.5 text-[var(--accent2)]" />
              Bulk Processing
            </div>
            <div className="text-xs font-mono font-bold text-[var(--text)]">
              Max {FREE_PLAN_LIMITS.bulkMaxBatch} videos / batch
            </div>
          </div>
          <div className="snap-card-inner p-3 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--muted)]">
              <Clock className="h-3.5 w-3.5 text-[var(--accent2)]" />
              History Retention
            </div>
            <div className="text-xs font-mono font-bold text-[var(--text)]">
              Last {FREE_PLAN_LIMITS.historyRetentionDays} days
            </div>
          </div>
        </div>
      </section>

      {/* Pro Plan — Coming Soon Card */}
      <section className="lg:col-span-5 snap-card p-5 sm:p-6 flex flex-col justify-between gap-5 border-[var(--accent-border)]/70">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-[var(--text)]">
              SnapThumb Pro
            </h2>
            <span className="inline-flex items-center rounded-md border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-extrabold tracking-wide text-[var(--accent2)] uppercase shrink-0">
              COMING SOON
            </span>
          </div>

          <p className="text-sm font-medium text-[var(--muted)] leading-relaxed">
            Unlock higher limits, more AI tools, advanced bulk processing and an ad-free experience in the future.
          </p>

          <ul className="space-y-2 pt-1 text-xs font-medium text-[var(--text)]">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent2)] shrink-0" />
              Higher daily SnapThumb Bot chat allowances
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent2)] shrink-0" />
              Expanded cloud library storage &amp; history window
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent2)] shrink-0" />
              Larger bulk thumbnail batch processing
            </li>
          </ul>
        </div>

        <div className="space-y-2 pt-2 border-t border-[var(--line)]">
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--line-strong)] bg-[var(--panel2)] px-4 py-2.5 text-xs font-bold text-[var(--muted)] cursor-not-allowed"
          >
            <Lock className="h-3.5 w-3.5" />
            Coming Soon
          </button>
          <p className="text-center text-xs font-medium text-[var(--muted)]">
            No payments or subscriptions are active right now.
          </p>
        </div>
      </section>
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Cloud,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { FREE_PLAN_LIMITS } from '../config/planLimits';
import type { CreatorUser, PageId, PlanUsage, WorkspaceStats } from '../types';
import { formatBytes } from '../utils/media';
import { PageHeader } from './PageHeader';
import { PlanOverviewSection } from './PlanOverviewSection';

interface ProfilePageProps {
  isAuthenticated: boolean;
  authLoading: boolean;
  user: CreatorUser | null;
  googlePhotoUrl?: string | null;
  stats: WorkspaceStats | null;
  planUsage: PlanUsage | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncNow: () => Promise<void>;
  onUpdateProfile: (
    displayName: string,
    channelHandle: string,
    avatarUrl?: string,
  ) => Promise<void>;
  onNavigatePage: (page: PageId) => void;
}

export function ProfilePage({
  isAuthenticated,
  authLoading,
  user,
  googlePhotoUrl,
  stats,
  planUsage,
  onSignIn,
  onSignOut,
  onSyncNow,
  onUpdateProfile,
  onNavigatePage,
}: ProfilePageProps) {
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [channelHandle, setChannelHandle] = useState(user?.channelHandle ?? '');
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(user?.displayName ?? '');
    setChannelHandle(user?.channelHandle ?? '');
  }, [user?.displayName, user?.channelHandle]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await onUpdateProfile(
        displayName.trim() || user.displayName,
        channelHandle.trim(),
      );
      setNotice('Profile saved to Cloud SQL.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setNotice(null);
    setError(null);
    try {
      await onSyncNow();
      setNotice('Workspace synced with Cloud SQL PostgreSQL.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={UserIcon}
        title="Creator Profile & Cloud Sync"
      />

      {authLoading ? (
        <div className="snap-card p-10 text-center text-sm text-[var(--muted)]">
          Checking SnapThumb session...
        </div>
      ) : !isAuthenticated || !user ? (
        <div className="snap-card p-8 sm:p-10 max-w-2xl mx-auto text-center space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]">
            <UserIcon className="h-6 w-6" />
          </div>
          <h2 className="font-display text-2xl font-bold text-[var(--text)]">
            Sign in to SnapThumb
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left pt-2">
            {[
              { icon: Cloud, title: 'Saved Library', desc: `${FREE_PLAN_LIMITS.savedLibraryMaxMb} MB cloud storage` },
              { icon: Bot, title: 'SnapThumb Bot', desc: `${FREE_PLAN_LIMITS.aiScansPerDay} free AI messages daily` },
              { icon: ShieldCheck, title: 'Email or Google', desc: 'Fast sign in' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="snap-card-inner p-3.5 space-y-1">
                  <Icon className="h-4 w-4 text-[var(--accent2)]" />
                  <div className="text-xs font-bold text-[var(--text)]">{item.title}</div>
                  <div className="text-xs text-[var(--muted)]">{item.desc}</div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onSignIn}
              className="snap-primary-btn px-6 py-3 text-sm inline-flex items-center gap-2.5 cursor-pointer min-h-[42px]"
            >
              <LogIn className="h-4 w-4" />
              Sign in or Create Account
            </button>
            <button
              type="button"
              onClick={() => onNavigatePage('settings')}
              className="snap-secondary-btn px-4 py-3 text-xs inline-flex items-center gap-1.5 cursor-pointer min-h-[42px]"
            >
              <Settings className="h-3.5 w-3.5" />
              App Settings
            </button>
          </div>
        </div>
      ) : null}

      {!authLoading && !isAuthenticated && (
        <PlanOverviewSection
          isAuthenticated={false}
          planUsage={null}
          onSignIn={onSignIn}
        />
      )}

      {!authLoading && isAuthenticated && user && (
        <div className="space-y-5">
          {/* Top Profile Summary Bar with clean Sign Out layout */}
          <div className="snap-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {user.avatarUrl || googlePhotoUrl ? (
                <img
                  src={user.avatarUrl || googlePhotoUrl || ''}
                  alt={user.displayName || 'Creator avatar'}
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-2xl object-cover border border-[var(--line)] shrink-0"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent2)] font-display text-xl font-bold shrink-0">
                  {(user.displayName || user.email || 'S').slice(0, 1).toUpperCase()}
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-bold text-[var(--text)] truncate">
                    {user.displayName || 'SnapThumb Creator'}
                  </h2>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--green)]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Cloud Synced
                  </span>
                </div>
                <div className="text-xs text-[var(--muted)] truncate">{user.email}</div>
                {user.channelHandle && (
                  <div className="text-xs font-mono text-[var(--accent2)] mt-0.5">
                    {user.channelHandle}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={syncing}
                onClick={() => void handleSync()}
                className="snap-secondary-btn px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 min-h-[38px]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing...' : 'Sync Now'}
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-2 text-xs font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 whitespace-nowrap cursor-pointer min-h-[38px]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>

          {/* Cloud SQL Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="snap-card p-4">
              <div className="text-xs text-[var(--muted)]">Total Bytes Saved</div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums text-[var(--text)]">
                {formatBytes(stats?.totalBytesSaved ?? 0)}
              </div>
            </div>
            <div className="snap-card p-4">
              <div className="text-xs text-[var(--muted)]">Files Processed</div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums text-[var(--text)]">
                {stats?.totalItemsProcessed ?? 0}
              </div>
            </div>
            <div className="snap-card p-4">
              <div className="text-xs text-[var(--muted)]">Saved Thumbnails</div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums text-[var(--text)]">
                {stats?.savedThumbnailsCount ?? 0}
              </div>
            </div>
            <div className="snap-card p-4">
              <div className="text-xs text-[var(--muted)]">Lookup History</div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums text-[var(--text)]">
                {stats?.historyCount ?? 0}
              </div>
            </div>
          </div>

          {/* Edit Creator Details */}
          <form
            onSubmit={(e) => void handleSave(e)}
            className="snap-card p-5 space-y-4"
          >
            <h3 className="text-base font-bold text-[var(--text)]">Creator Profile Details</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="profile-name"
                  className="block text-xs font-semibold text-[var(--text)]"
                >
                  Display Name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="snap-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-handle"
                  className="block text-xs font-semibold text-[var(--text)]"
                >
                  YouTube Channel Handle
                </label>
                <input
                  id="profile-handle"
                  type="text"
                  value={channelHandle}
                  onChange={(e) => setChannelHandle(e.target.value)}
                  placeholder="@yourchannel"
                  className="snap-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            {notice && <p className="text-xs font-semibold text-[var(--green)]">{notice}</p>}
            {error && <p className="text-xs font-semibold text-rose-600 dark:text-rose-300">{error}</p>}

            <button
              type="submit"
              disabled={saving}
              className="snap-primary-btn px-5 py-2.5 text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 min-h-[38px]"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </form>

          <PlanOverviewSection
            isAuthenticated={isAuthenticated}
            planUsage={planUsage}
          />
        </div>
      )}
    </div>
  );
}

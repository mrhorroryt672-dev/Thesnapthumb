import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Cookie,
  Globe,
  Mail,
  Moon,
  Palette,
  Save,
  Settings as SettingsIcon,
  ShieldAlert,
  Sun,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  DEFAULT_SITE_LANGUAGE,
  getLanguageOption,
  SITE_LANGUAGES,
  type SiteLanguage,
} from '../config/i18n';
import { validateClientImageFile } from '../config/planLimits';
import { COLOR_THEMES, type ColorThemeId } from '../config/themes';
import type { PageId, PlanUsage } from '../types';
import { LanguageSelector } from './LanguageSelector';
import { PageHeader } from './PageHeader';
import { PlanOverviewSection } from './PlanOverviewSection';

interface SettingsPageProps {
  theme: 'dark' | 'light';
  colorTheme: ColorThemeId;
  language?: SiteLanguage;
  saveHistory: boolean;
  confirmClear: boolean;
  isAuthenticated: boolean;
  userEmail?: string;
  displayName?: string;
  channelHandle?: string;
  avatarUrl?: string | null;
  planUsage: PlanUsage | null;
  onSignIn: () => void;
  onUpdateProfile: (
    displayName: string,
    channelHandle: string,
    avatarUrl?: string,
  ) => Promise<void>;
  onToggleTheme: () => void;
  onSelectColorTheme: (color: ColorThemeId) => void;
  onSelectLanguage?: (language: SiteLanguage) => void;
  onToggleSaveHistory: () => void;
  onToggleConfirmClear: () => void;
  onNavigatePage: (page: PageId) => void;
}

async function cropAvatarToSquareDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const targetSize = 256;
    const srcW = img.naturalWidth || targetSize;
    const srcH = img.naturalHeight || targetSize;
    const cropSize = Math.min(srcW, srcH);
    const sx = Math.max(0, (srcW - cropSize) / 2);
    const sy = Math.max(0, (srcH - cropSize) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, targetSize, targetSize);

    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function SettingsPage({
  theme,
  colorTheme,
  language = DEFAULT_SITE_LANGUAGE,
  saveHistory,
  confirmClear,
  isAuthenticated,
  userEmail,
  displayName,
  channelHandle,
  avatarUrl,
  planUsage,
  onSignIn,
  onUpdateProfile,
  onToggleTheme,
  onSelectColorTheme,
  onSelectLanguage,
  onToggleSaveHistory,
  onToggleConfirmClear,
  onNavigatePage,
}: SettingsPageProps) {
  const [nameInput, setNameInput] = useState(displayName ?? '');
  const [handleInput, setHandleInput] = useState(channelHandle ?? '');
  const [avatarDraft, setAvatarDraft] = useState<string>(avatarUrl ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [processingAvatar, setProcessingAvatar] = useState(false);
  const [nameNotice, setNameNotice] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  useEffect(() => {
    setNameInput(displayName ?? '');
    setHandleInput(channelHandle ?? '');
    setAvatarDraft(avatarUrl ?? '');
  }, [displayName, channelHandle, avatarUrl]);

  const handleAvatarSelected = async (file: File | undefined) => {
    if (!file) return;
    setProcessingAvatar(true);
    setNameError(null);
    setNameNotice(null);
    try {
      const validationError = await validateClientImageFile(file);
      if (validationError) {
        setNameError(validationError);
        return;
      }
      const dataUrl = await cropAvatarToSquareDataUrl(file);
      setAvatarDraft(dataUrl);
      await onUpdateProfile(
        nameInput.trim() || displayName?.trim() || 'Creator',
        handleInput.trim(),
        dataUrl,
      );
      setNameNotice('Profile picture updated on Homepage.');
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'Unable to save profile picture.');
    } finally {
      setProcessingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setProcessingAvatar(true);
    setNameError(null);
    setNameNotice(null);
    try {
      setAvatarDraft('');
      await onUpdateProfile(
        nameInput.trim() || displayName?.trim() || 'Creator',
        handleInput.trim(),
        '',
      );
      setNameNotice('Profile picture cleared.');
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'Unable to remove profile picture.');
    } finally {
      setProcessingAvatar(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameInput.trim();
    if (!cleaned) {
      setNameError('Enter your display name.');
      return;
    }
    setSavingProfile(true);
    setNameNotice(null);
    setNameError(null);
    try {
      await onUpdateProfile(cleaned, handleInput.trim(), avatarDraft);
      setNameNotice(
        isAuthenticated
          ? 'Profile updated on Homepage & Cloud SQL.'
          : 'Profile updated on Homepage.',
      );
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={SettingsIcon}
        title="Settings & Preferences"
      />

      {/* Homepage Profile Picture & Name Customization (Works for Everyone) */}
      <section className="snap-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--text)]">
            Profile Picture &amp; Homepage Name
          </h2>
          {userEmail && (
            <span className="text-xs text-[var(--muted)] truncate">{userEmail}</span>
          )}
        </div>

        {/* Profile Picture Row */}
        <div className="snap-card-inner p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {avatarDraft ? (
              <img
                src={avatarDraft}
                alt={nameInput || 'Profile avatar'}
                className="h-16 w-16 rounded-2xl object-cover ring-2 ring-[var(--accent2)]/60 shrink-0"
              />
            ) : (
              <div className="grid h-16 w-16 place-items-center rounded-2xl bg-[var(--accent)] text-white font-display text-2xl font-extrabold shrink-0">
                {(nameInput.trim() || 'C').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-display text-lg font-bold text-[var(--text)] truncate">
                Hello 👋 {nameInput.trim() || 'Creator'}
              </div>
              <div className="text-xs text-[var(--muted)]">
                Displayed on your Homepage greeting &amp; header
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="snap-primary-btn px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer min-h-[38px]">
              <Camera className="h-3.5 w-3.5" />
              {processingAvatar ? 'Uploading...' : avatarDraft ? 'Change Photo' : 'Add Photo'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={processingAvatar}
                onChange={(e) => {
                  void handleAvatarSelected(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>
            {avatarDraft && (
              <button
                type="button"
                disabled={processingAvatar}
                onClick={() => void handleRemoveAvatar()}
                className="snap-secondary-btn px-3.5 py-2 text-xs inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-300 cursor-pointer disabled:opacity-50 min-h-[38px]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveName(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="settings-display-name"
                className="block text-xs font-semibold text-[var(--muted)] mb-1.5"
              >
                Display Name
              </label>
              <input
                id="settings-display-name"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={60}
                placeholder="Your Name"
                className="snap-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="settings-channel-handle"
                className="block text-xs font-semibold text-[var(--muted)] mb-1.5"
              >
                Channel Handle (optional)
              </label>
              <input
                id="settings-channel-handle"
                type="text"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                maxLength={60}
                placeholder="@yourchannel"
                className="snap-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          {nameNotice && <p className="text-xs font-semibold text-[var(--green)]">{nameNotice}</p>}
          {nameError && <p className="text-xs font-semibold text-rose-600 dark:text-rose-300">{nameError}</p>}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={savingProfile}
              className="snap-primary-btn px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 min-h-[38px]"
            >
              <Save className="h-3.5 w-3.5" />
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
            <button
              type="button"
              onClick={() => onNavigatePage('profile')}
              className="snap-secondary-btn px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer min-h-[38px]"
            >
              <UserCheck className="h-3.5 w-3.5" />
              {isAuthenticated ? 'Cloud Profile' : 'Creator Sign-In'}
            </button>
            <button
              type="button"
              onClick={() => onNavigatePage('home')}
              className="snap-secondary-btn px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer min-h-[38px]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Home
            </button>
          </div>
        </form>
      </section>

      {/* Website Language Selector (59 Languages) */}
      <section className="snap-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)] shrink-0">
              <Globe className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">
                Website Language ({SITE_LANGUAGES.length} Languages)
              </h2>
              <p className="text-xs font-bold text-[var(--muted)]">
                Translates the entire website while keeping <span translate="no" data-no-translate="true">SnapThumb</span> name &amp; logo.
              </p>
            </div>
          </div>
          <span
            data-no-translate="true"
            className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-xs font-bold text-[var(--accent2)]"
          >
            {getLanguageOption(language).nativeName}
          </span>
        </div>

        <LanguageSelector
          value={language}
          onChange={(next) => onSelectLanguage?.(next)}
        />
      </section>

      {/* Full Website Color Theme & Appearance Studio */}
      <section className="snap-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)] shrink-0">
              <Palette className="h-4 w-4" />
            </div>
            <h2 className="text-base font-bold text-[var(--text)]">
              Website Theme &amp; Color Studio
            </h2>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
            <button
              type="button"
              onClick={() => {
                if (theme !== 'dark') onToggleTheme();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                theme === 'dark'
                  ? 'bg-[var(--accent)] text-white shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Dark
            </button>
            <button
              type="button"
              onClick={() => {
                if (theme !== 'light') onToggleTheme();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                theme === 'light'
                  ? 'bg-[var(--accent)] text-white shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Light
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {COLOR_THEMES.map((option) => {
            const active = colorTheme === option.id;
            const previewBg = theme === 'light' ? option.lightBgHex : option.darkBgHex;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => onSelectColorTheme(option.id)}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left cursor-pointer transition-all ${
                  active
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent2)]/50'
                    : 'border-[var(--line)] bg-[var(--panel2)] hover:border-[var(--line-strong)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="grid h-10 w-10 place-items-center rounded-xl border border-white/15 shrink-0 shadow-sm"
                    style={{
                      background: `linear-gradient(135deg, ${previewBg} 0%, ${option.accentHex} 55%, ${option.accent2Hex} 100%)`,
                    }}
                  >
                    {active && <Check className="h-4 w-4 text-white drop-shadow" />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--text)] truncate">
                      {option.name}
                    </div>
                    <div className="text-xs font-medium text-[var(--muted)] truncate">
                      {option.tagline}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-white/20"
                    style={{ backgroundColor: option.accentHex }}
                  />
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-white/20"
                    style={{ backgroundColor: option.accent2Hex }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="snap-card p-5 divide-y divide-[var(--line)]">
        <div className="flex items-center justify-between gap-4 py-3.5 first:pt-1">
          <div className="text-sm font-bold text-[var(--text)]">
            Light Appearance ({theme === 'light' ? 'On' : 'Off'})
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={theme === 'light'}
            aria-label="Toggle light and dark mode"
            onClick={onToggleTheme}
            className={`relative h-7 w-12 rounded-full transition-colors cursor-pointer shrink-0 ${
              theme === 'light' ? 'bg-[var(--accent)]' : 'bg-[#2a3948]'
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-transform ${
                theme === 'light' ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 py-3.5">
          <div className="text-sm font-bold text-[var(--text)]">Save lookup history</div>
          <button
            type="button"
            role="switch"
            aria-checked={saveHistory}
            aria-label="Toggle save lookup history"
            onClick={onToggleSaveHistory}
            className={`relative h-7 w-12 rounded-full transition-colors cursor-pointer shrink-0 ${
              saveHistory ? 'bg-[var(--accent)]' : 'bg-[#2a3948]'
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-transform ${
                saveHistory ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 py-3.5">
          <div className="text-sm font-bold text-[var(--text)]">Confirm before clearing history</div>
          <button
            type="button"
            role="switch"
            aria-checked={confirmClear}
            aria-label="Toggle confirm before clearing"
            onClick={onToggleConfirmClear}
            className={`relative h-7 w-12 rounded-full transition-colors cursor-pointer shrink-0 ${
              confirmClear ? 'bg-[var(--accent)]' : 'bg-[#2a3948]'
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-transform ${
                confirmClear ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 py-3.5 last:pb-1">
          <div className="text-sm font-bold text-[var(--text)]">SnapThumb Plan</div>
          <span className="text-xs font-extrabold text-[var(--green)]">Free Plan</span>
        </div>
      </section>

      {/* Free Plan Usage & SnapThumb Pro Coming Soon */}
      <PlanOverviewSection
        isAuthenticated={isAuthenticated}
        planUsage={planUsage}
        onSignIn={onSignIn}
      />

      {/* Cookies & Local Storage Policy */}
      <section id="cookies-policy" className="snap-card p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)] shrink-0">
            <Cookie className="h-4 w-4" />
          </div>
          <h2 className="text-base font-bold text-[var(--text)]">Cookies &amp; Storage</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="snap-card-inner p-3.5 space-y-1">
            <div className="text-xs font-bold text-[var(--text)]">Essential Sign-In</div>
            <p className="text-xs font-medium text-[var(--muted)] leading-relaxed">
              Encrypted session cookies and Firebase Auth keep your creator account signed in securely.
            </p>
          </div>
          <div className="snap-card-inner p-3.5 space-y-1">
            <div className="text-xs font-bold text-[var(--text)]">Local Preferences</div>
            <p className="text-xs font-medium text-[var(--muted)] leading-relaxed">
              Theme mode, avatar, and history are stored in your browser and Cloud SQL.
            </p>
          </div>
          <div className="snap-card-inner p-3.5 space-y-1">
            <div className="text-xs font-bold text-[var(--text)]">No Ad Trackers</div>
            <p className="text-xs font-medium text-[var(--muted)] leading-relaxed">
              No third-party advertising cookies or tracking pixels are used.
            </p>
          </div>
        </div>
      </section>

      {/* Creator Disclaimer & Terms */}
      <section id="creator-disclaimer" className="snap-card p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl border border-amber-500/25 bg-amber-500/12 text-amber-600 dark:text-amber-400 shrink-0">
            <ShieldAlert className="h-4 w-4" />
          </div>
          <h2 className="text-base font-bold text-[var(--text)]">Disclaimer</h2>
        </div>

        <p className="text-xs font-medium text-[var(--muted)] leading-relaxed">
          All video thumbnails, titles, tags, and metadata remain the property of their respective creators and copyright holders. SnapThumb is not affiliated with YouTube or Google LLC and provides public lookup tools strictly for creator reference and fair-use workflows.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigatePage('contact')}
            className="snap-secondary-btn px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer min-h-[38px]"
          >
            <Mail className="h-3.5 w-3.5 text-[var(--accent2)]" />
            Contact Support
          </button>
          <button
            type="button"
            onClick={() => onNavigatePage('privacy')}
            className="snap-secondary-btn px-3.5 py-2 text-xs font-semibold cursor-pointer min-h-[38px]"
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => onNavigatePage('terms')}
            className="snap-secondary-btn px-3.5 py-2 text-xs font-semibold cursor-pointer min-h-[38px]"
          >
            Terms
          </button>
          <button
            type="button"
            onClick={() => onNavigatePage('dmca')}
            className="snap-secondary-btn px-3.5 py-2 text-xs font-semibold cursor-pointer min-h-[38px]"
          >
            DMCA Policy
          </button>
          <button
            type="button"
            onClick={() => onNavigatePage('about')}
            className="snap-secondary-btn px-3.5 py-2 text-xs font-semibold cursor-pointer min-h-[38px]"
          >
            About
          </button>
        </div>
      </section>
    </div>
  );
}

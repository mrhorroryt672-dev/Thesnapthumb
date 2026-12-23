import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import {
  DEFAULT_SITE_LANGUAGE,
  SITE_LANGUAGES,
  type SiteLanguage,
} from '../config/i18n';
import { FREE_PLAN_LIMITS, validateClientImageFile } from '../config/planLimits';
import { LanguageSelector } from './LanguageSelector';

export interface EmailAuthPayload {
  mode: 'login' | 'register';
  email: string;
  password: string;
  displayName?: string;
}

export interface OnboardingPayload {
  language: SiteLanguage;
  displayName: string;
  channelHandle: string;
  avatarUrl?: string;
}

interface LoginPageProps {
  isAuthenticated: boolean;
  authLoading: boolean;
  signingIn: boolean;
  pendingOnboarding?: boolean;
  language?: SiteLanguage;
  authError: string | null;
  displayName?: string;
  channelHandle?: string;
  userEmail?: string;
  avatarUrl?: string;
  onEmailAuth: (payload: EmailAuthPayload) => Promise<void>;
  onGoogleSignIn: () => void;
  onCompleteOnboarding?: (payload: OnboardingPayload) => Promise<void>;
  onSkipOnboarding?: () => void;
  onSignOut: () => void;
  onBack: () => void;
}

const FREE_PERKS = [
  `${FREE_PLAN_LIMITS.aiScansPerDay} SnapThumb Bot chats / day`,
  `${FREE_PLAN_LIMITS.savedLibraryMaxMb} MB Cloud Library Vault`,
  `${FREE_PLAN_LIMITS.historyRetentionDays}-Day History`,
  'All 8 Browser Tools',
];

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

export function LoginPage({
  isAuthenticated,
  authLoading,
  signingIn,
  pendingOnboarding = false,
  language = DEFAULT_SITE_LANGUAGE,
  authError,
  displayName,
  channelHandle,
  userEmail,
  avatarUrl,
  onEmailAuth,
  onGoogleSignIn,
  onCompleteOnboarding,
  onSkipOnboarding,
  onSignOut,
  onBack,
}: LoginPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [creatorName, setCreatorName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const [onboardingStep, setOnboardingStep] = useState<1 | 2 | 3>(1);
  const [selectedLang, setSelectedLang] = useState<SiteLanguage>(language);
  const [setupName, setSetupName] = useState(displayName ?? '');
  const [setupHandle, setSetupHandle] = useState(channelHandle ?? '');
  const [setupAvatar, setSetupAvatar] = useState(avatarUrl ?? '');
  const [processingAvatar, setProcessingAvatar] = useState(false);
  const [savingSetup, setSavingSetup] = useState(false);

  useEffect(() => {
    setSelectedLang(language);
  }, [language]);

  useEffect(() => {
    if (pendingOnboarding) {
      setOnboardingStep(1);
      setSetupName((prev) => prev || displayName || '');
      setSetupHandle((prev) => prev || channelHandle || '');
      setSetupAvatar((prev) => prev || avatarUrl || '');
    }
  }, [pendingOnboarding, displayName, channelHandle, avatarUrl]);

  const displayedError = localError || authError;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setLocalError('Password must be at least 8 characters.');
      return;
    }
    await onEmailAuth({
      mode,
      email: trimmedEmail,
      password,
      displayName: mode === 'register' ? creatorName.trim() : undefined,
    });
  };

  const handleOnboardingAvatar = async (file: File | undefined) => {
    if (!file) return;
    setLocalError(null);
    setProcessingAvatar(true);
    try {
      const errMsg = await validateClientImageFile(file);
      if (errMsg) {
        setLocalError(errMsg);
        return;
      }
      const cropped = await cropAvatarToSquareDataUrl(file);
      setSetupAvatar(cropped);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to process profile photo.');
    } finally {
      setProcessingAvatar(false);
    }
  };

  const handleSaveOnboarding = async (e: FormEvent) => {
    e.preventDefault();
    if (!onCompleteOnboarding) {
      onBack();
      return;
    }
    setLocalError(null);
    setSavingSetup(true);
    try {
      await onCompleteOnboarding({
        language: selectedLang,
        displayName: setupName.trim() || displayName?.trim() || 'Creator',
        channelHandle: setupHandle.trim(),
        avatarUrl: setupAvatar,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not save your setup.');
    } finally {
      setSavingSetup(false);
    }
  };

  const showOnboarding = isAuthenticated && pendingOnboarding;

  return (
    <section
      className={`mx-auto py-4 sm:py-10 ${
        showOnboarding ? 'max-w-[540px]' : 'max-w-[460px]'
      }`}
    >
      <div className="snap-card p-6 sm:p-8 space-y-6">
        {/* Minimal Top Row */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={
              showOnboarding
                ? onboardingStep > 1
                  ? () => setOnboardingStep((s) => (s === 3 ? 2 : 1))
                  : (onSkipOnboarding ?? onBack)
                : onBack
            }
            className="snap-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{showOnboarding && onboardingStep === 1 ? 'Skip' : 'Back'}</span>
          </button>

          {showOnboarding && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[var(--muted)] tabular-nums">
                Step {onboardingStep} of 3
              </span>
              <button
                type="button"
                onClick={onSkipOnboarding ?? onBack}
                className="text-xs font-semibold text-[var(--accent2)] hover:underline cursor-pointer"
              >
                Skip all
              </button>
            </div>
          )}
        </div>

        {/* Clean Title Without Cramped Extra Text */}
        {!showOnboarding && (
          <div className="flex flex-col items-center text-center space-y-3">
            <div
              className="grid h-12 w-12 place-items-center rounded-2xl shadow-lg"
              style={{
                background: 'linear-gradient(135deg, var(--accent), var(--accent2))',
              }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="white"
                strokeWidth="2.3"
                className="w-6 h-6"
                aria-hidden="true"
              >
                <rect x="3" y="5" width="18" height="14" rx="3" />
                <path d="m10 9 5 3-5 3z" fill="white" stroke="none" />
              </svg>
            </div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-[var(--text)]">
              Sign in to <span translate="no" data-no-translate="true">SnapThumb</span>
            </h1>
          </div>
        )}

        {displayedError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300 leading-relaxed"
          >
            {displayedError}
          </div>
        )}

        {authLoading ? (
          <div className="snap-card-inner p-6 text-center text-xs text-[var(--muted)]">
            Checking session...
          </div>
        ) : showOnboarding ? (
          <form onSubmit={(e) => void handleSaveOnboarding(e)} className="space-y-6">
            {/* Step Progress Dots */}
            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3].map((stepNum) => (
                <div
                  key={stepNum}
                  className={`h-1.5 rounded-full transition-colors ${
                    onboardingStep >= stepNum ? 'bg-[var(--accent2)]' : 'bg-[var(--panel2)]'
                  }`}
                />
              ))}
            </div>

            {onboardingStep === 1 && (
              <div className="space-y-5">
                <div className="flex items-center gap-2.5">
                  <Globe className="h-5 w-5 text-[var(--accent2)] shrink-0" />
                  <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--text)]">
                    Choose Website Language ({SITE_LANGUAGES.length})
                  </h1>
                </div>

                <LanguageSelector
                  compact
                  value={selectedLang}
                  onChange={(next) => setSelectedLang(next)}
                />

                <button
                  type="button"
                  onClick={() => setOnboardingStep(2)}
                  className="snap-primary-btn w-full py-3 px-5 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {onboardingStep === 2 && (
              <div className="space-y-5">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="h-5 w-5 text-[var(--accent2)] shrink-0" />
                  <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--text)]">
                    Your Plan
                  </h1>
                </div>

                <div className="space-y-3">
                  <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-base font-bold text-[var(--text)]">Free Plan</div>
                        <div className="text-xs font-semibold text-[var(--accent2)]">$0 / month</div>
                      </div>
                      <span className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-bold text-white">
                        Selected
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {FREE_PERKS.map((perk) => (
                        <div
                          key={perk}
                          className="flex items-center gap-2 text-xs font-medium text-[var(--text)]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent2)] shrink-0" />
                          <span>{perk}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--line)] bg-[var(--panel2)] px-4 py-3.5 flex items-center justify-between gap-2 opacity-75">
                    <div className="text-sm font-bold text-[var(--text)]">SnapThumb Pro</div>
                    <span className="rounded-md border border-[var(--line-strong)] px-2.5 py-0.5 text-xs font-semibold text-[var(--muted)]">
                      Coming Soon
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setOnboardingStep(3)}
                  className="snap-primary-btn w-full py-3 px-5 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {onboardingStep === 3 && (
              <div className="space-y-5">
                <div className="flex items-center gap-2.5">
                  <UserIcon className="h-5 w-5 text-[var(--accent2)] shrink-0" />
                  <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--text)]">
                    Creator Profile
                  </h1>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel2)] p-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {setupAvatar ? (
                      <img
                        src={setupAvatar}
                        alt={setupName || 'Profile preview'}
                        className="h-14 w-14 rounded-xl object-cover border border-[var(--accent-border)] shrink-0"
                      />
                    ) : (
                      <div className="grid h-14 w-14 place-items-center rounded-xl bg-[var(--accent)] text-white font-display text-xl font-bold shrink-0">
                        {(setupName.trim() || userEmail || 'C').slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="text-sm font-bold text-[var(--text)] truncate">
                      {setupName.trim() || 'Creator'}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label className="snap-secondary-btn px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
                      <Camera className="h-3.5 w-3.5 text-[var(--accent2)]" />
                      {processingAvatar ? 'Saving...' : setupAvatar ? 'Change' : 'Photo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={processingAvatar}
                        onChange={(e) => {
                          void handleOnboardingAvatar(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                    {setupAvatar && (
                      <button
                        type="button"
                        onClick={() => setSetupAvatar('')}
                        aria-label="Remove profile photo"
                        className="snap-secondary-btn grid h-9 w-9 place-items-center text-rose-600 dark:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="st-onboarding-name"
                      className="block text-xs font-semibold text-[var(--muted)] mb-1.5"
                    >
                      Display Name
                    </label>
                    <input
                      id="st-onboarding-name"
                      type="text"
                      value={setupName}
                      onChange={(e) => setSetupName(e.target.value)}
                      placeholder="Your name or channel name"
                      maxLength={60}
                      className="snap-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="st-onboarding-handle"
                      className="block text-xs font-semibold text-[var(--muted)] mb-1.5"
                    >
                      Channel Handle (Optional)
                    </label>
                    <input
                      id="st-onboarding-handle"
                      type="text"
                      value={setupHandle}
                      onChange={(e) => setSetupHandle(e.target.value)}
                      placeholder="@yourchannel"
                      maxLength={60}
                      className="snap-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingSetup || processingAvatar}
                  className="snap-primary-btn w-full py-3 px-5 text-sm font-bold cursor-pointer disabled:opacity-65"
                >
                  {savingSetup ? 'Saving...' : 'Save & Continue'}
                </button>
              </div>
            )}
          </form>
        ) : isAuthenticated ? (
          <div className="space-y-4">
            <div className="snap-card-inner p-4 flex items-center gap-3.5">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName || 'Creator avatar'}
                  referrerPolicy="no-referrer"
                  className="h-11 w-11 rounded-full object-cover border border-[var(--line-strong)] shrink-0"
                />
              ) : (
                <div className="grid h-11 w-11 place-items-center rounded-full bg-[var(--accent)] border border-[var(--accent-border)] text-white font-bold shrink-0">
                  {(displayName || userEmail || 'S').slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[var(--text)] truncate">
                  {displayName || 'SnapThumb Creator'}
                </div>
                {userEmail && (
                  <div className="text-xs text-[var(--muted)] truncate">{userEmail}</div>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={onBack}
                className="snap-primary-btn flex-1 py-3 px-4 text-sm cursor-pointer"
              >
                Continue to SnapThumb
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="snap-secondary-btn py-3 px-4 text-sm cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel2)] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setLocalError(null);
                }}
                className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent2)] border border-[var(--accent-border)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)] border border-transparent'
                }`}
              >
                Create account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setLocalError(null);
                }}
                className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent2)] border border-[var(--accent-border)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)] border border-transparent'
                }`}
              >
                Sign in
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="st-login-name"
                    className="block text-xs font-semibold text-[var(--muted)] mb-1.5"
                  >
                    Creator name
                  </label>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--muted)]" />
                    <input
                      id="st-login-name"
                      type="text"
                      value={creatorName}
                      onChange={(e) => setCreatorName(e.target.value)}
                      placeholder="Your name or channel name"
                      maxLength={60}
                      autoComplete="name"
                      className="snap-input pl-9 pr-3 py-2.5 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="st-login-email"
                  className="block text-xs font-semibold text-[var(--muted)] mb-1.5"
                >
                  Email address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--muted)]" />
                  <input
                    id="st-login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="snap-input pl-9 pr-3 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="st-login-password"
                  className="block text-xs font-semibold text-[var(--muted)] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--muted)]" />
                  <input
                    id="st-login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    className="snap-input pl-9 pr-10 py-2.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={signingIn}
                className="snap-primary-btn w-full py-3 px-4 text-sm font-bold cursor-pointer disabled:opacity-65 disabled:cursor-wait"
              >
                {signingIn
                  ? 'Please wait...'
                  : mode === 'register'
                    ? 'Create Free Account'
                    : 'Sign in'}
              </button>
            </form>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-[var(--line)]" />
              <span className="mx-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                or
              </span>
              <div className="flex-grow border-t border-[var(--line)]" />
            </div>

            <button
              type="button"
              onClick={onGoogleSignIn}
              disabled={signingIn}
              className="w-full flex items-center justify-center gap-2.5 rounded-xl border border-[var(--line-strong)] bg-[var(--panel2)] px-4 py-2.5 text-xs font-bold text-[var(--text)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] transition-all cursor-pointer disabled:opacity-65 disabled:cursor-wait"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <button
              type="button"
              onClick={onBack}
              className="w-full text-center text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] py-1 cursor-pointer transition-colors"
            >
              Continue without signing in
            </button>
          </div>
        )}

        <div className="pt-3 border-t border-[var(--line)] flex items-center justify-center gap-2 text-[11px] text-[var(--muted)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent2)] shrink-0" />
          <span>Encrypted account protection</span>
        </div>
      </div>
    </section>
  );
}

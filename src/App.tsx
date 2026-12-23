import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  Bookmark,
  Bot,
  Clock,
  Globe,
  Home,
  LogIn,
  Mail,
  Moon,
  Radio,
  Search,
  Settings as SettingsIcon,
  Sun,
  User as UserIcon,
  Wrench,
} from 'lucide-react';
import {
  auth,
  authFetch,
  hasActiveEmailSession,
  hasAnyAuthSession,
  loginWithEmailPassword,
  logOut,
  registerWithEmailPassword,
  restoreEmailSession,
  signInWithGoogle,
} from './lib/firebase';
import type { EmailAuthPayload, OnboardingPayload } from './components/LoginPage';
import { HomePage } from './components/HomePage';
import { LanguageModal } from './components/LanguageSelector';
import {
  DEFAULT_SITE_LANGUAGE,
  getLanguageOption,
  isValidSiteLanguage,
  SITE_COPY,
  type SiteLanguage,
} from './config/i18n';
import { restoreDomToEnglish, translateDomTree } from './lib/autoTranslate';
import { isWithinRetentionDays } from './config/planLimits';
import {
  COLOR_THEMES,
  isValidColorTheme,
  parseThemePref,
  serializeThemePref,
  type ColorThemeId,
} from './config/themes';
import {
  extractInspectVideoIdFromPath,
  getPathForPage,
  resolveSeoRouteByPath,
} from './config/seoRoutes';

const SnapThumbBotPage = lazy(() =>
  import('./components/SnapThumbBotPage').then((m) => ({ default: m.SnapThumbBotPage })),
);
const ContactPage = lazy(() =>
  import('./components/ContactPage').then((m) => ({ default: m.ContactPage })),
);
const DiscoverPage = lazy(() =>
  import('./components/DiscoverPage').then((m) => ({ default: m.DiscoverPage })),
);
const HistoryPage = lazy(() =>
  import('./components/HistoryPage').then((m) => ({ default: m.HistoryPage })),
);
const LoginPage = lazy(() =>
  import('./components/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const ProfilePage = lazy(() =>
  import('./components/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const SavedPage = lazy(() =>
  import('./components/SavedPage').then((m) => ({ default: m.SavedPage })),
);
const SettingsPage = lazy(() =>
  import('./components/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const ToolsPage = lazy(() =>
  import('./components/ToolsPage').then((m) => ({ default: m.ToolsPage })),
);
const TopSearchModal = lazy(() =>
  import('./components/TopSearchModal').then((m) => ({ default: m.TopSearchModal })),
);
const VideoInspectorPage = lazy(() =>
  import('./components/VideoInspectorPage').then((m) => ({ default: m.VideoInspectorPage })),
);
const FeaturesGuidePage = lazy(() =>
  import('./components/FeaturesGuidePage').then((m) => ({ default: m.FeaturesGuidePage })),
);
const LegalInfoPage = lazy(() =>
  import('./components/LegalInfoPage').then((m) => ({ default: m.LegalInfoPage })),
);
import type {
  ActivityLogRow,
  CreatorUser,
  HandoffImageAsset,
  LookupHistoryRow,
  MediaPresetRow,
  PageId,
  PlanUsage,
  SavedThumbnailRow,
  ToolsSubTab,
  WorkspaceStats,
} from './types';

const LOCAL_HISTORY_KEY = 'st_history';
const LOCAL_THEME_KEY = 'st_theme';
const LOCAL_COLOR_THEME_KEY = 'st_color_theme';
const LOCAL_LANG_KEY = 'st_language';
const LOCAL_SAVE_HIST_KEY = 'st_save_history';
const LOCAL_CONFIRM_CLEAR_KEY = 'st_confirm_clear';
const LOCAL_GUEST_NAME_KEY = 'st_guest_name';
const LOCAL_GUEST_AVATAR_KEY = 'st_guest_avatar';

function readLocalHistory(): LookupHistoryRow[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<{
      id?: number;
      videoId?: string;
      title?: string;
      authorName?: string;
      lookedUpAt?: string;
      at?: number;
    }>;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        const videoId = item.videoId ?? (item as { id?: string }).id;
        if (typeof videoId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
          return null;
        }
        return {
          videoId,
          title:
            typeof item.title === 'string' && item.title
              ? item.title
              : `YouTube Video (${videoId})`,
          authorName: typeof item.authorName === 'string' ? item.authorName : '',
          lookedUpAt:
            typeof item.lookedUpAt === 'string'
              ? item.lookedUpAt
              : new Date(item.at ?? Date.now()).toISOString(),
        };
      })
      .filter((x): x is LookupHistoryRow => x !== null && isWithinRetentionDays(x.lookedUpAt));
  } catch {
    return [];
  }
}

export default function App() {
  const [activePage, setActivePage] = useState<PageId>(() => {
    try {
      return resolveSeoRouteByPath(window.location.pathname).page;
    } catch {
      return 'home';
    }
  });
  const [toolsTab, setToolsTab] = useState<ToolsSubTab>(() => {
    try {
      return resolveSeoRouteByPath(window.location.pathname).toolTab ?? 'bulk';
    } catch {
      return 'bulk';
    }
  });
  const [homeInspectTarget, setHomeInspectTarget] = useState<string | null>(null);
  const [handoffAsset, setHandoffAsset] = useState<HandoffImageAsset | null>(null);
  const [aiAsset, setAiAsset] = useState<HandoffImageAsset | null>(null);

  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [languageModalOpen, setLanguageModalOpen] = useState(false);
  const [translatingLang, setTranslatingLang] = useState(false);
  const [inspectVideoId, setInspectVideoId] = useState<string | null>(() => {
    try {
      return extractInspectVideoIdFromPath(window.location.pathname);
    } catch {
      return null;
    }
  });
  const [previousPage, setPreviousPage] = useState<PageId>('home');
  const [visitedPages, setVisitedPages] = useState<Set<PageId>>(
    () => new Set<PageId>([activePage === 'login' ? 'home' : activePage]),
  );
  const [workspaceSessionKey, setWorkspaceSessionKey] = useState(0);

  useEffect(() => {
    if (activePage === 'login') return;
    setVisitedPages((prev) => {
      if (prev.has(activePage)) return prev;
      const next = new Set(prev);
      next.add(activePage);
      return next;
    });
  }, [activePage]);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem(LOCAL_THEME_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [colorTheme, setColorTheme] = useState<ColorThemeId>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_COLOR_THEME_KEY);
      return isValidColorTheme(saved) ? saved : 'teal';
    } catch {
      return 'teal';
    }
  });

  const [language, setLanguage] = useState<SiteLanguage>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_LANG_KEY);
      return isValidSiteLanguage(saved) ? saved : DEFAULT_SITE_LANGUAGE;
    } catch {
      return DEFAULT_SITE_LANGUAGE;
    }
  });

  const [saveHistory, setSaveHistory] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LOCAL_SAVE_HIST_KEY) !== 'false';
    } catch {
      return true;
    }
  });

  const [confirmClear, setConfirmClear] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LOCAL_CONFIRM_CLEAR_KEY) !== 'false';
    } catch {
      return true;
    }
  });

  const [guestName, setGuestName] = useState<string>(() => {
    try {
      return localStorage.getItem(LOCAL_GUEST_NAME_KEY) || '';
    } catch {
      return '';
    }
  });

  const [guestAvatar, setGuestAvatar] = useState<string>(() => {
    try {
      return localStorage.getItem(LOCAL_GUEST_AVATAR_KEY) || '';
    } catch {
      return '';
    }
  });

  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [sessionUser, setSessionUser] = useState<CreatorUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [pendingOnboarding, setPendingOnboarding] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [creatorUser, setCreatorUser] = useState<CreatorUser | null>(null);
  const [stats, setStats] = useState<WorkspaceStats | null>(null);
  const [planUsage, setPlanUsage] = useState<PlanUsage | null>(null);
  const [lookupHistory, setLookupHistory] = useState<LookupHistoryRow[]>(() => readLocalHistory());
  const [savedThumbnails, setSavedThumbnails] = useState<SavedThumbnailRow[]>([]);
  const [presets, setPresets] = useState<MediaPresetRow[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogRow[]>([]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.colorTheme = colorTheme;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    const activePalette = COLOR_THEMES.find((t) => t.id === colorTheme);
    if (activePalette) {
      const metaColor = theme === 'light' ? activePalette.lightBgHex : activePalette.darkBgHex;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', metaColor);
    }
    try {
      localStorage.setItem(LOCAL_THEME_KEY, theme);
      localStorage.setItem(LOCAL_COLOR_THEME_KEY, colorTheme);
    } catch {
      // Ignore storage errors
    }
  }, [theme, colorTheme]);

  useEffect(() => {
    const langMeta = getLanguageOption(language);
    document.documentElement.lang = langMeta.translateCode;
    document.documentElement.dir = langMeta.rtl ? 'rtl' : 'ltr';

    if (langMeta.id === 'en' || langMeta.id === 'hinglish' || langMeta.translateCode === 'en') {
      restoreDomToEnglish(document.body);
      setTranslatingLang(false);
      return;
    }

    let cancelled = false;
    let applying = false;
    let debounceTimer: number | null = null;

    const runPass = async () => {
      if (cancelled || applying) return;
      applying = true;
      setTranslatingLang(true);
      try {
        await translateDomTree(language, document.body);
      } finally {
        applying = false;
        if (!cancelled) setTranslatingLang(false);
      }
    };

    void runPass();

    const observer = new MutationObserver(() => {
      if (cancelled || applying) return;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        void runPass();
      }, 75);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => {
      cancelled = true;
      observer.disconnect();
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
    };
  }, [language]);

  useEffect(() => {
    const syncFromLocation = () => {
      const matched = resolveSeoRouteByPath(window.location.pathname);
      setActivePage(matched.page);
      if (matched.toolTab) {
        setToolsTab(matched.toolTab);
      }
      const nextInspectId = extractInspectVideoIdFromPath(window.location.pathname);
      setInspectVideoId(nextInspectId);
    };
    window.addEventListener('popstate', syncFromLocation);
    return () => window.removeEventListener('popstate', syncFromLocation);
  }, []);

  useEffect(() => {
    const activePath = getPathForPage(
      activePage,
      activePage === 'tools' ? toolsTab : undefined,
      activePage === 'inspect' ? inspectVideoId : undefined,
    );
    const meta = resolveSeoRouteByPath(activePath);
    document.title = meta.title;

    const canonicalUrl = `${window.location.origin}${meta.path}`;
    const setMeta = (selector: string, attr: 'name' | 'property', key: string, value: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(selector);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', value);
    };

    setMeta('meta[name="description"]', 'name', 'description', meta.description);
    setMeta('meta[name="keywords"]', 'name', 'keywords', meta.keywords);
    setMeta('meta[property="og:title"]', 'property', 'og:title', meta.title);
    setMeta('meta[property="og:description"]', 'property', 'og:description', meta.description);
    setMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
    setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title);
    setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', meta.description);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', canonicalUrl);
  }, [activePage, toolsTab, inspectVideoId]);

  const mergeHistory = useCallback((cloud: LookupHistoryRow[], local: LookupHistoryRow[]) => {
    const map = new Map<string, LookupHistoryRow>();
    for (const item of [...cloud, ...local]) {
      if (!map.has(item.videoId)) {
        map.set(item.videoId, item);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => new Date(b.lookedUpAt).getTime() - new Date(a.lookedUpAt).getTime())
      .slice(0, 50);
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    try {
      setSyncError(null);
      const [
        meRes,
        usageRes,
        histRes,
        thumbRes,
        presetRes,
        activityRes,
      ] = await Promise.all([
        authFetch('/api/me'),
        authFetch('/api/plan/usage'),
        authFetch('/api/history'),
        authFetch('/api/thumbnails'),
        authFetch('/api/presets'),
        authFetch('/api/activity'),
      ]);

      if (!meRes.ok) {
        const errData = await meRes.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to sync creator workspace.');
      }

      const meData = await meRes.json();
      const loadedUser = meData.user as CreatorUser;
      setCreatorUser(loadedUser);
      setStats(meData.stats);
      if (usageRes.ok) {
        const usageData = await usageRes.json();
        if (usageData.usage) setPlanUsage(usageData.usage as PlanUsage);
      }

      if (typeof loadedUser.saveHistory === 'boolean') {
        setSaveHistory(loadedUser.saveHistory);
      }
      if (typeof loadedUser.confirmClear === 'boolean') {
        setConfirmClear(loadedUser.confirmClear);
      }
      if (typeof loadedUser.themePref === 'string' && loadedUser.themePref) {
        const parsedTheme = parseThemePref(loadedUser.themePref);
        setTheme(parsedTheme.mode);
        setColorTheme(parsedTheme.color);
      }

      if (histRes.ok) {
        const d = await histRes.json();
        const cloudItems = (d.items ?? []) as LookupHistoryRow[];
        const merged = mergeHistory(cloudItems, readLocalHistory());
        setLookupHistory(merged);
        try {
          localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(merged));
        } catch {
          // Ignore storage errors
        }
      }
      if (thumbRes.ok) {
        const d = await thumbRes.json();
        setSavedThumbnails(d.items ?? []);
      }
      if (presetRes.ok) {
        const d = await presetRes.json();
        setPresets(d.items ?? []);
      }
      if (activityRes.ok) {
        const d = await activityRes.json();
        setActivityLogs(d.items ?? []);
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to connect to cloud workspace.');
    }
  }, [mergeHistory]);

  useEffect(() => {
    let mounted = true;
    let fbResolved = false;
    let sessionResolved = false;

    const finishLoadingIfReady = () => {
      if (mounted && fbResolved && sessionResolved) {
        setAuthLoading(false);
      }
    };

    const resetWorkspace = () => {
      setCreatorUser(null);
      setStats(null);
      setPlanUsage(null);
      setSavedThumbnails([]);
      setPresets([]);
      setActivityLogs([]);
      setLookupHistory(readLocalHistory());
    };

    void restoreEmailSession().then((restored) => {
      if (!mounted) return;
      sessionResolved = true;
      setSessionUser(restored);
      if (restored && !auth.currentUser) {
        setCreatorUser(restored);
        void loadWorkspaceData();
      } else if (!restored && fbResolved && !auth.currentUser) {
        resetWorkspace();
      }
      finishLoadingIfReady();
    });

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!mounted) return;
      fbResolved = true;
      setFbUser(user);
      if (user) {
        void loadWorkspaceData();
      } else if (!hasActiveEmailSession() && sessionResolved) {
        resetWorkspace();
      }
      finishLoadingIfReady();
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [loadWorkspaceData]);

  const refreshPlanUsage = useCallback(async () => {
    if (!hasAnyAuthSession()) return;
    try {
      const res = await authFetch('/api/plan/usage');
      if (res.ok) {
        const data = await res.json();
        if (data.usage) setPlanUsage(data.usage as PlanUsage);
      }
    } catch {
      // Non-blocking quota refresh
    }
  }, []);

  const handleReturnFromLogin = () => {
    setPendingOnboarding(false);
    const target: PageId = previousPage === 'login' ? 'home' : previousPage;
    setActivePage(target);
    pushRouteUrl(
      target,
      target === 'tools' ? toolsTab : undefined,
      target === 'inspect' ? inspectVideoId : undefined,
    );
    window.scrollTo(0, 0);
  };

  const handleOpenLogin = () => {
    if (activePage !== 'login') {
      setPreviousPage(activePage);
    }
    setSyncError(null);
    setActivePage('login');
    pushRouteUrl('login');
    window.scrollTo(0, 0);
  };

  const handleSignIn = async () => {
    setSyncError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
      setPendingOnboarding(true);
      if (activePage !== 'login' && window.location.pathname !== '/login') {
        setPreviousPage(activePage);
        setActivePage('login');
        pushRouteUrl('login');
      }
      window.scrollTo(0, 0);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/quota-exceeded' || code === 'auth/too-many-requests') {
        setSyncError(
          'Authentication provider quota or rate limit was temporarily reached. Please wait a bit and try signing in again.',
        );
        return;
      }
      if (code === 'auth/popup-blocked') {
        setSyncError('Your browser blocked the Google sign-in popup. Allow popups for this site and try again.');
        return;
      }
      setSyncError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailAuth = async (payload: EmailAuthPayload) => {
    setSyncError(null);
    setSigningIn(true);
    try {
      const user =
        payload.mode === 'register'
          ? await registerWithEmailPassword({
              email: payload.email,
              password: payload.password,
              displayName: payload.displayName,
            })
          : await loginWithEmailPassword({
              email: payload.email,
              password: payload.password,
            });
      setSessionUser(user);
      setCreatorUser(user);
      void loadWorkspaceData();
      setPendingOnboarding(true);
      window.scrollTo(0, 0);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setPendingOnboarding(false);
    setSessionUser(null);
    setCreatorUser(null);
    setStats(null);
    setPlanUsage(null);
    setSavedThumbnails([]);
    setPresets([]);
    setActivityLogs([]);
    setLookupHistory(readLocalHistory());
    setWorkspaceSessionKey((k) => k + 1);
  };

  const handleRecordLookup = useCallback(
    async (payload: { videoId: string; title: string; authorName: string }) => {
      if (!saveHistory) return;
      const entry: LookupHistoryRow = {
        videoId: payload.videoId,
        title: payload.title,
        authorName: payload.authorName,
        lookedUpAt: new Date().toISOString(),
      };
      setLookupHistory((prev) => {
        const next = [entry, ...prev.filter((x) => x.videoId !== payload.videoId)].slice(0, 50);
        try {
          localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
        return next;
      });

      if (hasAnyAuthSession()) {
        try {
          const res = await authFetch('/api/history', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.item) {
              setLookupHistory((prev) =>
                [
                  data.item as LookupHistoryRow,
                  ...prev.filter((x) => x.videoId !== payload.videoId),
                ].slice(0, 50),
              );
            }
          }
        } catch {
          // Non-blocking history sync
        }
      }
    },
    [saveHistory],
  );

  const handleRemoveHistoryItem = async (item: LookupHistoryRow) => {
    setLookupHistory((prev) => {
      const next = prev.filter((x) => x.videoId !== item.videoId);
      try {
        localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
    if (hasAnyAuthSession() && item.id) {
      await authFetch(`/api/history/${item.id}`, { method: 'DELETE' }).catch(() => {});
    }
  };

  const handleClearHistory = async () => {
    setLookupHistory([]);
    try {
      localStorage.removeItem(LOCAL_HISTORY_KEY);
    } catch {
      // Ignore storage error
    }
    if (hasAnyAuthSession()) {
      await authFetch('/api/history', { method: 'DELETE' }).catch(() => {});
    }
  };

  const handleRecordActivity = useCallback(
    async (payload: {
      toolName: string;
      summary: string;
      inputBytes: number;
      outputBytes: number;
      itemCount: number;
    }) => {
      if (!hasAnyAuthSession()) return;
      try {
        const res = await authFetch('/api/activity', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const data = await res.json();
          setActivityLogs((prev) => [data.item, ...prev].slice(0, 30));
          const meRes = await authFetch('/api/me');
          if (meRes.ok) {
            const meData = await meRes.json();
            setStats(meData.stats);
          }
        }
      } catch {
        // Non-blocking activity log
      }
    },
    [],
  );

  const handleSaveThumbnail = async (payload: {
    videoId: string;
    title: string;
    authorName: string;
    resolution: string;
    notes: string;
  }) => {
    const res = await authFetch('/api/thumbnails', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save thumbnail.');
    setSavedThumbnails((prev) => [data.item, ...prev]);
    void refreshPlanUsage();
  };

  const handleDeleteThumbnail = async (id: number) => {
    const res = await authFetch(`/api/thumbnails/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setSavedThumbnails((prev) => prev.filter((item) => item.id !== id));
      void refreshPlanUsage();
    }
  };

  const handleSavePreset = async (
    toolType: 'compress' | 'resize',
    name: string,
    configJson: Record<string, unknown>,
  ) => {
    const res = await authFetch('/api/presets', {
      method: 'POST',
      body: JSON.stringify({ name, toolType, configJson }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save preset.');
    setPresets((prev) => [data.item, ...prev]);
  };

  const handleDeletePreset = async (id: number) => {
    const res = await authFetch(`/api/presets/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setPresets((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const handleUpdateProfile = async (
    displayName: string,
    channelHandle: string,
    avatarUrl?: string,
  ) => {
    setGuestName(displayName);
    try {
      localStorage.setItem(LOCAL_GUEST_NAME_KEY, displayName);
      if (avatarUrl !== undefined) {
        setGuestAvatar(avatarUrl);
        if (avatarUrl) {
          localStorage.setItem(LOCAL_GUEST_AVATAR_KEY, avatarUrl);
        } else {
          localStorage.removeItem(LOCAL_GUEST_AVATAR_KEY);
        }
      }
    } catch {
      // Ignore storage errors
    }

    if (!hasAnyAuthSession()) {
      return;
    }

    const res = await authFetch('/api/me', {
      method: 'PATCH',
      body: JSON.stringify({
        displayName,
        channelHandle,
        ...(avatarUrl !== undefined ? { avatarUrl } : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update profile.');
    setCreatorUser(data.user);
  };

  const syncPrefToServer = async (patch: Record<string, unknown>) => {
    if (!hasAnyAuthSession()) return;
    try {
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        setCreatorUser(data.user);
      }
    } catch {
      // Non-blocking preference sync
    }
  };

  const handleToggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    void syncPrefToServer({ themePref: serializeThemePref(next, colorTheme) });
  };

  const handleSelectColorTheme = (nextColor: ColorThemeId) => {
    setColorTheme(nextColor);
    void syncPrefToServer({ themePref: serializeThemePref(theme, nextColor) });
  };

  const handleSelectLanguage = (nextLang: SiteLanguage) => {
    setLanguage(nextLang);
    try {
      localStorage.setItem(LOCAL_LANG_KEY, nextLang);
    } catch {
      // Ignore storage errors
    }
  };

  const handleCompleteOnboarding = async (payload: OnboardingPayload) => {
    handleSelectLanguage(payload.language);
    await handleUpdateProfile(payload.displayName, payload.channelHandle, payload.avatarUrl);
    handleReturnFromLogin();
  };

  const handleSkipOnboarding = () => {
    handleReturnFromLogin();
  };

  const handleToggleSaveHistory = () => {
    const next = !saveHistory;
    setSaveHistory(next);
    try {
      localStorage.setItem(LOCAL_SAVE_HIST_KEY, String(next));
    } catch {
      // Ignore storage error
    }
    void syncPrefToServer({ saveHistory: next });
  };

  const handleToggleConfirmClear = () => {
    const next = !confirmClear;
    setConfirmClear(next);
    try {
      localStorage.setItem(LOCAL_CONFIRM_CLEAR_KEY, String(next));
    } catch {
      // Ignore storage error
    }
    void syncPrefToServer({ confirmClear: next });
  };

  const pushRouteUrl = (page: PageId, tab?: ToolsSubTab, videoId?: string | null) => {
    try {
      const nextPath = getPathForPage(page, tab, videoId);
      if (window.location.pathname !== nextPath) {
        const search = page === 'home' && window.location.search ? window.location.search : '';
        window.history.pushState({}, '', `${nextPath}${search}`);
      }
    } catch {
      // Ignore history errors in restricted sandboxes
    }
  };

  const handleOpenInspector = (videoId: string) => {
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return;
    if (activePage !== 'inspect') setPreviousPage(activePage);
    setInspectVideoId(videoId);
    setActivePage('inspect');
    pushRouteUrl('inspect', undefined, videoId);
    window.scrollTo(0, 0);
  };

  const handleNavigate = (page: PageId, tab?: ToolsSubTab, scrollToId?: string) => {
    if (tab) setToolsTab(tab);
    setActivePage(page);
    pushRouteUrl(page, page === 'tools' ? tab : undefined);
    if (scrollToId) {
      window.setTimeout(() => {
        document.getElementById(scrollToId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 90);
    } else {
      window.scrollTo(0, 0);
    }
  };

  const handleChangeToolsTab = (tab: ToolsSubTab) => {
    setToolsTab(tab);
    pushRouteUrl('tools', tab);
  };

  const handleHandoffToTool = (tab: ToolsSubTab, asset: HandoffImageAsset) => {
    setHandoffAsset(asset);
    setToolsTab(tab);
    setActivePage('tools');
    pushRouteUrl('tools', tab);
    window.scrollTo(0, 0);
  };

  const handleAnalyzeAsset = (asset: HandoffImageAsset) => {
    setAiAsset(asset);
    setActivePage('bot');
    pushRouteUrl('bot');
    window.scrollTo(0, 0);
  };

  const handleInspectInHome = (videoId: string) => {
    setHomeInspectTarget(videoId);
    setActivePage('home');
    pushRouteUrl('home');
    window.scrollTo(0, 0);
  };

  const isAuthenticated = Boolean(fbUser || sessionUser);
  const effectiveDisplayName =
    creatorUser?.displayName || fbUser?.displayName || sessionUser?.displayName || guestName || '';
  const effectiveAvatarUrl =
    creatorUser?.avatarUrl || fbUser?.photoURL || sessionUser?.avatarUrl || guestAvatar || '';

  const navCopy = (SITE_COPY[language] ?? SITE_COPY.en).nav;

  const primaryNavItems: { id: PageId; label: string; mobileLabel: string; icon: typeof Home }[] = [
    { id: 'home', label: navCopy.home, mobileLabel: navCopy.home, icon: Home },
    { id: 'bot', label: navCopy.bot, mobileLabel: navCopy.botShort, icon: Bot },
    { id: 'tools', label: navCopy.tools, mobileLabel: navCopy.tools, icon: Wrench },
    { id: 'discover', label: navCopy.discover, mobileLabel: navCopy.discover, icon: Radio },
    {
      id: 'saved',
      label: savedThumbnails.length > 0 ? `${navCopy.saved} (${savedThumbnails.length})` : navCopy.saved,
      mobileLabel: navCopy.saved,
      icon: Bookmark,
    },
  ];

  return (
    <div className="min-h-screen overflow-x-clip text-[var(--text)] pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-12">
      {/* Unified Single-Row Top Header */}
      <header className="sticky top-0 z-30 h-[58px] sm:h-[64px] border-b border-[var(--line)] bg-[var(--bg)]/88 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-2 sm:gap-8 px-2.5 sm:px-6 min-w-0">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            translate="no"
            data-no-translate="true"
            onClick={() => handleNavigate('home')}
            className="flex items-center gap-1.5 sm:gap-2.5 text-[15px] sm:text-xl font-display font-extrabold tracking-tight cursor-pointer whitespace-nowrap shrink-0"
          >
            <div
              className="grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-[10px] shadow-md shrink-0"
              style={{
                background: 'linear-gradient(135deg, var(--accent), var(--accent2))',
                boxShadow: '0 6px 18px color-mix(in srgb, var(--accent) 32%, transparent)',
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.3" className="w-4 h-4 sm:w-[18px] sm:h-[18px]">
                <rect x="3" y="5" width="18" height="14" rx="3" />
                <path d="m10 9 5 3-5 3z" fill="white" stroke="none" />
              </svg>
            </div>
            <span className="hidden min-[355px]:inline">
              Snap<em className="not-italic text-[var(--accent2)]">Thumb</em>
            </span>
          </button>

          {/* Zone 2: Desktop Primary Navigation */}
          <nav aria-label="Primary pages" className="hidden md:flex items-center gap-6">
            {primaryNavItems.map((item) => {
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`relative py-2 text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-[var(--text)]'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[1px] h-[2px] rounded-full bg-[var(--accent2)]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Compact Utilities + Account Anchor */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchModalOpen(true)}
              aria-label="Search YouTube videos"
              title="Search YouTube videos & hidden details"
              className="snap-secondary-btn grid h-[34px] w-[34px] sm:h-9 sm:w-9 place-items-center text-[var(--accent2)] cursor-pointer shrink-0"
            >
              <Search className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('history')}
              aria-label="Lookup History"
              title="Lookup History"
              className={`grid h-[34px] w-[34px] sm:h-9 sm:w-9 place-items-center rounded-[10px] border cursor-pointer transition-colors shrink-0 ${
                activePage === 'history'
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                  : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--text)] hover:border-[var(--line-strong)]'
              }`}
            >
              <Clock className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="snap-secondary-btn hidden min-[420px]:grid h-[34px] w-[34px] sm:h-9 sm:w-9 place-items-center cursor-pointer shrink-0"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setLanguageModalOpen(true)}
              aria-label={`Change website language (${getLanguageOption(language).name})`}
              title={`Language: ${getLanguageOption(language).nativeName}`}
              className="snap-secondary-btn inline-flex h-[34px] sm:h-9 items-center gap-1 px-2 sm:px-2.5 cursor-pointer shrink-0"
            >
              <Globe className={`h-4 w-4 text-[var(--accent2)] ${translatingLang ? 'animate-spin' : ''}`} />
              <span
                data-no-translate="true"
                className="hidden sm:inline text-[11px] font-bold uppercase text-[var(--text)]"
              >
                {getLanguageOption(language).badge}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('settings')}
              aria-label="Settings"
              title="Settings, Cookies & Disclaimer"
              className={`grid h-[34px] w-[34px] sm:h-9 sm:w-9 place-items-center rounded-[10px] border cursor-pointer transition-colors shrink-0 ${
                activePage === 'settings'
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                  : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--text)] hover:border-[var(--line-strong)]'
              }`}
            >
              <SettingsIcon className="h-4 w-4" />
            </button>

            <div className="hidden sm:block h-5 w-px bg-[var(--line)] mx-0.5" aria-hidden="true" />

            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => handleNavigate('profile')}
                aria-label="Creator Profile"
                className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] border px-2 sm:px-2.5 h-[34px] sm:h-9 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                  activePage === 'profile'
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text)]'
                    : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--text)] hover:border-[var(--line-strong)]'
                }`}
              >
                {effectiveAvatarUrl ? (
                  <img
                    src={effectiveAvatarUrl}
                    alt={effectiveDisplayName || 'Creator avatar'}
                    referrerPolicy="no-referrer"
                    className="h-5 w-5 rounded-full object-cover"
                  />
                ) : (
                  <UserIcon className="h-3.5 w-3.5 text-[var(--accent2)]" />
                )}
                <span className="max-w-[84px] truncate hidden lg:inline">
                  {effectiveDisplayName || 'Profile'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOpenLogin}
                disabled={authLoading}
                className="snap-primary-btn inline-flex h-[34px] sm:h-9 items-center gap-1.5 px-2.5 sm:px-3 rounded-[10px] text-xs whitespace-nowrap cursor-pointer disabled:opacity-60 shrink-0"
              >
                <LogIn className="h-3.5 w-3.5 shrink-0" />
                <span>{navCopy.signIn}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-[1200px] px-3.5 sm:px-6 pt-5 sm:pt-7">

        {syncError && activePage !== 'login' && (
          <div
            role="alert"
            className="mb-5 flex items-center justify-between gap-4 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300"
          >
            <span>{syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              className="underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <Suspense
          fallback={
            <div className="snap-card p-6 text-center text-sm text-[var(--muted)]">
              Loading page...
            </div>
          }
        >
        {visitedPages.has('home') && (
          <div className={activePage === 'home' ? 'snap-page-enter' : 'hidden'}>
            <HomePage
              initialInspectUrl={homeInspectTarget}
              onClearInitialInspect={() => setHomeInspectTarget(null)}
              isAuthenticated={isAuthenticated}
              onRequireAuth={handleOpenLogin}
              onSaveToVault={handleSaveThumbnail}
              onRecordLookup={(p) => void handleRecordLookup(p)}
              onRecordActivity={(p) => void handleRecordActivity(p)}
              onHandoffToTool={handleHandoffToTool}
              onAnalyzeAsset={handleAnalyzeAsset}
              onNavigatePage={handleNavigate}
              onOpenInspector={handleOpenInspector}
              displayName={effectiveDisplayName}
              avatarUrl={effectiveAvatarUrl}
              theme={theme}
              language={language}
              recentLookups={lookupHistory.slice(0, 4)}
            />
          </div>
        )}

        {visitedPages.has('bot') && (
          <div
            key={`bot-${workspaceSessionKey}`}
            className={activePage === 'bot' ? 'snap-page-enter' : 'hidden'}
          >
            <SnapThumbBotPage
              isAuthenticated={isAuthenticated}
              planUsage={planUsage}
              onSignIn={handleOpenLogin}
              onUsageUpdated={(next) => {
                setPlanUsage(next);
                void loadWorkspaceData();
              }}
              handoffAsset={aiAsset}
              onClearHandoff={() => setAiAsset(null)}
              language={language}
            />
          </div>
        )}

        {visitedPages.has('inspect') && (
          <div className={activePage === 'inspect' ? 'snap-page-enter' : 'hidden'}>
            <VideoInspectorPage
              videoId={inspectVideoId}
              isAuthenticated={isAuthenticated}
              onBack={() => handleNavigate(previousPage === 'inspect' ? 'home' : previousPage)}
              onRequireAuth={handleOpenLogin}
              onSaveToVault={handleSaveThumbnail}
              onRecordActivity={(p) => void handleRecordActivity(p)}
              onHandoffToTool={handleHandoffToTool}
              onAnalyzeAsset={handleAnalyzeAsset}
              onSelectVideo={handleOpenInspector}
            />
          </div>
        )}

        {visitedPages.has('saved') && (
          <div className={activePage === 'saved' ? 'snap-page-enter' : 'hidden'}>
            <SavedPage
              isAuthenticated={isAuthenticated}
              stats={stats}
              planUsage={planUsage}
              savedThumbnails={savedThumbnails}
              presets={presets}
              activityLogs={activityLogs}
              onSignIn={handleOpenLogin}
              onDeleteThumbnail={handleDeleteThumbnail}
              onDeletePreset={handleDeletePreset}
              onOpenInspector={handleOpenInspector}
              onAnalyzeAsset={handleAnalyzeAsset}
            />
          </div>
        )}

        {visitedPages.has('tools') && (
          <div className={activePage === 'tools' ? 'snap-page-enter' : 'hidden'}>
            <ToolsPage
              activeTab={toolsTab}
              onChangeTab={handleChangeToolsTab}
              handoffAsset={handoffAsset}
              onClearHandoff={() => setHandoffAsset(null)}
              onHandoffToTool={handleHandoffToTool}
              isAuthenticated={isAuthenticated}
              planUsage={planUsage}
              onUsageUpdated={(next) => {
                setPlanUsage(next);
                void loadWorkspaceData();
              }}
              presets={presets}
              onSavePreset={handleSavePreset}
              onRequireAuth={handleOpenLogin}
              onRecordLookup={(p) => void handleRecordLookup(p)}
              onOpenInHome={handleInspectInHome}
              onRecordActivity={(p) => void handleRecordActivity(p)}
            />
          </div>
        )}

        {visitedPages.has('discover') && (
          <div className={activePage === 'discover' ? 'snap-page-enter' : 'hidden'}>
            <DiscoverPage onOpenInspector={handleOpenInspector} />
          </div>
        )}

        {visitedPages.has('history') && (
          <div className={activePage === 'history' ? 'snap-page-enter' : 'hidden'}>
            <HistoryPage
              items={lookupHistory}
              isAuthenticated={isAuthenticated}
              confirmClear={confirmClear}
              onViewInHome={handleInspectInHome}
              onRemoveItem={handleRemoveHistoryItem}
              onClearHistory={handleClearHistory}
              onSignIn={handleOpenLogin}
            />
          </div>
        )}

        {visitedPages.has('guide') && (
          <div className={activePage === 'guide' ? 'snap-page-enter' : 'hidden'}>
            <FeaturesGuidePage onNavigatePage={handleNavigate} />
          </div>
        )}

        {(visitedPages.has('about') ||
          visitedPages.has('privacy') ||
          visitedPages.has('terms') ||
          visitedPages.has('dmca')) && (
          <div
            className={
              activePage === 'about' ||
              activePage === 'privacy' ||
              activePage === 'terms' ||
              activePage === 'dmca'
                ? 'snap-page-enter'
                : 'hidden'
            }
          >
            <LegalInfoPage
              section={
                activePage === 'privacy' ||
                activePage === 'terms' ||
                activePage === 'dmca' ||
                activePage === 'about'
                  ? activePage
                  : 'about'
              }
              onNavigatePage={handleNavigate}
            />
          </div>
        )}

        {visitedPages.has('contact') && (
          <div className={activePage === 'contact' ? 'snap-page-enter' : 'hidden'}>
            <ContactPage />
          </div>
        )}

        {activePage === 'login' && (
          <div className="snap-page-enter">
            <LoginPage
              isAuthenticated={isAuthenticated}
              authLoading={authLoading}
              signingIn={signingIn}
              pendingOnboarding={pendingOnboarding}
              language={language}
              authError={syncError}
              displayName={effectiveDisplayName}
              channelHandle={creatorUser?.channelHandle || ''}
              userEmail={creatorUser?.email || fbUser?.email || sessionUser?.email || undefined}
              avatarUrl={effectiveAvatarUrl}
              onEmailAuth={handleEmailAuth}
              onGoogleSignIn={() => void handleSignIn()}
              onCompleteOnboarding={handleCompleteOnboarding}
              onSkipOnboarding={handleSkipOnboarding}
              onSignOut={() => void handleSignOut()}
              onBack={handleReturnFromLogin}
            />
          </div>
        )}

        {visitedPages.has('profile') && (
          <div className={activePage === 'profile' ? 'snap-page-enter' : 'hidden'}>
            <ProfilePage
              isAuthenticated={isAuthenticated}
              authLoading={authLoading}
              user={creatorUser}
              googlePhotoUrl={fbUser?.photoURL}
              stats={stats}
              planUsage={planUsage}
              onSignIn={handleOpenLogin}
              onSignOut={() => void handleSignOut()}
              onSyncNow={loadWorkspaceData}
              onUpdateProfile={handleUpdateProfile}
              onNavigatePage={(p) => handleNavigate(p)}
            />
          </div>
        )}

        {visitedPages.has('settings') && (
          <div className={activePage === 'settings' ? 'snap-page-enter' : 'hidden'}>
            <SettingsPage
              theme={theme}
              colorTheme={colorTheme}
              language={language}
              saveHistory={saveHistory}
              confirmClear={confirmClear}
              isAuthenticated={isAuthenticated}
              userEmail={creatorUser?.email || fbUser?.email || sessionUser?.email || undefined}
              displayName={effectiveDisplayName}
              channelHandle={creatorUser?.channelHandle || ''}
              avatarUrl={effectiveAvatarUrl}
              planUsage={planUsage}
              onSignIn={handleOpenLogin}
              onUpdateProfile={handleUpdateProfile}
              onToggleTheme={handleToggleTheme}
              onSelectColorTheme={handleSelectColorTheme}
              onSelectLanguage={handleSelectLanguage}
              onToggleSaveHistory={handleToggleSaveHistory}
              onToggleConfirmClear={handleToggleConfirmClear}
              onNavigatePage={(p) => handleNavigate(p)}
            />
          </div>
        )}
        </Suspense>
      </main>

      {/* Clean Video-Inspired Dark Footer with Brand, Social Icons, Tool & Legal Links */}
      {activePage !== 'bot' && (
        <footer className="mt-12 border-t border-[var(--line)] bg-[#0b1322] text-slate-200">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6 py-7 sm:py-8 space-y-5">
            {/* Top Row: Brand Wordmark + Square Social / Contact Icon Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                translate="no"
                data-no-translate="true"
                onClick={() => handleNavigate('home')}
                className="flex items-center gap-2.5 text-lg font-display font-extrabold tracking-tight text-white cursor-pointer"
              >
                <div
                  className="grid h-9 w-9 place-items-center rounded-[10px] shadow-md shrink-0"
                  style={{
                    background: 'linear-gradient(135deg, var(--accent), var(--accent2))',
                  }}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.3" className="w-[18px] h-[18px]">
                    <rect x="3" y="5" width="18" height="14" rx="3" />
                    <path d="m10 9 5 3-5 3z" fill="white" stroke="none" />
                  </svg>
                </div>
                <span>
                  Snap<em className="not-italic text-[var(--accent2)]">Thumb</em>
                </span>
              </button>

              <div className="flex items-center gap-2.5">
                <a
                  href="/discover"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavigate('discover');
                  }}
                  aria-label="Discover YouTube Videos"
                  title="Discover Live YouTube Videos"
                  className="grid h-10 w-10 place-items-center rounded-xl border border-white/12 bg-white/5 text-slate-200 hover:border-[var(--accent-border)] hover:bg-white/10 hover:text-white transition-all active:scale-95"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-[18px] w-[18px]">
                    <rect x="2.5" y="5.5" width="19" height="13" rx="3.5" />
                    <path d="m10 9.5 5 2.5-5 2.5z" fill="currentColor" stroke="none" />
                  </svg>
                </a>
                <a
                  href="https://instagram.com/mohammadsalim___"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  title="Instagram @mohammadsalim___"
                  className="grid h-10 w-10 place-items-center rounded-xl border border-white/12 bg-white/5 text-slate-200 hover:border-[var(--accent-border)] hover:bg-white/10 hover:text-white transition-all active:scale-95"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-[18px] w-[18px]">
                    <rect x="3" y="3" width="18" height="18" rx="5" />
                    <circle cx="12" cy="12" r="4" />
                    <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
                  </svg>
                </a>
                <a
                  href="/contact"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavigate('contact');
                  }}
                  aria-label="Contact Support"
                  title="Contact Support"
                  className="grid h-10 w-10 place-items-center rounded-xl border border-white/12 bg-white/5 text-slate-200 hover:border-[var(--accent-border)] hover:bg-white/10 hover:text-white transition-all active:scale-95"
                >
                  <Mail className="h-[18px] w-[18px]" />
                </a>
              </div>
            </div>

            {/* Middle Row: Clean Horizontal Wrapped Links */}
            <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-5 gap-y-2.5 text-xs sm:text-[13px] font-bold text-slate-300">
              {[
                { href: '/guide', label: 'Features Guide', page: 'guide' as PageId },
                { href: '/tools/title-synergy', label: 'SnapThumb Title Synergy', page: 'tools' as PageId, tab: 'synergy' as ToolsSubTab },
                { href: '/tools/pdf', label: 'Image / Text to PDF', page: 'tools' as PageId, tab: 'pdf' as ToolsSubTab },
                { href: '/tools/qr-code', label: 'QR Code Studio', page: 'tools' as PageId, tab: 'qrcode' as ToolsSubTab },
                { href: '/about', label: 'About us', page: 'about' as PageId },
                { href: '/contact', label: 'Contact us', page: 'contact' as PageId },
                { href: '/privacy-policy', label: 'Privacy policy', page: 'privacy' as PageId },
                { href: '/terms', label: 'Terms & Conditions', page: 'terms' as PageId },
                { href: '/dmca', label: 'Copyright & DMCA', page: 'dmca' as PageId },
              ].map((link) => {
                const isActive =
                  activePage === link.page && (!link.tab || toolsTab === link.tab);
                return (
                  <a
                    key={link.href}
                    href={link.href}
                    onClick={(e) => {
                      e.preventDefault();
                      handleNavigate(link.page, link.tab);
                    }}
                    className={`transition-colors whitespace-nowrap ${
                      isActive
                        ? 'text-[var(--accent2)]'
                        : 'hover:text-white'
                    }`}
                  >
                    {link.label}
                  </a>
                );
              })}
            </nav>

            {/* Bottom Row: Copyright & Disclosure */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-white/10 text-xs font-bold text-slate-400">
              <span>
                © {new Date().getFullYear()}{' '}
                <span translate="no" data-no-translate="true" className="text-slate-200">
                  SnapThumb
                </span>
                . All rights reserved.
              </span>
              <span>Not affiliated with YouTube or Google LLC · Built for Creators</span>
            </div>
          </div>
        </footer>
      )}

      {/* Topbar Search Modal */}
      {searchModalOpen && (
        <Suspense fallback={null}>
          <TopSearchModal
            open={searchModalOpen}
            onClose={() => setSearchModalOpen(false)}
            onSelectVideo={handleOpenInspector}
          />
        </Suspense>
      )}

      {/* 59-Language Full-App Switcher Modal */}
      <LanguageModal
        open={languageModalOpen}
        value={language}
        translating={translatingLang}
        onSelect={handleSelectLanguage}
        onClose={() => setLanguageModalOpen(false)}
      />

      {/* Mobile-Only Fixed Bottom Tab Bar (5 Spacious Thumb-Ergonomic Tabs) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--line)] bg-[var(--panel)]/94 backdrop-blur-lg pb-[env(safe-area-inset-bottom,0px)]"
      >
        <div className="grid grid-cols-5">
          {primaryNavItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`relative flex min-h-[54px] min-w-0 flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--accent2)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 h-[2px] w-7 -translate-x-1/2 rounded-b-full bg-[var(--accent2)]"
                  />
                )}
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span className="max-w-full truncate">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

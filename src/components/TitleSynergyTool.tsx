import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Eye,
  FileText,
  Lock,
  Minimize2,
  MousePointerClick,
  Plus,
  Rocket,
  Sparkles,
  Target,
  TrendingUp,
  Upload,
  XCircle,
  Zap,
} from 'lucide-react';
import { FREE_PLAN_LIMITS, validateClientImageFile } from '../config/planLimits';
import { authFetch } from '../lib/firebase';
import type { HandoffImageAsset, PlanUsage, ToolsSubTab } from '../types';
import { extractYouTubeVideoId } from '../utils/youtube';
import sampleThumbImg from '../assets/images/sample_youtube_thumbnail_1797338285647.jpg';

interface SynergyCombo {
  title: string;
  thumbnailText: string;
  whyItWorks: string;
}

interface TitleSynergyResult {
  overlapScore: number;
  verdict: string;
  detectedThumbnailText: string;
  diagnosis: string[];
  combos: SynergyCombo[];
  provider: string;
  cached?: boolean;
}

interface TitleSynergyToolProps {
  handoffAsset: HandoffImageAsset | null;
  onClearHandoff: () => void;
  isAuthenticated: boolean;
  planUsage: PlanUsage | null;
  onUsageUpdated: (usage: PlanUsage) => void;
  onRequireAuth: () => void;
  onHandoffToTool: (tab: ToolsSubTab, asset: HandoffImageAsset) => void;
  onChangeTab: (tab: ToolsSubTab) => void;
}

const SYNERGY_FAQS = [
  {
    q: 'Is SnapThumb Title Synergy free?',
    a: 'Yes! Signed-in creators receive 5 free Arena AI audits every day, and identical repeated checks are served from cache with 0 credits used.',
  },
  {
    q: 'How does the daily Arena limit protect my account?',
    a: 'Your daily cap resets automatically at 00:00 UTC, and response caching ensures repeated checks on the same thumbnail and title do not burn extra Arena AI requests.',
  },
  {
    q: 'Why should thumbnails never repeat the video title?',
    a: 'Viewers scan the thumbnail first and read the title second. Using different complementary words creates a curiosity gap that boosts click-through rate.',
  },
  {
    q: 'Do you save or publish my uploaded thumbnails?',
    a: 'No. Uploaded thumbnails are inspected securely on-demand and never shared or published publicly.',
  },
];

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read uploaded image.'));
    reader.readAsDataURL(file);
  });
}

async function urlToDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not load image data.');
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not convert image.'));
    reader.readAsDataURL(blob);
  });
}

export function TitleSynergyTool({
  handoffAsset,
  onClearHandoff,
  isAuthenticated,
  planUsage,
  onUsageUpdated,
  onRequireAuth,
  onHandoffToTool,
  onChangeTab,
}: TitleSynergyToolProps) {
  const [previewUrl, setPreviewUrl] = useState<string>(sampleThumbImg);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [ytUrlInput, setYtUrlInput] = useState('');
  const [draftTitle, setDraftTitle] = useState('Building a Cinema Camera Rig Under $1,500');
  const [models, setModels] = useState<Array<{ id: string; label: string }>>([
    { id: 'arena-auto', label: 'Arena Auto (Best Top Router)' },
  ]);
  const [selectedModel, setSelectedModel] = useState('arena-auto');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audit, setAudit] = useState<TitleSynergyResult | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/studio/models')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.models?.length) setModels(d.models);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (handoffAsset?.url) {
      setPreviewUrl(handoffAsset.url);
      if (handoffAsset.file) {
        void fileToDataUrl(handoffAsset.file)
          .then((d) => setImageDataUrl(d))
          .catch(() => {});
      } else {
        void urlToDataUrl(handoffAsset.url)
          .then((d) => setImageDataUrl(d))
          .catch(() => {});
      }
      onClearHandoff();
    }
  }, [handoffAsset, onClearHandoff]);

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const err = await validateClientImageFile(file);
    if (err) {
      setError(err);
      return;
    }
    setPreviewUrl(URL.createObjectURL(file));
    const dataUrl = await fileToDataUrl(file);
    setImageDataUrl(dataUrl);
  };

  const handleLoadYoutube = async () => {
    setError(null);
    const vid = extractYouTubeVideoId(ytUrlInput);
    if (!vid) {
      setError('Enter a valid YouTube link or 11-character video ID.');
      return;
    }
    try {
      const res = await fetch(`/api/thumbnail/inspect?url=${encodeURIComponent(vid)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load YouTube video.');
      setPreviewUrl(`/api/thumbnail/download?videoId=${encodeURIComponent(vid)}&variant=maxresdefault&inline=1`);
      setImageDataUrl(null);
      if (data.title && !data.title.startsWith('YouTube Video (')) {
        setDraftTitle(data.title);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load YouTube thumbnail.');
    }
  };

  const handleRunAudit = async () => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    if (draftTitle.trim().length < 3) {
      setError('Enter your draft YouTube video title first.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      let payloadImage = imageDataUrl;
      let payloadYt: string | undefined;
      const parsedVid = extractYouTubeVideoId(ytUrlInput);
      if (!payloadImage && parsedVid && previewUrl.includes(parsedVid)) {
        payloadYt = parsedVid;
      } else if (!payloadImage) {
        payloadImage = await urlToDataUrl(previewUrl);
        setImageDataUrl(payloadImage);
      }

      const res = await authFetch('/api/studio/title-synergy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          draftTitle: draftTitle.trim(),
          imageDataUrl: payloadImage ?? undefined,
          videoIdOrUrl: payloadYt,
          model: selectedModel,
        }),
      });
      const data = await res.json();
      if (data.usage) onUsageUpdated(data.usage as PlanUsage);
      if (!res.ok) throw new Error(data.error || 'Zero-Repeat Audit failed.');
      setAudit(data as TitleSynergyResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not run SnapThumb Title Synergy audit.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyTitle = async (idx: number, title: string) => {
    try {
      await navigator.clipboard.writeText(title);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleSendToSafeZone = async () => {
    try {
      const res = await fetch(previewUrl);
      const blob = await res.blob();
      const file = new File([blob], 'synergy-thumbnail.jpg', { type: blob.type || 'image/jpeg' });
      onHandoffToTool('safezone', { name: file.name, url: URL.createObjectURL(blob), file });
    } catch {
      onHandoffToTool('safezone', { name: 'synergy-thumbnail.jpg', url: previewUrl });
    }
  };

  const arenaRemaining = planUsage?.arenaToolsRemaining ?? FREE_PLAN_LIMITS.arenaToolsPerDay;
  const arenaLimit = planUsage?.arenaToolsLimit ?? FREE_PLAN_LIMITS.arenaToolsPerDay;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      {/* 1. Magic-Picker Style Royal Blue Hero + Floating White Input Card */}
      <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-b from-[#1d63f2] to-[#1e4ed8] px-5 pt-7 pb-8 sm:px-8 sm:pt-9 sm:pb-10 text-white shadow-xl">
        <div className="mx-auto max-w-xl text-center space-y-2.5 mb-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-xs font-extrabold tracking-wide text-white">
            <Sparkles className="h-3.5 w-3.5 text-[#facc15]" />
            {isAuthenticated
              ? `${arenaRemaining} / ${arenaLimit} Free Arena Credits Today`
              : `${arenaLimit} Free Daily Arena Audits`}
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight">
            SnapThumb Title Synergy
          </h2>
          <p className="text-sm font-bold text-blue-100 leading-relaxed">
            Ensure your thumbnail never repeats your title. Generate 5 zero-repeat, high-CTR combos instantly.
          </p>
        </div>

        {/* Floating White Card */}
        <div className="mx-auto max-w-xl rounded-[26px] bg-white p-4 sm:p-6 text-slate-900 shadow-2xl space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-center">
            <div className="sm:col-span-5 overflow-hidden rounded-2xl border-2 border-slate-200 bg-slate-950 aspect-video relative">
              <img
                src={previewUrl}
                alt="Thumbnail preview"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>

            <div className="sm:col-span-7 space-y-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 hover:border-blue-500 hover:bg-blue-50 px-3.5 py-2.5 text-xs font-extrabold text-slate-800 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Upload className="h-4 w-4 text-[#1d63f2]" />
                Upload Thumbnail Image
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  void handleUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />

              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={ytUrlInput}
                  onChange={(e) => setYtUrlInput(e.target.value)}
                  placeholder="Or paste YouTube link..."
                  className="flex-1 min-w-0 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:border-[#1d63f2] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleLoadYoutube()}
                  className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-extrabold text-white hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  Fetch
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="synergy-draft-title"
              className="block text-xs font-extrabold text-slate-700"
            >
              What is your draft YouTube title?
            </label>
            <input
              id="synergy-draft-title"
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="Example: How I Built a Cinema Camera Rig Under $1,500"
              className="w-full rounded-2xl border-2 border-slate-200 bg-white px-4 py-3 text-sm font-extrabold text-slate-900 placeholder:text-slate-400 focus:border-[#1d63f2] focus:outline-none"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <label className="flex items-center gap-2 text-xs font-extrabold text-slate-600">
              <span>Arena Model:</span>
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-extrabold text-slate-800 focus:outline-none"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-extrabold text-rose-700">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleRunAudit()}
            disabled={loading}
            className="w-full rounded-2xl bg-[#facc15] hover:bg-[#eab308] active:scale-[0.99] px-5 py-3.5 text-base font-extrabold text-slate-950 shadow-md transition-all inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {!isAuthenticated && <Lock className="h-4 w-4" />}
            {loading ? 'Checking Synergy...' : 'Check Synergy Now'}
          </button>
        </div>
      </section>

      {/* Live Audit Output (renders right below Hero when completed) */}
      {audit && (
        <section className="rounded-[26px] border border-[var(--line)] bg-[var(--panel)] p-5 sm:p-7 shadow-lg space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-extrabold text-[var(--muted)]">
                Zero-Repeat Audit · {audit.provider}{' '}
                {audit.cached ? '(Cached · 0 credits used)' : ''}
              </div>
              <div className="mt-1 flex items-center gap-3">
                <span className="font-mono text-3xl font-extrabold text-[var(--text)]">
                  {audit.overlapScore}% Repeat
                </span>
                <span
                  className={`rounded-xl px-3 py-1 text-xs font-extrabold ${
                    audit.overlapScore <= 30
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : audit.overlapScore <= 60
                        ? 'bg-amber-500/15 text-amber-500'
                        : 'bg-rose-500/15 text-rose-500'
                  }`}
                >
                  {audit.verdict}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleSendToSafeZone()}
              className="snap-secondary-btn px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5 text-[var(--accent2)]" />
              Test in Safe-Zone
            </button>
          </div>

          <div className="snap-card-inner p-4 space-y-2 text-xs">
            <div className="font-extrabold text-[var(--text)]">
              Detected Thumbnail Text:{' '}
              <span className="text-[var(--accent2)] font-mono">
                {audit.detectedThumbnailText}
              </span>
            </div>
            <ul className="space-y-1 text-[var(--muted)] font-bold list-disc pl-4">
              {audit.diagnosis.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-extrabold text-[var(--text)]">
              5 Zero-Repeat Title + Thumbnail Combos
            </h3>
            {audit.combos.map((c, idx) => (
              <div
                key={idx}
                className="snap-card-inner p-4 space-y-1.5 flex flex-col gap-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-lg bg-[#1d63f2]/12 border border-[#1d63f2]/30 px-2.5 py-1 text-xs font-extrabold text-[#3b82f6]">
                    {idx + 1}. Thumb Text: “{c.thumbnailText}”
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyTitle(idx, c.title)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      copiedIdx === idx
                        ? 'bg-emerald-500 text-white'
                        : 'bg-[var(--bg-elevated)] text-[var(--text)] hover:text-[var(--accent2)] border border-[var(--line)]'
                    }`}
                  >
                    {copiedIdx === idx ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedIdx === idx ? 'Copied' : 'Copy Title'}
                  </button>
                </div>
                <div className="text-sm font-extrabold text-[var(--text)]">{c.title}</div>
                <p className="text-xs font-bold text-[var(--muted)]">{c.whyItWorks}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2. Illustrated 1-2-3-4 Step-by-Step Guide (Magic Picker Pattern) */}
      <section className="space-y-4">
        <div className="text-center space-y-1">
          <h3 className="font-display text-2xl font-extrabold text-[var(--text)]">
            How SnapThumb Title Synergy Works
          </h3>
          <p className="text-xs font-bold text-[var(--muted)]">
            Four quick steps to eliminate title-thumbnail repetition
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Step 1 */}
          <div className="rounded-[24px] border border-[var(--line)] bg-[var(--panel)] p-4 space-y-3.5">
            <div className="rounded-2xl bg-[#e6eefc] p-5 flex items-center justify-center min-h-[126px]">
              <div className="w-full max-w-[240px] rounded-2xl bg-white p-3 shadow-sm border border-blue-200 space-y-1.5 text-left">
                <div className="text-[11px] font-extrabold text-slate-600">Draft Video Title</div>
                <div className="rounded-lg border-2 border-[#1d63f2] px-2.5 py-1.5 text-xs font-extrabold text-slate-900">
                  I Tried $1 vs $1000 Gear
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1d63f2] text-xs font-extrabold text-white">
                1
              </span>
              <div className="space-y-0.5">
                <div className="text-sm font-extrabold text-[var(--text)]">
                  Upload Thumbnail &amp; Title
                </div>
                <p className="text-xs font-bold text-[var(--muted)]">
                  Upload your thumbnail artwork or paste a YouTube link and enter your draft title.
                </p>
              </div>
            </div>
          </div>

          {/* Step 2 */}
          <div className="rounded-[24px] border border-[var(--line)] bg-[var(--panel)] p-4 space-y-3.5">
            <div className="rounded-2xl bg-[#fef3c7] p-5 flex items-center justify-center min-h-[126px] relative">
              <div className="rounded-2xl bg-[#facc15] px-6 py-3 text-sm font-extrabold text-slate-950 shadow-md inline-flex items-center gap-2">
                Check Synergy Now
                <MousePointerClick className="h-5 w-5 text-slate-900" />
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1d63f2] text-xs font-extrabold text-white">
                2
              </span>
              <div className="space-y-0.5">
                <div className="text-sm font-extrabold text-[var(--text)]">
                  Tap Check Synergy Now
                </div>
                <p className="text-xs font-bold text-[var(--muted)]">
                  Arena AI scans your thumbnail text and compares it against your video title in seconds.
                </p>
              </div>
            </div>
          </div>

          {/* Step 3 */}
          <div className="rounded-[24px] border border-[var(--line)] bg-[var(--panel)] p-4 space-y-3.5">
            <div className="rounded-2xl bg-[#f1f5f9] p-4 flex flex-col items-center justify-center gap-2 min-h-[126px]">
              <div className="w-full max-w-[230px] rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2 text-[11px] font-extrabold text-slate-700 space-y-0.5">
                <div>1. Thumb: “IT BROKE”</div>
                <div>2. Thumb: “DAY 100”</div>
                <div>3. Thumb: “NO WAY”</div>
              </div>
              <div className="w-full max-w-[230px] rounded-xl bg-emerald-500 py-1.5 text-center text-xs font-extrabold text-white inline-flex items-center justify-center gap-1">
                <Check className="h-3.5 w-3.5" /> Copied
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1d63f2] text-xs font-extrabold text-white">
                3
              </span>
              <div className="space-y-0.5">
                <div className="text-sm font-extrabold text-[var(--text)]">Copy It</div>
                <p className="text-xs font-bold text-[var(--muted)]">
                  Pick from 5 zero-repeat Title + 2-Word Thumbnail combinations and copy in one tap.
                </p>
              </div>
            </div>
          </div>

          {/* Step 4 */}
          <div className="rounded-[24px] border border-[var(--line)] bg-[var(--panel)] p-4 space-y-3.5">
            <div className="rounded-2xl bg-[#e0f2fe] p-4 flex flex-col justify-center gap-2 min-h-[126px]">
              <div className="self-start rounded-xl bg-white px-3 py-1.5 text-[11px] font-extrabold text-slate-800 shadow-sm">
                Thumb: “WAIT FOR IT”
              </div>
              <div className="self-end rounded-xl bg-emerald-700 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-sm">
                Title: How I Fixed My Setup in 24 Hours
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1d63f2] text-xs font-extrabold text-white">
                4
              </span>
              <div className="space-y-0.5">
                <div className="text-sm font-extrabold text-[var(--text)]">
                  Publish &amp; Boost CTR
                </div>
                <p className="text-xs font-bold text-[var(--muted)]">
                  Pair your complementary hook and title on YouTube to spark instant curiosity.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Two-Column Comparison ("Repeated vs Zero-Repeat") */}
      <section className="space-y-4">
        <div className="text-center space-y-1">
          <h3 className="font-display text-2xl font-extrabold text-[var(--text)]">
            What is Zero-Repeat Synergy?
          </h3>
          <p className="text-xs font-bold text-[var(--muted)]">
            Two separate signals make viewers click twice as fast
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3.5">
          <div className="rounded-[22px] border border-[var(--line)] bg-[var(--panel)] p-5 text-center space-y-2.5">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500">
              <XCircle className="h-6 w-6" />
            </div>
            <div className="text-sm font-extrabold text-[var(--text)]">Repeated Title</div>
            <p className="text-xs font-bold text-[var(--muted)]">
              Same words on thumbnail &amp; title waste attention
            </p>
          </div>
          <div className="rounded-[22px] border border-[#1d63f2]/35 bg-[#1d63f2]/8 p-5 text-center space-y-2.5">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1d63f2] text-white">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div className="text-sm font-extrabold text-[var(--text)]">SnapThumb Synergy</div>
            <p className="text-xs font-bold text-[var(--muted)]">
              2-word visual hook + curiosity story title
            </p>
          </div>
        </div>
      </section>

      {/* 4. Fun / Best Ways to Use It */}
      <section className="space-y-3">
        <h3 className="font-display text-2xl font-extrabold text-center text-[var(--text)]">
          Best Ways to Use It
        </h3>
        <div className="space-y-2.5">
          {[
            {
              icon: Rocket,
              bg: 'bg-rose-500/15 text-rose-500',
              title: 'Audit Before Uploading',
              desc: 'Verify your thumbnail & title never say the same thing before hitting Publish.',
            },
            {
              icon: TrendingUp,
              bg: 'bg-sky-500/15 text-sky-500',
              title: 'Revive Low-CTR Videos',
              desc: 'Paste an existing YouTube link to swap stale text with 5 higher-curiosity combos.',
            },
            {
              icon: Zap,
              bg: 'bg-amber-500/15 text-amber-500',
              title: 'Test A/B Hook Angles',
              desc: 'Compare multiple Arena AI models to lock in the sharpest 2-word thumbnail hook.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-[20px] border border-[var(--line)] bg-[var(--panel)] p-4 flex items-center gap-3.5"
              >
                <div
                  className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${item.bg}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-[var(--text)]">{item.title}</div>
                  <p className="text-xs font-bold text-[var(--muted)]">{item.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Blue Tip Box */}
      <section className="rounded-[24px] bg-[#1d63f2] p-5 sm:p-6 text-white shadow-md">
        <div className="flex items-start gap-3.5">
          <div className="h-11 w-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <Target className="h-6 w-6 text-[#facc15]" />
          </div>
          <div className="space-y-1">
            <div className="text-sm font-extrabold text-white">
              Smart Daily Arena Limit Protection
            </div>
            <p className="text-xs font-bold text-blue-100 leading-relaxed">
              Every signed-in creator gets {FREE_PLAN_LIMITS.arenaToolsPerDay} free Arena AI audits per day (resets at 00:00 UTC). Repeated audits on the same thumbnail and title load straight from cache with 0 credits used.
            </p>
          </div>
        </div>
      </section>

      {/* 6. Common Questions Accordion */}
      <section className="space-y-3">
        <h3 className="font-display text-2xl font-extrabold text-center text-[var(--text)]">
          Common Questions
        </h3>
        <div className="space-y-2">
          {SYNERGY_FAQS.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={faq.q}
                className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="text-xs sm:text-sm font-extrabold text-[var(--text)]">
                    {faq.q}
                  </span>
                  {isOpen ? (
                    <ChevronDown className="h-4 w-4 text-[#1d63f2] shrink-0 rotate-180 transition-transform" />
                  ) : (
                    <Plus className="h-4 w-4 text-[#1d63f2] shrink-0" />
                  )}
                </button>
                {isOpen && (
                  <div className="px-4 pb-3.5 text-xs font-bold text-[var(--muted)] leading-relaxed">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 7. More Free Tools (3-Card Colorful Square Icon Grid) */}
      <section className="space-y-3 pb-2">
        <h3 className="font-display text-2xl font-extrabold text-center text-[var(--text)]">
          More Free Tools
        </h3>
        <div className="grid grid-cols-3 gap-3">
          {[
            {
              tab: 'safezone' as ToolsSubTab,
              label: 'Safe-Zone',
              icon: Eye,
              bg: 'bg-emerald-500',
            },
            {
              tab: 'filesize' as ToolsSubTab,
              label: 'Under 2 MB',
              icon: Minimize2,
              bg: 'bg-rose-500',
            },
            {
              tab: 'pdf' as ToolsSubTab,
              label: 'Image to PDF',
              icon: FileText,
              bg: 'bg-amber-400 text-slate-950',
            },
          ].map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.tab}
                type="button"
                onClick={() => onChangeTab(tool.tab)}
                className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 flex flex-col items-center gap-2.5 text-center hover:border-[var(--accent-border)] cursor-pointer transition-colors"
              >
                <div
                  className={`h-12 w-12 rounded-2xl flex items-center justify-center text-white shadow-sm ${tool.bg}`}
                >
                  <Icon className="h-6 w-6" />
                </div>
                <span className="text-xs font-extrabold text-[var(--text)]">{tool.label}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import {
  Heart,
  MessageCircle,
  Monitor,
  Share2,
  Smartphone,
  Tv,
  Upload,
} from 'lucide-react';
import { validateClientImageFile } from '../config/planLimits';
import type { HandoffImageAsset } from '../types';

interface SafeZonePreviewerProps {
  handoffAsset: HandoffImageAsset | null;
  onClearHandoff: () => void;
}

import sampleBannerImg from '../assets/images/sample_channel_banner_1797338286121.jpg';
import sampleThumbImg from '../assets/images/sample_youtube_thumbnail_1797338285647.jpg';
import sampleAvatarImg from '../assets/images/sample_avatar_creator_1797338286084.jpg';

const SAMPLE_BANNER = sampleBannerImg;
const SAMPLE_THUMBNAIL = sampleThumbImg;
const SAMPLE_AVATAR = sampleAvatarImg;

type PreviewMode = 'thumbnail' | 'banner' | 'shorts';

export function SafeZonePreviewer({ handoffAsset, onClearHandoff }: SafeZonePreviewerProps) {
  const [mode, setMode] = useState<PreviewMode>('thumbnail');
  const [imageUrl, setImageUrl] = useState<string>(SAMPLE_THUMBNAIL);
  const [feedTheme, setFeedTheme] = useState<'dark' | 'light'>('dark');
  const [videoTitle, setVideoTitle] = useState(
    'Building a Cinema Camera Rig Under $1,500 — Full Studio Breakdown',
  );
  const [channelName, setChannelName] = useState('SnapThumb Creator');
  const [viewsLabel, setViewsLabel] = useState('48K views · 3 hours ago');
  const [durationLabel, setDurationLabel] = useState('14:28');
  const [showGuides, setShowGuides] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadedBlobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (uploadedBlobUrlRef.current) URL.revokeObjectURL(uploadedBlobUrlRef.current);
    };
  }, []);

  useEffect(() => {
    if (handoffAsset?.url) {
      setImageUrl(handoffAsset.url);
      setMode('thumbnail');
      onClearHandoff();
    }
  }, [handoffAsset, onClearHandoff]);

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const validationError = await validateClientImageFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (uploadedBlobUrlRef.current) {
      URL.revokeObjectURL(uploadedBlobUrlRef.current);
    }
    const nextUrl = URL.createObjectURL(file);
    uploadedBlobUrlRef.current = nextUrl;
    setImageUrl(nextUrl);
  };

  return (
    <div className="space-y-5">
      <div className="snap-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-[var(--text)]">
              Thumbnail Feed, Shorts &amp; Banner Safe-Zone
            </h2>
            <p className="mt-0.5 text-xs font-bold text-[var(--text-secondary)]">
              Check real-world feed readability, mobile truncation, and HUD overlay collisions before uploading.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('thumbnail');
                  if (imageUrl === SAMPLE_BANNER) setImageUrl(SAMPLE_THUMBNAIL);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer min-h-[34px] transition-colors ${
                  mode === 'thumbnail'
                    ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                    : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                Thumbnail Feed
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('shorts');
                  if (imageUrl === SAMPLE_BANNER) setImageUrl(SAMPLE_THUMBNAIL);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer min-h-[34px] transition-colors ${
                  mode === 'shorts'
                    ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                    : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                Shorts 9:16
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('banner');
                  if (imageUrl === SAMPLE_THUMBNAIL) setImageUrl(SAMPLE_BANNER);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer min-h-[34px] transition-colors ${
                  mode === 'banner'
                    ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                    : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                Banner (2560×1440)
              </button>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="snap-primary-btn inline-flex items-center gap-2 px-4 py-2 text-xs whitespace-nowrap cursor-pointer min-h-[38px]"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Artwork
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                void handleUpload(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-2.5 text-xs font-bold text-rose-600 dark:text-rose-300"
          >
            {error}
          </div>
        )}
      </div>

      {mode === 'thumbnail' && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-4 snap-card p-5 space-y-4 h-fit">
            <h3 className="text-sm font-extrabold text-[var(--text)]">
              Feed Simulation Controls
            </h3>

            <div className="space-y-1.5">
              <label
                htmlFor="sim-title"
                className="block text-xs font-bold text-[var(--muted)]"
              >
                Video Title
              </label>
              <textarea
                id="sim-title"
                rows={2}
                value={videoTitle}
                onChange={(e) => setVideoTitle(e.target.value)}
                className="snap-input w-full px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="sim-channel"
                  className="block text-xs font-bold text-[var(--muted)]"
                >
                  Channel Name
                </label>
                <input
                  id="sim-channel"
                  type="text"
                  value={channelName}
                  onChange={(e) => setChannelName(e.target.value)}
                  className="snap-input w-full px-3 py-1.5 text-xs font-bold"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="sim-duration"
                  className="block text-xs font-bold text-[var(--muted)]"
                >
                  Timestamp Badge
                </label>
                <input
                  id="sim-duration"
                  type="text"
                  value={durationLabel}
                  onChange={(e) => setDurationLabel(e.target.value)}
                  className="snap-input w-full px-3 py-1.5 text-xs font-mono font-bold"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="sim-views"
                className="block text-xs font-bold text-[var(--muted)]"
              >
                Views &amp; Publish Time
              </label>
              <input
                id="sim-views"
                type="text"
                value={viewsLabel}
                onChange={(e) => setViewsLabel(e.target.value)}
                className="snap-input w-full px-3 py-1.5 text-xs font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-bold text-[var(--muted)]">
                Simulated YouTube Surface
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
                {(['dark', 'light'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFeedTheme(t)}
                    className={`rounded-lg py-1.5 text-xs font-bold capitalize cursor-pointer min-h-[34px] transition-colors ${
                      feedTheme === t
                        ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                        : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {t} Mode
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setImageUrl(SAMPLE_THUMBNAIL)}
              className="snap-secondary-btn w-full px-3 py-2 text-xs font-bold cursor-pointer min-h-[38px]"
            >
              Reset to Sample Thumbnail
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
              void handleUpload(e.dataTransfer.files?.[0]);
            }}
            className={`xl:col-span-8 rounded-2xl border p-6 space-y-6 transition-colors ${
              feedTheme === 'dark'
                ? 'border-white/10 bg-[#0F0F0F] text-white'
                : 'border-zinc-200 bg-white text-zinc-900'
            } ${isDragging ? 'ring-2 ring-[var(--accent2)]' : ''}`}
          >
            <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
              <div className="md:col-span-7 space-y-2">
                <div className="text-xs font-bold opacity-85">Desktop Home Grid Card</div>
                <div className="space-y-3">
                  <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-zinc-800">
                    <img
                      src={imageUrl}
                      alt="Desktop feed thumbnail preview"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-2 right-2 rounded bg-black/85 px-1.5 py-0.5 text-xs font-mono font-bold text-white tabular-nums">
                      {durationLabel}
                    </span>
                  </div>
                  <div className="flex gap-3">
                    <img
                      src={SAMPLE_AVATAR}
                      alt="Channel avatar"
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold leading-snug line-clamp-2">
                        {videoTitle}
                      </div>
                      <div className="mt-1 text-xs font-semibold opacity-80">
                        {channelName} · {viewsLabel}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="md:col-span-5 space-y-5">
                <div className="space-y-2">
                  <div className="text-xs font-bold opacity-85">Watch Next Sidebar (Compact)</div>
                  <div className="flex gap-2.5">
                    <div className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-lg bg-zinc-800">
                      <img
                        src={imageUrl}
                        alt="Sidebar compact thumbnail preview"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute bottom-1 right-1 rounded bg-black/85 px-1 py-0.5 text-[11px] font-mono font-bold text-white tabular-nums">
                        {durationLabel}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-snug line-clamp-2">
                        {videoTitle}
                      </div>
                      <div className="mt-1 text-xs font-semibold opacity-80 truncate">{channelName}</div>
                      <div className="text-xs font-semibold opacity-75 truncate">{viewsLabel}</div>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold opacity-85">Mobile List Card (375px)</div>
                  <div
                    className={`rounded-lg border p-3 ${
                      feedTheme === 'dark' ? 'border-zinc-800' : 'border-zinc-200'
                    }`}
                  >
                    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-zinc-800">
                      <img
                        src={imageUrl}
                        alt="Mobile thumbnail preview"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute bottom-1.5 right-1.5 rounded bg-black/85 px-1.5 py-0.5 text-[11px] font-mono font-bold text-white tabular-nums">
                        {durationLabel}
                      </span>
                    </div>
                    <div className="mt-2.5 text-xs font-bold leading-snug line-clamp-2">
                      {videoTitle}
                    </div>
                    <div className="mt-0.5 text-xs font-semibold opacity-80 truncate">
                      {channelName} · {viewsLabel}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {mode === 'shorts' && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void handleUpload(e.dataTransfer.files?.[0]);
          }}
          className={`snap-card p-5 sm:p-6 space-y-5 ${
            isDragging ? 'ring-2 ring-[var(--accent2)]' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-bold text-[var(--muted)]">
              YouTube Shorts / Reels 9:16 Safe-Zone (Keep faces &amp; captions out of shaded UI zones)
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-[var(--text)] cursor-pointer">
              <input
                type="checkbox"
                checked={showGuides}
                onChange={(e) => setShowGuides(e.target.checked)}
                className="h-4 w-4 rounded accent-[#149e99]"
              />
              Show Shorts HUD Overlay
            </label>
          </div>

          <div className="flex justify-center">
            <div className="relative aspect-[9/16] w-full max-w-[320px] overflow-hidden rounded-3xl border-2 border-[var(--line-strong)] bg-black shadow-2xl">
              <img
                src={imageUrl}
                alt="Shorts 9:16 safe-zone preview"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              {showGuides && (
                <>
                  {/* Top Search/Status Unsafe Area */}
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[12%] border-b border-dashed border-amber-400/80 bg-amber-500/15 flex items-center justify-center">
                    <span className="rounded bg-black/75 px-2 py-0.5 text-[10px] font-mono font-bold text-amber-200">
                      Top UI Margin
                    </span>
                  </div>

                  {/* Right Action Stack Unsafe Zone */}
                  <div className="pointer-events-none absolute right-2 bottom-20 w-12 rounded-xl border border-dashed border-rose-400/80 bg-rose-500/20 py-3 flex flex-col items-center gap-4 text-white">
                    <div className="flex flex-col items-center text-[10px] font-bold">
                      <Heart className="h-5 w-5" />
                      <span>24K</span>
                    </div>
                    <div className="flex flex-col items-center text-[10px] font-bold">
                      <MessageCircle className="h-5 w-5" />
                      <span>412</span>
                    </div>
                    <div className="flex flex-col items-center text-[10px] font-bold">
                      <Share2 className="h-5 w-5" />
                      <span>Share</span>
                    </div>
                  </div>

                  {/* Bottom Title/Channel Unsafe Zone */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[24%] border-t border-dashed border-rose-400/80 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-3.5 flex flex-col justify-end text-white pr-16">
                    <div className="flex items-center gap-2">
                      <img
                        src={SAMPLE_AVATAR}
                        alt=""
                        className="h-6 w-6 rounded-full object-cover"
                      />
                      <span className="text-xs font-extrabold truncate">@{channelName.replace(/\s+/g, '')}</span>
                    </div>
                    <p className="mt-1 text-xs font-bold leading-snug line-clamp-2">
                      {videoTitle}
                    </p>
                  </div>

                  {/* Central Safe-Zone Frame */}
                  <div className="pointer-events-none absolute left-3 right-16 top-[14%] bottom-[26%] rounded-xl border-2 border-dashed border-[#2dd4bf]/85 flex items-start justify-start p-2">
                    <span className="rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-mono font-bold text-[#2dd4bf]">
                      Safe Text &amp; Subject Area
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {mode === 'banner' && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void handleUpload(e.dataTransfer.files?.[0]);
          }}
          className={`snap-card p-5 sm:p-6 space-y-5 ${
            isDragging ? 'ring-2 ring-[var(--accent2)]' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-[var(--muted)]">
              <span className="inline-flex items-center gap-1.5">
                <Tv className="h-3.5 w-3.5" />
                Full Frame: 2560×1440 (TV)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Monitor className="h-3.5 w-3.5" />
                Desktop Strip: 2560×423
              </span>
              <span className="inline-flex items-center gap-1.5 font-extrabold text-[var(--accent2)]">
                <Smartphone className="h-3.5 w-3.5" />
                Always-Visible Safe Center: 1546×423
              </span>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-[var(--text)] cursor-pointer">
              <input
                type="checkbox"
                checked={showGuides}
                onChange={(e) => setShowGuides(e.target.checked)}
                className="h-4 w-4 rounded accent-[#149e99]"
              />
              Show Safe-Zone Guides
            </label>
          </div>

          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-[var(--line)] bg-black">
            <img
              src={imageUrl}
              alt="YouTube channel banner safe-zone preview"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            {showGuides && (
              <>
                <div
                  className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 border-y border-amber-400/80 bg-amber-400/10"
                  style={{ height: `${(423 / 1440) * 100}%` }}
                />
                <div
                  className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 border-2 border-dashed border-[#2dd4bf] bg-[#149e99]/10 flex items-end justify-center pb-2"
                  style={{
                    width: `${(1546 / 2560) * 100}%`,
                    height: `${(423 / 1440) * 100}%`,
                  }}
                >
                  <span className="rounded bg-black/85 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-xs font-mono font-bold text-white text-center leading-tight">
                    Safe Center (1546×423)
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

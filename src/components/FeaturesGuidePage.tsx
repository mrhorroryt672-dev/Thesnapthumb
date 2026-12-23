import {
  Archive,
  ArrowRight,
  BookOpen,
  Bookmark,
  Bot,
  Download,
  Eye,
  FileText,
  Gauge,
  Hash,
  Layers,
  Maximize2,
  Minimize2,
  QrCode,
  Radio,
} from 'lucide-react';
import { FREE_PLAN_LIMITS } from '../config/planLimits';
import type { PageId, ToolsSubTab } from '../types';
import { PageHeader } from './PageHeader';

interface FeaturesGuidePageProps {
  onNavigatePage: (page: PageId, toolTab?: ToolsSubTab) => void;
}

interface GuideEntry {
  icon: typeof Download;
  title: string;
  whatItDoes: string;
  howToUse: string;
  page: PageId;
  toolTab?: ToolsSubTab;
  cta: string;
}

const GUIDE_ITEMS: GuideEntry[] = [
  {
    icon: Download,
    title: 'HD Thumbnail Grabber & In-Site Player',
    whatItDoes:
      'Extracts every official YouTube thumbnail size (1280×720 HD, 640×480 SD, 480×360 HQ, 320×180 MQ) and plays videos directly inside SnapThumb with shareable timestamp links and embed codes.',
    howToUse:
      'Paste any YouTube watch URL, Shorts link, or 11-character video ID on Home and click Get Thumbnail.',
    page: 'home',
    cta: 'Open Grabber',
  },
  {
    icon: Bot,
    title: `SnapThumb Bot (${FREE_PLAN_LIMITS.aiScansPerDay} Free Messages / Day)`,
    whatItDoes:
      'ChatGPT/Gemini-style creator assistant that reads uploaded thumbnails, pasted screenshots, and YouTube links to suggest higher-CTR titles, tags, hooks, and visual fixes.',
    howToUse:
      'Sign in free, attach or Ctrl+V paste an image (or drop a YouTube link), and ask your question.',
    page: 'bot',
    cta: 'Open SnapThumb Bot',
  },
  {
    icon: Eye,
    title: 'Full-Page Video Inspector',
    whatItDoes:
      'Reveals hidden YouTube video tags, hashtags, exact publish date, duration, view count, channel URL, and all thumbnail resolutions in one place.',
    howToUse:
      'Click Inspect on any fetched thumbnail, live feed card, or top-bar search result.',
    page: 'discover',
    cta: 'Explore Videos',
  },
  {
    icon: Layers,
    title: `Bulk Thumbnail Downloader (.ZIP)`,
    whatItDoes: `Inspects up to ${FREE_PLAN_LIMITS.bulkMaxBatch} YouTube URLs at once and bundles all selected thumbnails into a single organized .zip file.`,
    howToUse: 'Paste multiple YouTube links (one per line) inside Tools → Bulk ZIP and click Export ZIP.',
    page: 'tools',
    toolTab: 'bulk',
    cta: 'Open Bulk ZIP',
  },
  {
    icon: FileText,
    title: 'Image & Text to PDF Maker',
    whatItDoes:
      'Combines multiple images, captions, headings, and notes into a clean A4 or Letter PDF directly in your browser without watermarks.',
    howToUse: 'Add images and optional text in Tools → Image / Text to PDF, then download your PDF.',
    page: 'tools',
    toolTab: 'pdf',
    cta: 'Open PDF Maker',
  },
  {
    icon: Archive,
    title: 'File to ZIP Converter',
    whatItDoes:
      'Packages thumbnails, images, audio/B-roll assets, or documents into a compressed .zip archive privately in your browser.',
    howToUse: 'Drop files in Tools → File to ZIP, adjust folder paths if needed, and build your archive.',
    page: 'tools',
    toolTab: 'zip',
    cta: 'Open File to ZIP',
  },
  {
    icon: Minimize2,
    title: 'Image Compressor',
    whatItDoes:
      'Batch converts and compresses PNG, JPG, and WebP images with custom quality slider and live before/after comparison.',
    howToUse: 'Upload images in Tools → Compressor and adjust format/quality or apply saved presets.',
    page: 'tools',
    toolTab: 'compress',
    cta: 'Open Compressor',
  },
  {
    icon: Gauge,
    title: 'Under 2 MB / Target KB Optimizer',
    whatItDoes:
      'Automatically tunes image quality and scale to fit under YouTube’s 2 MB thumbnail cap, 500 KB, 150 KB, or any custom KB limit.',
    howToUse: 'Pick a target KB/MB preset in Tools → Target KB/MB and upload your image.',
    page: 'tools',
    toolTab: 'filesize',
    cta: 'Open Target KB/MB',
  },
  {
    icon: Maximize2,
    title: 'Width × Height Image Resizer',
    whatItDoes:
      'Resizes images to exact pixel dimensions with one-click presets for YouTube Thumbnails (1280×720), Banners (2560×1440), and Shorts (1080×1920).',
    howToUse: 'Upload an image in Tools → Width × Height, pick a preset or enter custom pixels, and export.',
    page: 'tools',
    toolTab: 'resize',
    cta: 'Open Resizer',
  },
  {
    icon: QrCode,
    title: 'QR Code Generator (PNG & Vector SVG)',
    whatItDoes:
      'Generates scannable custom QR codes for YouTube channels (?sub_confirmation=1), videos, websites, or links with custom colors and lossless SVG/PNG downloads.',
    howToUse: 'Paste any URL or @handle in Tools → QR Maker, customize colors or error correction, and export.',
    page: 'tools',
    toolTab: 'qrcode',
    cta: 'Open QR Maker',
  },
  {
    icon: Layers,
    title: 'YouTube Feed & Banner Safe-Zone Previewer',
    whatItDoes:
      'Checks whether YouTube’s timestamp badge covers your thumbnail text and verifies how 2560×1440 banners crop on TV, desktop, tablet, and mobile.',
    howToUse: 'Upload your thumbnail or banner inside Tools → Feed Safe-Zone and toggle device overlays.',
    page: 'tools',
    toolTab: 'safezone',
    cta: 'Open Safe-Zone',
  },
  {
    icon: Hash,
    title: 'Quick Video ID Extractor',
    whatItDoes:
      'Pulls the clean 11-character YouTube Video ID out of watch links, youtu.be URLs, Shorts, and embed links in one click.',
    howToUse: 'Paste any YouTube URL inside Tools → Video ID to extract and copy the ID.',
    page: 'tools',
    toolTab: 'quickid',
    cta: 'Open Video ID',
  },
  {
    icon: Radio,
    title: 'Discover Live Videos & Saved Cloud Vault',
    whatItDoes: `Browse live gaming & tech streams in Discover, bookmark favorite thumbnails into your ${FREE_PLAN_LIMITS.savedLibraryMaxMb} MB Cloud Vault, and revisit ${FREE_PLAN_LIMITS.historyRetentionDays}-day lookup history.`,
    howToUse: 'Switch between Discover, Saved, and History from the navigation bar anytime.',
    page: 'discover',
    cta: 'Open Discover',
  },
];

export function FeaturesGuidePage({ onNavigatePage }: FeaturesGuidePageProps) {
  return (
    <div className="space-y-5">
      <PageHeader
        icon={BookOpen}
        title="SnapThumb Features Guide"
        actions={
          <button
            type="button"
            onClick={() => onNavigatePage('tools')}
            className="snap-primary-btn px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer min-h-[38px]"
          >
            Open Tools Hub
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {GUIDE_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <article key={item.title} className="snap-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center gap-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h2 className="text-base font-bold text-[var(--text)] leading-snug">
                    {item.title}
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                  {item.whatItDoes}
                </p>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  <strong className="text-[var(--text)]">How to use:</strong> {item.howToUse}
                </p>
              </div>

              <div className="pt-2 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => onNavigatePage(item.page, item.toolTab)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent2)] hover:underline cursor-pointer"
                >
                  {item.cta}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <section className="snap-card p-5 sm:p-6">
        <div className="flex items-center gap-2.5 mb-3">
          <Bookmark className="h-4 w-4 text-[var(--accent2)]" />
          <h2 className="text-base font-bold text-[var(--text)]">Free Plan Allowances</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="snap-card-inner p-3">
            <div className="text-[var(--muted)]">SnapThumb Bot</div>
            <div className="mt-0.5 font-mono font-bold text-[var(--text)]">
              {FREE_PLAN_LIMITS.aiScansPerDay} messages / day
            </div>
          </div>
          <div className="snap-card-inner p-3">
            <div className="text-[var(--muted)]">Saved Vault</div>
            <div className="mt-0.5 font-mono font-bold text-[var(--text)]">
              {FREE_PLAN_LIMITS.savedLibraryMaxMb} MB free
            </div>
          </div>
          <div className="snap-card-inner p-3">
            <div className="text-[var(--muted)]">Bulk Downloader</div>
            <div className="mt-0.5 font-mono font-bold text-[var(--text)]">
              {FREE_PLAN_LIMITS.bulkMaxBatch} URLs / batch
            </div>
          </div>
          <div className="snap-card-inner p-3">
            <div className="text-[var(--muted)]">Upload Cap</div>
            <div className="mt-0.5 font-mono font-bold text-[var(--text)]">
              {FREE_PLAN_LIMITS.maxImageUploadMb} MB · {FREE_PLAN_LIMITS.historyRetentionDays}d history
            </div>
          </div>
        </div>
      </section>

      <section className="snap-card p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-[var(--text)]">How SnapThumb Works</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
          <div className="snap-card-inner p-4 space-y-1.5">
            <div className="font-mono font-bold text-[var(--accent2)]">01 · Paste or Upload</div>
            <div className="text-sm font-bold text-[var(--text)]">Drop a YouTube link or image</div>
            <p className="text-[var(--muted)] leading-relaxed">
              Paste any watch URL, Shorts link, youtu.be link, live URL, or 11-character video ID—or upload an image directly into Tools or SnapThumb Bot.
            </p>
          </div>
          <div className="snap-card-inner p-4 space-y-1.5">
            <div className="font-mono font-bold text-[var(--accent2)]">02 · Inspect &amp; Optimize</div>
            <div className="text-sm font-bold text-[var(--text)]">Check HD sizes, tags &amp; safe zones</div>
            <p className="text-[var(--muted)] leading-relaxed">
              Preview only resolutions that actually exist on YouTube, inspect public tags/hashtags, resize W×H, compress under 2 MB, or chat with SnapThumb Bot.
            </p>
          </div>
          <div className="snap-card-inner p-4 space-y-1.5">
            <div className="font-mono font-bold text-[var(--accent2)]">03 · Export &amp; Save</div>
            <div className="text-sm font-bold text-[var(--text)]">Download clean files or sync</div>
            <p className="text-[var(--muted)] leading-relaxed">
              Download JPG/WebP/PNG, ZIP archives, or PDFs directly on desktop and mobile—or bookmark favorites into your synced Cloud Library.
            </p>
          </div>
        </div>
      </section>

      <section className="snap-card p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-bold text-[var(--text)]">Frequently Asked Questions</h2>
        <div className="divide-y divide-[var(--line)]">
          {[
            {
              q: 'Why is 1280×720 HD sometimes unavailable for older videos or Shorts?',
              a: 'YouTube only generates a maxresdefault (1280×720) thumbnail when the creator uploads a high-resolution custom cover. SnapThumb automatically checks which sizes exist and falls back to SD (640×480) or HQ (480×360) so you never download a blank placeholder.',
            },
            {
              q: 'Does SnapThumb upload my personal images when I compress, resize, or make a PDF?',
              a: 'No. All image compression, target KB/MB optimization, dimension resizing, PDF creation, ZIP bundling, and safe-zone previews run locally in your browser. Only images you explicitly send to SnapThumb Bot are sent over HTTPS for AI review.',
            },
            {
              q: 'What is included in the Free Plan and how many SnapThumb Bot messages do I get?',
              a: `Core thumbnail downloading and browser tools are free. Signed-in accounts receive ${FREE_PLAN_LIMITS.aiScansPerDay} free SnapThumb Bot messages per day (resetting at 00:00 UTC), ${FREE_PLAN_LIMITS.bulkMaxBatch} URLs per bulk batch, ${FREE_PLAN_LIMITS.savedLibraryMaxMb} MB Cloud Vault storage, and ${FREE_PLAN_LIMITS.historyRetentionDays}-day lookup history.`,
            },
            {
              q: 'Do downloads work on Android, iPhone (Safari), and desktop browsers?',
              a: 'Yes. SnapThumb routes thumbnail files through a clean download handler and sanitizes file names so JPG, ZIP, and PDF downloads work reliably across mobile and desktop browsers.',
            },
          ].map((faq) => (
            <details key={faq.q} className="group py-3 first:pt-1 last:pb-1">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-xs sm:text-sm font-bold text-[var(--text)] hover:text-[var(--accent2)]">
                <span>{faq.q}</span>
                <span className="font-mono text-[var(--accent2)] group-open:rotate-45 transition-transform">+</span>
              </summary>
              <p className="mt-2 text-xs sm:text-sm text-[var(--muted)] leading-relaxed pr-4">
                {faq.a}
              </p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

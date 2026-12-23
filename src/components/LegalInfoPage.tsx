import { BookOpen, Cookie, FileText, Mail, ShieldAlert, ShieldCheck } from 'lucide-react';
import { FREE_PLAN_LIMITS } from '../config/planLimits';
import type { PageId, ToolsSubTab } from '../types';
import { PageHeader } from './PageHeader';

export type LegalSectionId = 'about' | 'privacy' | 'terms' | 'dmca';

interface LegalInfoPageProps {
  section: LegalSectionId;
  onNavigatePage: (page: PageId, tab?: ToolsSubTab) => void;
}

const SECTION_TABS: { id: LegalSectionId; label: string; icon: typeof ShieldCheck }[] = [
  { id: 'about', label: 'About SnapThumb', icon: BookOpen },
  { id: 'privacy', label: 'Privacy & Cookies', icon: Cookie },
  { id: 'terms', label: 'Terms & Conditions', icon: FileText },
  { id: 'dmca', label: 'Copyright & DMCA', icon: ShieldAlert },
];

export function LegalInfoPage({ section, onNavigatePage }: LegalInfoPageProps) {
  const activeMeta = SECTION_TABS.find((t) => t.id === section) ?? SECTION_TABS[0];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={activeMeta.icon}
        title={activeMeta.label}
        subtitle="Transparent policies, product scope, and creator support information for SnapThumb."
      >
        <div className="flex overflow-x-auto sm:flex-wrap gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1 pb-1.5 sm:pb-1">
          {SECTION_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigatePage(tab.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer min-h-[38px] ${
                  active
                    ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                    : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </PageHeader>

      {section === 'about' && (
        <div className="space-y-4">
          <section className="snap-card p-5 sm:p-6 space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-[var(--text)]">
              Built for Fast YouTube Creator Workflows
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              SnapThumb is an independent web utility suite designed to help video creators, designers, and editors inspect publicly available YouTube thumbnails, review metadata tags, convert and compress images privately in the browser, and brainstorm CTR improvements with SnapThumb Bot.
            </p>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Browser tools—including the Image Compressor, Under 2 MB Target Optimizer, Width × Height Resizer, Image &amp; Text to PDF Maker, File to ZIP Converter, and Feed Safe-Zone Previewer—process images directly inside your browser without uploading your files to external image servers.
            </p>
          </section>

          <section className="snap-card p-5 sm:p-6 space-y-3">
            <h2 className="text-base font-bold text-[var(--text)]">Independence Disclosure</h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              SnapThumb is an independent platform and is <strong>not affiliated with, endorsed by, or sponsored by YouTube or Google LLC</strong>. YouTube trademarks, video thumbnails, titles, and channel assets belong to their respective creators and rights holders.
            </p>
          </section>

          <section className="snap-card p-5 sm:p-6 space-y-3">
            <h2 className="text-base font-bold text-[var(--text)]">Direct Support &amp; Contact</h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              For support questions, bug reports, or feedback, reach us by email at{' '}
              <a
                href="mailto:mrhorroryt672@gmail.com"
                className="font-semibold text-[var(--accent2)] hover:underline"
              >
                mrhorroryt672@gmail.com
              </a>
              , on Instagram{' '}
              <a
                href="https://instagram.com/mohammadsalim___"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--accent2)] hover:underline"
              >
                @mohammadsalim___
              </a>
              , or via our{' '}
              <button
                type="button"
                onClick={() => onNavigatePage('contact')}
                className="font-semibold text-[var(--accent2)] hover:underline cursor-pointer"
              >
                Contact Support form
              </button>
              .
            </p>
          </section>
        </div>
      )}

      {section === 'privacy' && (
        <div className="space-y-4">
          <section className="snap-card p-5 sm:p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[var(--accent2)] shrink-0" />
              <h2 className="text-base sm:text-lg font-bold text-[var(--text)]">
                What Data SnapThumb Stores &amp; Why
              </h2>
            </div>
            <ul className="list-disc pl-5 space-y-2 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              <li>
                <strong>Browser-First Processing:</strong> Files opened in PDF Maker, File to ZIP, Image Compressor, Target KB/MB Optimizer, Width × Height Resizer, and Feed Safe-Zone Previewer stay on your device.
              </li>
              <li>
                <strong>Account &amp; Synced Workspace:</strong> If you sign in with Google (Firebase Authentication) or Email, we store your display name, optional handle/avatar, Saved Thumbnails (up to {FREE_PLAN_LIMITS.savedLibraryMaxMb} MB), compression/resize presets, and {FREE_PLAN_LIMITS.historyRetentionDays}-day lookup history in encrypted PostgreSQL storage so you can access them across devices.
              </li>
              <li>
                <strong>SnapThumb Bot Requests:</strong> Messages and attached images sent to SnapThumb Bot are forwarded securely through our server to the Gemini API with stateless interaction mode (<code className="font-mono text-xs">store: false</code>). We store only brief usage/quota logs for your account&apos;s daily Free Plan limit ({FREE_PLAN_LIMITS.aiScansPerDay} messages/day).
              </li>
              <li>
                <strong>Local Browser Storage:</strong> Preferences such as light/dark theme, accent palette, language, and guest lookup history are stored locally in your browser&apos;s <code className="font-mono text-xs">localStorage</code>.
              </li>
            </ul>
          </section>

          <section className="snap-card p-5 sm:p-6 space-y-3">
            <h2 className="text-base font-bold text-[var(--text)]">Cookies &amp; Free Plan Advertising</h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              SnapThumb uses essential HTTP-only session cookies solely to keep signed-in creator accounts authenticated securely. On the Free Plan, SnapThumb may display non-intrusive Google AdSense placements; when AdSense is active on a live domain, Google and its partners may use cookies or device identifiers in accordance with Google&apos;s advertising privacy policies and applicable regional consent rules.
            </p>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              You can clear local preferences at any time from your browser settings or ask for account deletion by emailing{' '}
              <a
                href="mailto:mrhorroryt672@gmail.com"
                className="font-semibold text-[var(--accent2)] hover:underline"
              >
                mrhorroryt672@gmail.com
              </a>
              .
            </p>
          </section>
        </div>
      )}

      {section === 'terms' && (
        <div className="space-y-4">
          <section className="snap-card p-5 sm:p-6 space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-[var(--text)]">
              Terms of Service &amp; Free Plan Scope
            </h2>
            <ul className="list-disc pl-5 space-y-2 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              <li>
                <strong>Public Lookup &amp; Creator Utility:</strong> SnapThumb provides lookup and preview utilities for publicly accessible YouTube video metadata and official thumbnail images, alongside client-side image/document tools.
              </li>
              <li>
                <strong>Free Plan Allowances:</strong> Core thumbnail lookup/download and client-side tools are free. Signed-in accounts include {FREE_PLAN_LIMITS.aiScansPerDay} SnapThumb Bot messages per day (UTC reset), {FREE_PLAN_LIMITS.bulkMaxBatch} URLs per bulk batch, {FREE_PLAN_LIMITS.maxImageUploadMb} MB / {FREE_PLAN_LIMITS.maxImageDimension}×{FREE_PLAN_LIMITS.maxImageDimension} px image cap, {FREE_PLAN_LIMITS.savedLibraryMaxMb} MB Saved Vault storage, and {FREE_PLAN_LIMITS.historyRetentionDays}-day history retention. SnapThumb Pro is currently marked Coming Soon with no paid checkout active.
              </li>
              <li>
                <strong>Acceptable Use:</strong> You agree not to abuse automated scraping endpoints, bypass rate limits, impersonate creators, or use downloaded artwork in violation of copyright or platform policies.
              </li>
              <li>
                <strong>Availability Disclaimer:</strong> Public YouTube feed and metadata responses depend on third-party availability and are provided &ldquo;as is&rdquo; without uptime guarantees.
              </li>
            </ul>
          </section>
        </div>
      )}

      {section === 'dmca' && (
        <div className="space-y-4">
          <section className="snap-card p-5 sm:p-6 space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-[var(--text)]">
              Copyright Ownership &amp; Fair-Use Notice
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              All video thumbnails, titles, descriptions, tags, and channel artwork retrieved through SnapThumb remain the exclusive property of their respective copyright owners and YouTube creators. SnapThumb does not host copyrighted video files or claim ownership over third-party media.
            </p>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Users are solely responsible for ensuring that any downloaded thumbnail, frame, or reference material is used in compliance with copyright law, fair use, creator permissions, or their own channel assets.
            </p>
          </section>

          <section className="snap-card p-5 sm:p-6 space-y-3">
            <h2 className="text-base font-bold text-[var(--text)]">DMCA &amp; Takedown Contact</h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Because SnapThumb proxies public thumbnail URLs directly from official YouTube image endpoints rather than maintaining a permanent public media archive, removing content at the source on YouTube immediately removes it from SnapThumb lookups. If you believe any cached public review, saved reference, or page on SnapThumb infringes your rights, please email{' '}
              <a
                href="mailto:mrhorroryt672@gmail.com"
                className="font-semibold text-[var(--accent2)] hover:underline"
              >
                mrhorroryt672@gmail.com
              </a>{' '}
              with the specific URL and ownership details so we can review promptly.
            </p>
          </section>
        </div>
      )}

      <div className="snap-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[var(--muted)]">
          Need direct assistance or want to report a broken tool?
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigatePage('guide')}
            className="snap-secondary-btn px-3.5 py-2 text-xs font-semibold cursor-pointer min-h-[38px]"
          >
            Features &amp; FAQ
          </button>
          <button
            type="button"
            onClick={() => onNavigatePage('contact')}
            className="snap-primary-btn px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer min-h-[38px]"
          >
            <Mail className="h-3.5 w-3.5" />
            Contact Support
          </button>
        </div>
      </div>
    </div>
  );
}

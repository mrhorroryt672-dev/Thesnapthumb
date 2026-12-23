import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Check,
  ClipboardPaste,
  Copy,
  FileText,
  Gauge,
  Hash,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  QrCode,
  Target,
  Wrench,
  X,
} from 'lucide-react';
import { AdSlot } from './AdSlot';
import { BulkDownloaderPage } from './BulkDownloaderPage';
import { DimensionResizer } from './DimensionResizer';
import { FileSizeCompressor } from './FileSizeCompressor';
import { ImageCompressor } from './ImageCompressor';
import { PageHeader } from './PageHeader';
import { PdfGenerator } from './PdfGenerator';
import { QrCodeGenerator } from './QrCodeGenerator';
import { SafeZonePreviewer } from './SafeZonePreviewer';
import { TitleSynergyTool } from './TitleSynergyTool';
import { ZipConverter } from './ZipConverter';
import type { HandoffImageAsset, MediaPresetRow, PlanUsage, ToolsSubTab } from '../types';
import { extractYouTubeVideoId } from '../utils/youtube';

interface ToolsPageProps {
  activeTab: ToolsSubTab;
  onChangeTab: (tab: ToolsSubTab) => void;
  handoffAsset: HandoffImageAsset | null;
  onClearHandoff: () => void;
  onHandoffToTool: (tab: ToolsSubTab, asset: HandoffImageAsset) => void;
  isAuthenticated: boolean;
  planUsage: PlanUsage | null;
  onUsageUpdated: (usage: PlanUsage) => void;
  presets: MediaPresetRow[];
  onSavePreset: (
    toolType: 'compress' | 'resize',
    name: string,
    configJson: Record<string, unknown>,
  ) => Promise<void>;
  onRequireAuth: () => void;
  onRecordLookup: (payload: { videoId: string; title: string; authorName: string }) => void;
  onOpenInHome: (videoId: string) => void;
  onRecordActivity: (payload: {
    toolName: string;
    summary: string;
    inputBytes: number;
    outputBytes: number;
    itemCount: number;
  }) => void;
}

const TOOL_TABS: {
  id: ToolsSubTab;
  label: string;
  subtitle: string;
  icon: typeof Archive;
}[] = [
  {
    id: 'bulk',
    label: 'Bulk ZIP',
    subtitle: 'Batch fetch multiple YouTube thumbnails and export ZIP packs or PDF contact sheets.',
    icon: LayoutGrid,
  },
  {
    id: 'synergy',
    label: 'SnapThumb Title Synergy',
    subtitle: 'AI title & thumbnail CTR synergy audit powered by SnapThumb.',
    icon: Target,
  },
  {
    id: 'pdf',
    label: 'Image / Text to PDF',
    subtitle: 'Build multi-page creator briefs or clean photo album PDFs with live paper preview.',
    icon: FileText,
  },
  {
    id: 'zip',
    label: 'File to ZIP',
    subtitle: 'Compress assets into clean .ZIP packages or extract files from existing archives.',
    icon: Archive,
  },
  {
    id: 'compress',
    label: 'Compressor',
    subtitle: 'Shrink image weight with live split-compare slider and WebP/JPEG conversion.',
    icon: Minimize2,
  },
  {
    id: 'filesize',
    label: 'Target KB/MB',
    subtitle: 'Hit an exact byte cap like < 2 MB for YouTube thumbnails automatically.',
    icon: Gauge,
  },
  {
    id: 'resize',
    label: 'Width × Height',
    subtitle: 'Resize, rotate, flip, and crop images for YouTube, Shorts, Instagram, and X.',
    icon: Maximize2,
  },
  {
    id: 'qrcode',
    label: 'QR Maker',
    subtitle: 'Designer QR codes with custom module shapes, gradients, center logos, SVG & PDF print.',
    icon: QrCode,
  },
  {
    id: 'safezone',
    label: 'Feed Safe-Zone',
    subtitle: 'Simulate YouTube Desktop, Mobile, Shorts 9:16, and Channel Banner safe zones.',
    icon: Layers,
  },
  {
    id: 'quickid',
    label: 'Video ID',
    subtitle: 'Extract clean 11-character YouTube IDs, short links, and embed snippets in one click.',
    icon: Hash,
  },
];

export function ToolsPage({
  activeTab,
  onChangeTab,
  handoffAsset,
  onClearHandoff,
  onHandoffToTool,
  isAuthenticated,
  planUsage,
  onUsageUpdated,
  presets,
  onSavePreset,
  onRequireAuth,
  onRecordLookup,
  onOpenInHome,
  onRecordActivity,
}: ToolsPageProps) {
  const [visitedTabs, setVisitedTabs] = useState<Set<ToolsSubTab>>(() => new Set([activeTab]));
  const [idInput, setIdInput] = useState('');
  const [extractedId, setExtractedId] = useState<string | null>(null);
  const [idError, setIdError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const tabButtonRefs = useRef<Partial<Record<ToolsSubTab, HTMLButtonElement | null>>>({});

  useEffect(() => {
    setVisitedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });

    const el = tabButtonRefs.current[activeTab];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeTab]);

  const activeMeta = TOOL_TABS.find((t) => t.id === activeTab) ?? TOOL_TABS[0];

  const copyText = async (key: string, value: string) => {
    setIdError(null);
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setIdError('Clipboard copy was blocked.');
    }
  };

  const handleExtractId = async (rawValue = idInput) => {
    setIdError(null);
    const parsed = extractYouTubeVideoId(rawValue);
    if (!parsed) {
      setExtractedId(null);
      setIdError('Invalid YouTube URL or 11-character video ID.');
      return;
    }
    setExtractedId(parsed);
    try {
      await navigator.clipboard.writeText(parsed);
      setCopiedKey('id');
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard optional
    }
  };

  const handlePasteUrl = async () => {
    setIdError(null);
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        setIdError('Clipboard is empty.');
        return;
      }
      setIdInput(text);
      void handleExtractId(text);
    } catch {
      setIdError('Clipboard access was blocked. Paste manually.');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Wrench}
        title="Media & Converter Toolkit"
        subtitle={activeMeta.subtitle}
      >
        <div className="flex overflow-x-auto sm:flex-wrap gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1 pb-1.5 sm:pb-1">
          {TOOL_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabButtonRefs.current[tab.id] = el;
                }}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold whitespace-nowrap transition-all cursor-pointer min-h-[38px] ${
                  active
                    ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)] shadow-xs'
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

      {visitedTabs.has('bulk') && (
        <div className={activeTab === 'bulk' ? '' : 'hidden'}>
          <BulkDownloaderPage
            embedded
            onRecordLookup={onRecordLookup}
            onRecordActivity={onRecordActivity}
            onOpenInHome={onOpenInHome}
          />
        </div>
      )}

      {visitedTabs.has('synergy') && (
        <div className={activeTab === 'synergy' ? '' : 'hidden'}>
          <TitleSynergyTool
            handoffAsset={handoffAsset}
            onClearHandoff={onClearHandoff}
            isAuthenticated={isAuthenticated}
            planUsage={planUsage}
            onUsageUpdated={onUsageUpdated}
            onRequireAuth={onRequireAuth}
            onHandoffToTool={onHandoffToTool}
            onChangeTab={onChangeTab}
          />
        </div>
      )}

      {visitedTabs.has('pdf') && (
        <div className={activeTab === 'pdf' ? '' : 'hidden'}>
          <PdfGenerator onRecordActivity={onRecordActivity} />
        </div>
      )}

      {visitedTabs.has('zip') && (
        <div className={activeTab === 'zip' ? '' : 'hidden'}>
          <ZipConverter onRecordActivity={onRecordActivity} />
        </div>
      )}

      {visitedTabs.has('compress') && (
        <div className={activeTab === 'compress' ? '' : 'hidden'}>
          <ImageCompressor
            handoffAsset={handoffAsset}
            onClearHandoff={onClearHandoff}
            onHandoffToTool={onHandoffToTool}
            isAuthenticated={isAuthenticated}
            presets={presets}
            onSavePreset={(name, cfg) => onSavePreset('compress', name, cfg)}
            onRequireAuth={onRequireAuth}
            onRecordActivity={onRecordActivity}
          />
        </div>
      )}

      {visitedTabs.has('filesize') && (
        <div className={activeTab === 'filesize' ? '' : 'hidden'}>
          <FileSizeCompressor
            handoffAsset={handoffAsset}
            onClearHandoff={onClearHandoff}
            onHandoffToTool={onHandoffToTool}
            onRecordActivity={onRecordActivity}
          />
        </div>
      )}

      {visitedTabs.has('resize') && (
        <div className={activeTab === 'resize' ? '' : 'hidden'}>
          <DimensionResizer
            handoffAsset={handoffAsset}
            onClearHandoff={onClearHandoff}
            onHandoffToTool={onHandoffToTool}
            isAuthenticated={isAuthenticated}
            presets={presets}
            onSavePreset={(name, cfg) => onSavePreset('resize', name, cfg)}
            onRequireAuth={onRequireAuth}
            onRecordActivity={onRecordActivity}
          />
        </div>
      )}

      {visitedTabs.has('qrcode') && (
        <div className={activeTab === 'qrcode' ? '' : 'hidden'}>
          <QrCodeGenerator onRecordActivity={onRecordActivity} />
        </div>
      )}

      {visitedTabs.has('safezone') && (
        <div className={activeTab === 'safezone' ? '' : 'hidden'}>
          <SafeZonePreviewer handoffAsset={handoffAsset} onClearHandoff={onClearHandoff} />
        </div>
      )}

      {visitedTabs.has('quickid') && (
        <div className={activeTab === 'quickid' ? 'snap-card p-5 sm:p-6 space-y-4' : 'hidden'}>
          <h2 className="text-lg font-extrabold text-[var(--text)]">Quick Video ID Extractor</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleExtractId();
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1 min-w-0">
              <input
                type="text"
                value={idInput}
                onChange={(e) => setIdInput(e.target.value)}
                placeholder="Paste YouTube link (Watch, Shorts, Live, Embed, or youtu.be)"
                className="snap-input w-full px-4 py-3 pr-10 text-sm font-bold"
              />
              {idInput && (
                <button
                  type="button"
                  onClick={() => {
                    setIdInput('');
                    setExtractedId(null);
                    setIdError(null);
                  }}
                  aria-label="Clear URL"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handlePasteUrl()}
                className="snap-secondary-btn px-3.5 py-3 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[42px]"
              >
                <ClipboardPaste className="h-3.5 w-3.5 text-[var(--accent2)]" />
                Paste
              </button>
              <button
                type="submit"
                className="snap-primary-btn flex-1 sm:flex-none px-5 py-3 text-sm whitespace-nowrap cursor-pointer min-h-[42px]"
              >
                Extract ID
              </button>
            </div>
          </form>
          {idError && <p className="text-xs font-bold text-rose-600 dark:text-rose-300">{idError}</p>}
          {extractedId && (
            <div className="snap-card-inner p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <img
                  src={`/api/thumbnail/download?videoId=${encodeURIComponent(extractedId)}&variant=hqdefault&inline=1`}
                  alt={`Preview for ${extractedId}`}
                  referrerPolicy="no-referrer"
                  className="w-full sm:w-36 aspect-video rounded-lg object-cover bg-black/50 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--muted)]">Extracted Video ID</div>
                  <div className="mt-0.5 text-xl font-mono font-extrabold text-[var(--green)] break-all">
                    {extractedId}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenInHome(extractedId)}
                      className="snap-primary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      Open in Grabber
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeTab('bulk')}
                      className="snap-secondary-btn px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      Bulk Tool
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeTab('qrcode')}
                      className="snap-secondary-btn px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      Make QR Code
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 border-t border-[var(--line)] pt-3">
                {[
                  { key: 'id', label: 'Video ID', val: extractedId },
                  { key: 'short', label: 'Short Link', val: `https://youtu.be/${extractedId}` },
                  {
                    key: 'watch',
                    label: 'Watch URL',
                    val: `https://www.youtube.com/watch?v=${extractedId}`,
                  },
                  {
                    key: 'embed',
                    label: 'Embed HTML',
                    val: `<iframe width="560" height="315" src="https://www.youtube.com/embed/${extractedId}" allowfullscreen></iframe>`,
                  },
                ].map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 min-w-0"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-[var(--muted)]">{row.label}</div>
                      <div className="text-xs font-mono font-bold text-[var(--text)] truncate">
                        {row.val}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText(row.key, row.val)}
                      className="snap-secondary-btn px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {copiedKey === row.key ? (
                        <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedKey === row.key ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      <AdSlot placement="tools-bottom" />
    </div>
  );
}

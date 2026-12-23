import type { PageId, ToolsSubTab } from '../types';

export interface SeoRouteEntry {
  path: string;
  page: PageId;
  toolTab?: ToolsSubTab;
  title: string;
  description: string;
  keywords: string;
  priority: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  navLabel: string;
}

export const SEO_ROUTES: SeoRouteEntry[] = [
  {
    path: '/',
    page: 'home',
    title: 'SnapThumb – YouTube Thumbnail Downloader, SnapThumb Bot & 8 Free Tools',
    description:
      'Download HD YouTube & Shorts thumbnails free, inspect tags & views, chat with SnapThumb Bot, compress under 2 MB, resize W×H, bulk export ZIP & create PDFs.',
    keywords:
      'YouTube thumbnail downloader, SnapThumb Bot, free creator toolkit, Shorts thumbnail grabber, image compressor under 2MB, bulk thumbnail downloader, image to PDF, YouTube safe zone preview, SnapThumb',
    priority: '1.0',
    changefreq: 'weekly',
    navLabel: 'Home',
  },
  {
    path: '/snapthumb-bot',
    page: 'bot',
    title: 'SnapThumb Bot – AI Thumbnail & Creator Chat Assistant | SnapThumb',
    description:
      'Chat with SnapThumb Bot like ChatGPT. Upload thumbnails or paste YouTube links for instant CTR feedback, title ideas, tag strategy, and visual design fixes.',
    keywords:
      'SnapThumb Bot, AI thumbnail chatbot, YouTube AI assistant, thumbnail feedback chat, creator AI chatbot',
    priority: '0.9',
    changefreq: 'weekly',
    navLabel: 'Bot',
  },
  {
    path: '/tools',
    page: 'tools',
    title: 'Free Creator Tools – Bulk ZIP, PDF, Compress, Resize, QR & Safe-Zone | SnapThumb',
    description:
      'All-in-one browser tools for creators: Bulk Thumbnail ZIP Downloader, Image & Text to PDF, File to ZIP, Image Compressor, Target KB/MB Optimizer, Width × Height Resizer, QR Code Generator, Safe-Zone Previewer, and Video ID Extractor.',
    keywords:
      'free creator tools, bulk YouTube thumbnail downloader, YouTube image tools, PDF converter, ZIP converter, QR code maker, image optimizer, thumbnail resizer',
    priority: '0.9',
    changefreq: 'weekly',
    navLabel: 'Tools',
  },
  {
    path: '/bulk-downloader',
    page: 'tools',
    toolTab: 'bulk',
    title: 'Bulk YouTube Thumbnail Downloader with ZIP Export – SnapThumb',
    description:
      'Inspect up to 5 YouTube video or Shorts links at once and download HD thumbnails together as a single organized ZIP archive, free.',
    keywords:
      'bulk YouTube thumbnail downloader, multiple thumbnail downloader ZIP, batch YouTube Shorts thumbnail download',
    priority: '0.9',
    changefreq: 'weekly',
    navLabel: 'Tools → Bulk ZIP',
  },
  {
    path: '/tools/title-synergy',
    page: 'tools',
    toolTab: 'synergy',
    title: 'SnapThumb Title Synergy – Zero-Repeat Thumbnail & Title Optimizer',
    description:
      'Check if your thumbnail text repeats your YouTube video title and generate 5 high-curiosity non-repeating Title + 2-word Thumbnail Text combinations.',
    keywords:
      'SnapThumb Title Synergy, YouTube title thumbnail synergy, avoid repeating thumbnail text, YouTube CTR optimizer, Arena AI',
    priority: '0.9',
    changefreq: 'weekly',
    navLabel: 'Tools → SnapThumb Title Synergy',
  },
  {
    path: '/tools/pdf',
    page: 'tools',
    toolTab: 'pdf',
    title: 'Free Image & Text to PDF Converter Online – SnapThumb',
    description:
      'Combine multiple photos and formatted text into a clean downloadable A4 PDF document directly in your browser with zero uploads or watermarks.',
    keywords:
      'image to PDF converter free, photo to PDF maker, text to PDF online, browser PDF builder without watermark',
    priority: '0.9',
    changefreq: 'weekly',
    navLabel: 'Tools → PDF',
  },
  {
    path: '/tools/zip',
    page: 'tools',
    toolTab: 'zip',
    title: 'Free File & Folder to ZIP Converter Online – SnapThumb',
    description:
      'Bundle multiple images, thumbnails, or documents into a single compressed .zip archive instantly inside your browser — free and private.',
    keywords:
      'file to ZIP converter online free, create ZIP archive in browser, bulk image to ZIP',
    priority: '0.8',
    changefreq: 'weekly',
    navLabel: 'Tools → ZIP',
  },
  {
    path: '/tools/compress',
    page: 'tools',
    toolTab: 'compress',
    title: 'Free Image Compressor – WebP, JPEG & PNG Optimizer | SnapThumb',
    description:
      'Compress PNG, JPG, and WebP images with custom quality control and instant before/after size comparison directly in your browser.',
    keywords:
      'image compressor free, compress thumbnail online, WebP JPEG optimizer, reduce image size online',
    priority: '0.9',
    changefreq: 'weekly',
    navLabel: 'Tools → Compress',
  },
  {
    path: '/tools/size-target',
    page: 'tools',
    toolTab: 'filesize',
    title: 'Compress Image Under 2 MB, 500 KB or Custom Size – SnapThumb',
    description:
      'Automatically optimize YouTube thumbnails and images to fit under 2 MB, 500 KB, 150 KB, or any exact KB/MB target limit directly in your browser.',
    keywords:
      'compress image under 2MB, YouTube thumbnail under 2MB, compress photo to 500KB, target file size image compressor',
    priority: '0.9',
    changefreq: 'weekly',
    navLabel: 'Tools → Target KB/MB',
  },
  {
    path: '/tools/resize',
    page: 'tools',
    toolTab: 'resize',
    title: 'Image Width & Height Resizer with YouTube Presets – SnapThumb',
    description:
      'Resize images to exact pixel dimensions with YouTube thumbnail (1280×720), channel banner (2560×1440), Shorts (1080×1920), and avatar presets.',
    keywords:
      'image resizer width height, YouTube thumbnail resizer 1280x720, YouTube banner resizer 2560x1440, resize photo online free',
    priority: '0.9',
    changefreq: 'weekly',
    navLabel: 'Tools → Resize',
  },
  {
    path: '/tools/qr-code',
    page: 'tools',
    toolTab: 'qrcode',
    title: 'Free QR Code Generator for YouTube Channels, Videos & Links – SnapThumb',
    description:
      'Create scannable custom PNG and vector SVG QR codes for YouTube channels (?sub_confirmation=1), videos, websites, and links 100% locally in your browser.',
    keywords:
      'free QR code generator, YouTube subscribe QR code, QR code SVG PNG maker, custom QR generator without watermark',
    priority: '0.9',
    changefreq: 'weekly',
    navLabel: 'Tools → QR Code',
  },
  {
    path: '/tools/safe-zone',
    page: 'tools',
    toolTab: 'safezone',
    title: 'YouTube Safe-Zone & Feed Thumbnail Previewer – SnapThumb',
    description:
      'Preview how your YouTube thumbnail, channel banner, and avatar appear across desktop, mobile, and TV safe zones before you upload.',
    keywords:
      'YouTube safe zone preview, thumbnail feed previewer, YouTube banner safe area checker, test thumbnail before upload',
    priority: '0.8',
    changefreq: 'weekly',
    navLabel: 'Tools → Safe-Zone',
  },
  {
    path: '/tools/video-id',
    page: 'tools',
    toolTab: 'quickid',
    title: 'YouTube Video ID Extractor – Copy 11-Char ID Instantly | SnapThumb',
    description:
      'Extract the 11-character YouTube video ID from any watch URL, youtu.be link, Shorts URL, or embed link in one click.',
    keywords:
      'YouTube video ID extractor, find YouTube video ID from URL, Shorts video ID finder',
    priority: '0.8',
    changefreq: 'weekly',
    navLabel: 'Tools → Video ID',
  },
  {
    path: '/discover',
    page: 'discover',
    title: 'Discover Live Videos & Search YouTube – SnapThumb',
    description:
      'Browse live gaming & creator video feeds, search YouTube streams, and inspect any video thumbnail, tags, and stats.',
    keywords:
      'live YouTube video discovery, YouTube live stream search, YouTube hidden tags inspector, SnapThumb discover',
    priority: '0.9',
    changefreq: 'daily',
    navLabel: 'Discover',
  },
  {
    path: '/saved',
    page: 'saved',
    title: 'Saved Thumbnail Library & Presets – SnapThumb',
    description:
      'Keep your favorite YouTube thumbnails, resolution variants, resize/compress presets, and creator activity synced across devices.',
    keywords:
      'saved YouTube thumbnails library, thumbnail bookmark manager, creator workspace presets',
    priority: '0.6',
    changefreq: 'weekly',
    navLabel: 'Saved',
  },
  {
    path: '/history',
    page: 'history',
    title: 'Recent Thumbnail Lookup History (30 Days) – SnapThumb',
    description:
      'Quickly revisit and re-download YouTube thumbnails you inspected during the last 30 days on SnapThumb.',
    keywords: 'YouTube thumbnail lookup history, recent thumbnail downloads',
    priority: '0.4',
    changefreq: 'weekly',
    navLabel: 'History',
  },
  {
    path: '/profile',
    page: 'profile',
    title: 'Creator Profile & Free Plan Usage – SnapThumb',
    description:
      'View your SnapThumb creator profile, workspace stats, and daily Free Plan usage limits.',
    keywords: 'SnapThumb account, free plan limits, creator profile',
    priority: '0.3',
    changefreq: 'monthly',
    navLabel: 'Profile',
  },
  {
    path: '/settings',
    page: 'settings',
    title: 'Settings, Free Plan & Policies – SnapThumb',
    description:
      'Manage SnapThumb appearance theme, color studio, display name, Free Plan quota overview, privacy info, and creator disclaimer.',
    keywords: 'SnapThumb settings, free plan details, cookies disclaimer',
    priority: '0.4',
    changefreq: 'monthly',
    navLabel: 'Settings',
  },
  {
    path: '/contact',
    page: 'contact',
    title: 'Contact & Support – SnapThumb',
    description:
      'Send feedback, report an issue, or request a new free creator tool from the SnapThumb team.',
    keywords: 'contact SnapThumb, creator tools support, feature request',
    priority: '0.5',
    changefreq: 'monthly',
    navLabel: 'Contact',
  },
  {
    path: '/guide',
    page: 'guide',
    title: 'How SnapThumb Works, Features Guide & FAQ – SnapThumb',
    description:
      'Step-by-step guide, FAQ, and Free Plan limits for every SnapThumb tool: HD thumbnail downloader, SnapThumb Bot, bulk ZIP, PDF maker, compressor, resizer, and safe-zone preview.',
    keywords: 'SnapThumb features guide, how YouTube thumbnail downloader works, SnapThumb FAQ',
    priority: '0.7',
    changefreq: 'monthly',
    navLabel: 'Guide',
  },
  {
    path: '/about',
    page: 'about',
    title: 'About SnapThumb – Independent YouTube Thumbnail & Creator Toolkit',
    description:
      'Learn about SnapThumb, an independent browser-first YouTube thumbnail downloader, video inspector, and creator image toolkit built for fast workflows.',
    keywords: 'about SnapThumb, SnapThumb creator tools, YouTube thumbnail downloader platform',
    priority: '0.5',
    changefreq: 'monthly',
    navLabel: 'About',
  },
  {
    path: '/privacy-policy',
    page: 'privacy',
    title: 'Privacy Policy & Cookies – SnapThumb',
    description:
      'How SnapThumb handles authentication, local browser image processing, optional Cloud Vault storage, cookies, and Google AdSense disclosures.',
    keywords: 'SnapThumb privacy policy, cookies policy, local image processing privacy',
    priority: '0.5',
    changefreq: 'monthly',
    navLabel: 'Privacy Policy',
  },
  {
    path: '/terms',
    page: 'terms',
    title: 'Terms & Conditions – SnapThumb',
    description:
      'Terms of use, Free Plan allowances, acceptable use guidelines, and platform disclosures for SnapThumb creator tools.',
    keywords: 'SnapThumb terms and conditions, acceptable use policy, free plan limits',
    priority: '0.5',
    changefreq: 'monthly',
    navLabel: 'Terms',
  },
  {
    path: '/dmca',
    page: 'dmca',
    title: 'Copyright Disclaimer & DMCA Policy – SnapThumb',
    description:
      'Copyright ownership notice, fair-use guidance, and DMCA contact procedure for thumbnails and metadata previewed on SnapThumb.',
    keywords: 'SnapThumb DMCA policy, YouTube thumbnail copyright disclaimer, content takedown contact',
    priority: '0.5',
    changefreq: 'monthly',
    navLabel: 'Copyright & DMCA',
  },
  {
    path: '/login',
    page: 'login',
    title: 'Sign in to Continue to SnapThumb – Free Creator Account',
    description:
      'Sign in to SnapThumb with Email or Google to unlock SnapThumb Bot AI chat (3 free messages daily), 100 MB cloud vault, and cross-device history.',
    keywords: 'SnapThumb login, SnapThumb sign in, free YouTube creator account',
    priority: '0.3',
    changefreq: 'monthly',
    navLabel: 'Sign in',
  },
];

export const INDEXABLE_SEO_ROUTES = SEO_ROUTES.filter((r) =>
  !['/profile', '/history', '/saved', '/login'].includes(r.path),
);

export function extractInspectVideoIdFromPath(pathname: string): string | null {
  const normalized = pathname.replace(/\/+$/, '');
  const m = normalized.match(/^\/inspect\/([a-zA-Z0-9_-]{11})$/);
  return m ? m[1] : null;
}

export function resolveSeoRouteByPath(pathname: string): SeoRouteEntry {
  const normalized = pathname !== '/' ? pathname.replace(/\/+$/, '') : '/';
  if (normalized === '/ai-analyzer') {
    return SEO_ROUTES.find((r) => r.page === 'bot') ?? SEO_ROUTES[0];
  }
  const inspectId = extractInspectVideoIdFromPath(normalized);
  if (inspectId) {
    return {
      path: `/inspect/${inspectId}`,
      page: 'inspect',
      title: `Inspect Video ${inspectId} – Thumbnails, Tags, Views & Date | SnapThumb`,
      description:
        'Full-page YouTube video inspector: view HD thumbnails, hidden tags, hashtags, views, publish date, duration, channel ID, and download everything free.',
      keywords: 'YouTube video inspector, hidden tags viewer, YouTube publish date checker, video views checker',
      priority: '0.7',
      changefreq: 'weekly',
      navLabel: 'Video Inspector',
    };
  }
  return SEO_ROUTES.find((r) => r.path === normalized) ?? SEO_ROUTES[0];
}

export function getPathForPage(
  page: PageId,
  toolTab?: ToolsSubTab,
  videoId?: string | null,
): string {
  if (page === 'inspect' && videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return `/inspect/${videoId}`;
  }
  if (page === 'tools' && toolTab) {
    const toolMatch = SEO_ROUTES.find((r) => r.page === 'tools' && r.toolTab === toolTab);
    if (toolMatch) return toolMatch.path;
  }
  const pageMatch = SEO_ROUTES.find((r) => r.page === page && !r.toolTab);
  return pageMatch?.path ?? '/';
}

import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  authenticateRequest,
  clearSessionCookie,
  createRawSessionToken,
  extractSessionCookie,
  hashPassword,
  hashSessionToken,
  passesCookieCsrfCheck,
  requireAuth,
  SESSION_TTL_MS,
  setSessionCookie,
  verifyPassword,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { FREE_PLAN_LIMITS, getNextUtcMidnightIso } from './src/config/planLimits.ts';
import { getLanguageOption, isValidSiteLanguage } from './src/config/i18n.ts';
import { INDEXABLE_SEO_ROUTES, resolveSeoRouteByPath } from './src/config/seoRoutes.ts';
import { ALLOWED_YT_HOSTS, extractYouTubeVideoId } from './src/utils/youtube.ts';
import {
  clearLookupHistory,
  createAbTest,
  createActivityLog,
  createChapterTemplate,
  createContactMessage,
  createMediaPreset,
  createPasswordUser,
  createPipelineItem,
  createPublicSiteReview,
  createSavedThumbnail,
  createSharedKit,
  createTrackedChannel,
  createUploadChecklist,
  createUserSession,
  deleteAbTest,
  deleteChapterTemplate,
  deleteLookupHistoryItem,
  deleteMediaPreset,
  deletePipelineItem,
  deleteSavedThumbnail,
  deleteSharedKit,
  deleteTrackedChannel,
  deleteUploadChecklist,
  deleteUserSessionByHash,
  findActiveUserBySessionHash,
  findUserByEmailCaseInsensitive,
  getDailyAiScanCount,
  getDailyArenaStudioCount,
  getDailyToolUsageCount,
  getOrCreateUser,
  getPublicSharedKit,
  getUserLibraryStorageBytes,
  getUserWorkspaceStats,
  listAbTests,
  listActivityLogs,
  listChapterTemplates,
  listLookupHistory,
  listMediaPresets,
  listPipelineItems,
  listPublicSiteReviews,
  listSavedThumbnails,
  listSharedKits,
  listTrackedChannels,
  listUploadChecklists,
  recordLookupHistory,
  sanitizeUser,
  updateAbTestWinner,
  updateChapterTemplate,
  updatePipelineStage,
  updateUploadChecklist,
  updateUserProfile,
} from './src/db/queries.ts';
import type { ChapterItem } from './src/db/schema.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_THUMBNAIL_VARIANTS = [
  { key: 'maxresdefault', label: 'HD 1280×720', width: 1280, height: 720 },
  { key: 'sddefault', label: 'SD 640×480', width: 640, height: 480 },
  { key: 'hqdefault', label: 'HQ 480×360', width: 480, height: 360 },
  { key: 'mqdefault', label: 'MQ 320×180', width: 320, height: 180 },
  { key: 'default', label: 'Default 120×90', width: 120, height: 90 },
] as const;

const ALLOWED_VARIANT_SET = new Set<string>(
  ALLOWED_THUMBNAIL_VARIANTS.map((v) => v.key),
);

function inspectYoutubeHeadResponse(
  headRes: Response,
  variantKey: string,
): { available: boolean; sizeBytes: number } {
  if (!headRes.ok) return { available: false, sizeBytes: 0 };
  const ctype = (headRes.headers.get('content-type') || '').toLowerCase();
  if (ctype && !ctype.startsWith('image/')) {
    return { available: false, sizeBytes: 0 };
  }
  const len = Number(headRes.headers.get('content-length') ?? 0);
  const sizeBytes = Number.isFinite(len) && len > 0 ? len : 0;
  if ((variantKey === 'maxresdefault' || variantKey === 'sddefault') && sizeBytes > 0 && sizeBytes < 1200) {
    return { available: false, sizeBytes: 0 };
  }
  return { available: true, sizeBytes };
}

const YT_FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

interface CachedEntry<T> {
  expiresAt: number;
  data: T;
}

const searchCache = new Map<string, CachedEntry<unknown>>();
const detailsCache = new Map<string, CachedEntry<unknown>>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function parseHumanViewCount(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw.toUpperCase().replace(/VIEWS?|WATCHING|NOW|,/g, '').trim();
  const numMatch = cleaned.match(/^([\d.]+)\s*([KMB])?/);
  if (!numMatch) {
    const digits = raw.replace(/\D/g, '');
    return digits ? Number(digits) || 0 : 0;
  }
  const n = Number(numMatch[1]);
  if (!Number.isFinite(n)) return 0;
  const unit = numMatch[2];
  if (unit === 'B') return Math.round(n * 1_000_000_000);
  if (unit === 'M') return Math.round(n * 1_000_000);
  if (unit === 'K') return Math.round(n * 1_000);
  return Math.round(n);
}

function extractHashtags(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/#[\p{L}\p{N}_]{2,40}/gu) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of matches) {
    const low = tag.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      out.push(tag.slice(1));
      if (out.length >= 25) break;
    }
  }
  return out;
}

function extractMetaFromYtInitialData(node: Record<string, unknown>) {
  let viewCountText = '';
  let viewCountNum = 0;
  let publishedText = '';
  let description = '';
  let channelId = '';
  let channelName = '';
  let title = '';
  const extraHashtags: string[] = [];

  const walk = (curr: unknown) => {
    if (!curr || typeof curr !== 'object') return;
    if (Array.isArray(curr)) {
      for (const item of curr) walk(item);
      return;
    }
    const obj = curr as Record<string, unknown>;

    if (!title && obj.videoPrimaryInfoRenderer && typeof obj.videoPrimaryInfoRenderer === 'object') {
      const p = obj.videoPrimaryInfoRenderer as Record<string, unknown>;
      title = readYtText(p.title);
      if (!publishedText) {
        publishedText = readYtText(p.dateText) || readYtText(p.relativeDateText);
      }
      const vcObj = (p.viewCount as { videoViewCountRenderer?: Record<string, unknown> } | undefined)
        ?.videoViewCountRenderer;
      if (vcObj && !viewCountText) {
        viewCountText =
          readYtText(vcObj.viewCount) || readYtText(vcObj.shortViewCount) || '';
        viewCountNum = parseHumanViewCount(viewCountText);
      }
      const superRuns = (p.superTitleLink as { runs?: Array<{ text?: string }> } | undefined)?.runs;
      if (Array.isArray(superRuns)) {
        for (const r of superRuns) {
          if (typeof r.text === 'string' && r.text.trim().startsWith('#')) {
            extraHashtags.push(r.text.trim().slice(1));
          }
        }
      }
    }

    if (obj.videoSecondaryInfoRenderer && typeof obj.videoSecondaryInfoRenderer === 'object') {
      const s = obj.videoSecondaryInfoRenderer as Record<string, unknown>;
      if (!description) {
        const attrDesc = (s.attributedDescription as { content?: string } | undefined)?.content;
        if (typeof attrDesc === 'string' && attrDesc) {
          description = attrDesc;
        } else {
          description = readYtText(s.description);
        }
      }
      const owner = (s.owner as { videoOwnerRenderer?: Record<string, unknown> } | undefined)
        ?.videoOwnerRenderer;
      if (owner) {
        if (!channelName) channelName = readYtText(owner.title);
        const nav = (owner.navigationEndpoint as { browseEndpoint?: { browseId?: string } } | undefined)
          ?.browseEndpoint;
        if (!channelId && typeof nav?.browseId === 'string') {
          channelId = nav.browseId;
        }
      }
    }

    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') walk(val);
    }
  };

  walk(node);
  return {
    title,
    channelName,
    channelId,
    viewCountText,
    viewCountNum,
    publishedText,
    description,
    extraHashtags,
  };
}

function extractBalancedJson(html: string, marker: string): Record<string, unknown> | null {
  const idx = html.indexOf(marker);
  if (idx === -1) return null;
  const start = html.indexOf('{', idx + marker.length);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1)) as Record<string, unknown>;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function collectVideoRenderers(node: unknown, out: Array<Record<string, unknown>>, limit = 24) {
  if (!node || typeof node !== 'object' || out.length >= limit) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      if (out.length >= limit) break;
      collectVideoRenderers(item, out, limit);
    }
    return;
  }

  const obj = node as Record<string, unknown>;
  if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
    out.push(obj.videoRenderer as Record<string, unknown>);
    if (out.length >= limit) return;
  }

  for (const val of Object.values(obj)) {
    if (out.length >= limit) break;
    if (val && typeof val === 'object') {
      collectVideoRenderers(val, out, limit);
    }
  }
}

function readYtText(field: unknown): string {
  if (!field || typeof field !== 'object') return '';
  const f = field as { simpleText?: string; runs?: Array<{ text?: string }> };
  if (typeof f.simpleText === 'string') return f.simpleText;
  if (Array.isArray(f.runs)) {
    return f.runs.map((r) => r.text ?? '').join('');
  }
  return '';
}

async function searchRealYouTubeVideos(query: string, liveOnly: boolean) {
  const cleanQ = query.trim().slice(0, 120) || 'bgmi gaming live';
  const cacheKey = `${cleanQ.toLowerCase()}::${liveOnly ? 'live' : 'all'}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data as Array<{
      videoId: string;
      title: string;
      channelName: string;
      channelId: string;
      publishedText: string;
      lengthText: string;
      viewCountText: string;
      isLive: boolean;
      thumbnailUrl: string;
    }>;
  }

  const spParam = liveOnly ? '&sp=EgJAAQ%3D%3D' : '';
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}${spParam}`;
  const res = await fetch(searchUrl, {
    headers: YT_FETCH_HEADERS,
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    throw new Error('Unable to reach YouTube search right now.');
  }

  const html = await res.text();
  const initialData =
    extractBalancedJson(html, 'var ytInitialData = ') ??
    extractBalancedJson(html, 'window["ytInitialData"] = ');

  if (!initialData) {
    return [];
  }

  const rawRenderers: Array<Record<string, unknown>> = [];
  collectVideoRenderers(initialData, rawRenderers, 24);

  const seen = new Set<string>();
  const parsed = rawRenderers
    .map((vr) => {
      const videoId = typeof vr.videoId === 'string' ? vr.videoId : '';
      if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || seen.has(videoId)) return null;
      seen.add(videoId);

      const title = readYtText(vr.title) || `YouTube Video (${videoId})`;
      const ownerRuns = (vr.ownerText as { runs?: Array<{ text?: string; navigationEndpoint?: { browseEndpoint?: { browseId?: string } } }> } | undefined)?.runs;
      const channelName = ownerRuns?.[0]?.text ?? readYtText(vr.longBylineText) ?? 'Creator';
      const channelId =
        ownerRuns?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ?? '';

      const publishedText = readYtText(vr.publishedTimeText);
      const lengthText = readYtText(vr.lengthText);
      const viewCountText =
        readYtText(vr.shortViewCountText) || readYtText(vr.viewCountText);

      const badges = Array.isArray(vr.badges) ? vr.badges : [];
      const thumbnailOverlays = Array.isArray(vr.thumbnailOverlays) ? vr.thumbnailOverlays : [];
      const isLive =
        !lengthText ||
        badges.some((b: unknown) => {
          const style = (b as { metadataBadgeRenderer?: { style?: string; label?: string } })?.metadataBadgeRenderer?.style ?? '';
          return style.includes('LIVE');
        }) ||
        thumbnailOverlays.some((o: unknown) => {
          const style = (o as { thumbnailOverlayTimeStatusRenderer?: { style?: string } })?.thumbnailOverlayTimeStatusRenderer?.style ?? '';
          return style === 'LIVE';
        });

      return {
        videoId,
        title,
        channelName,
        channelId,
        publishedText: publishedText || (isLive ? 'Streaming live' : 'Recent'),
        lengthText: lengthText || (isLive ? 'LIVE' : ''),
        viewCountText: viewCountText || '',
        isLive,
        thumbnailUrl: `/api/thumbnail/download?videoId=${encodeURIComponent(videoId)}&variant=hqdefault&inline=1`,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .slice(0, 16);

  searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: parsed });
  return parsed;
}

function decodeXmlEntities(str: string): string {
  return str
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'");
}

function sanitizeChannelInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^UC[a-zA-Z0-9_-]{20,24}$/.test(trimmed)) {
    return `https://www.youtube.com/channel/${trimmed}`;
  }
  if (/^@[a-zA-Z0-9._-]{2,60}$/.test(trimmed)) {
    return `https://www.youtube.com/${trimmed}`;
  }
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withProtocol);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!ALLOWED_YT_HOSTS.has(u.hostname.toLowerCase())) return null;
    return `https://www.youtube.com${u.pathname}`;
  } catch {
    return null;
  }
}

async function resolveAuthenticatedUser(req: AuthRequest) {
  const uid = req.user?.uid;
  if (!uid) {
    throw new Error('Missing authenticated user identifier');
  }
  const email = req.user?.email ?? '';
  const displayName = typeof req.user?.name === 'string' ? req.user.name : '';
  const avatarUrl = typeof req.user?.picture === 'string' ? req.user.picture : '';
  return getOrCreateUser({ uid, email, displayName, avatarUrl });
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function resolveYoutubeThumbnailBase64(videoId: string) {
  const order = ['maxresdefault', 'sddefault', 'hqdefault'];
  for (const variant of order) {
    const url = `https://i.ytimg.com/vi/${videoId}/${variant}.jpg`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 1000) {
          return {
            mimeType: 'image/jpeg',
            base64Data: buf.toString('base64'),
            variant,
          };
        }
      }
    } catch {
      // Try next lower resolution
    }
  }
  return null;
}

function getImageDimensionsFromBuffer(
  buf: Buffer,
  mimeType: string,
): { width: number; height: number } | null {
  try {
    // PNG: 8-byte signature + IHDR length/type + width (u32BE) + height (u32BE)
    if (
      mimeType === 'image/png' &&
      buf.length >= 24 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    ) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    // GIF: GIF87a / GIF89a + width (u16LE) + height (u16LE)
    if (
      mimeType === 'image/gif' &&
      buf.length >= 10 &&
      buf[0] === 0x47 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46
    ) {
      return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
    }
    // WEBP: RIFF....WEBP + VP8X / VP8L / VP8
    if (
      mimeType === 'image/webp' &&
      buf.length >= 30 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    ) {
      const chunk = buf.toString('ascii', 12, 16);
      if (chunk === 'VP8X' && buf.length >= 30) {
        const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
        const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
        return { width: w, height: h };
      }
      if (chunk === 'VP8L' && buf.length >= 25) {
        const b0 = buf[21];
        const b1 = buf[22];
        const b2 = buf[23];
        const b3 = buf[24];
        const w = 1 + (((b1 & 0x3f) << 8) | b0);
        const h = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
        return { width: w, height: h };
      }
      if (chunk === 'VP8 ' && buf.length >= 30) {
        return {
          width: buf.readUInt16LE(26) & 0x3fff,
          height: buf.readUInt16LE(28) & 0x3fff,
        };
      }
    }
    // JPEG: scan SOF markers
    if (mimeType === 'image/jpeg' && buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < buf.length) {
        if (buf[offset] !== 0xff) {
          offset += 1;
          continue;
        }
        const marker = buf[offset + 1];
        if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
          offset += 2;
          continue;
        }
        const segLen = buf.readUInt16BE(offset + 2);
        if (
          marker === 0xc0 ||
          marker === 0xc1 ||
          marker === 0xc2 ||
          marker === 0xc3
        ) {
          return {
            height: buf.readUInt16BE(offset + 5),
            width: buf.readUInt16BE(offset + 7),
          };
        }
        if (segLen < 2) break;
        offset += 2 + segLen;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function validateImageBinaryLimits(
  base64Data: string,
  mimeType: string,
): { ok: true; byteLength: number } | { ok: false; status: number; error: string } {
  const byteLength = Buffer.byteLength(base64Data, 'base64');
  if (byteLength > FREE_PLAN_LIMITS.maxImageUploadBytes) {
    return {
      ok: false,
      status: 413,
      error: `Image exceeds the Free Plan ${FREE_PLAN_LIMITS.maxImageUploadMb} MB upload limit.`,
    };
  }
  const buf = Buffer.from(base64Data, 'base64');
  const dims = getImageDimensionsFromBuffer(buf, mimeType);
  if (
    dims &&
    (dims.width > FREE_PLAN_LIMITS.maxImageDimension ||
      dims.height > FREE_PLAN_LIMITS.maxImageDimension)
  ) {
    return {
      ok: false,
      status: 400,
      error: `Image is ${dims.width}×${dims.height} px. Free Plan supports up to ${FREE_PLAN_LIMITS.maxImageDimension}×${FREE_PLAN_LIMITS.maxImageDimension} px.`,
    };
  }
  return { ok: true, byteLength };
}

function sanitizeStoredImageUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 7_200_000) return null;
  if (
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('/api/thumbnail/download?')
  ) {
    return trimmed;
  }
  const dataMatch = trimmed.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (dataMatch) {
    const mime = dataMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataMatch[1].toLowerCase();
    const cleanedB64 = dataMatch[2].replace(/\s+/g, '');
    const check = validateImageBinaryLimits(cleanedB64, mime);
    if (!check.ok) return null;
    return `data:${mime};base64,${cleanedB64}`;
  }
  try {
    const u = new URL(trimmed);
    if (
      u.protocol === 'https:' &&
      ['i.ytimg.com', 'img.youtube.com'].includes(u.hostname.toLowerCase())
    ) {
      return u.toString();
    }
  } catch {
    return null;
  }
  return null;
}

async function buildUserPlanUsage(userId: number) {
  const [aiScansUsed, arenaToolsUsed, libraryBytesUsed] = await Promise.all([
    getDailyAiScanCount(userId),
    getDailyArenaStudioCount(userId),
    getUserLibraryStorageBytes(userId),
  ]);
  const aiScansLimit = FREE_PLAN_LIMITS.aiScansPerDay;
  const arenaToolsLimit = FREE_PLAN_LIMITS.arenaToolsPerDay;
  return {
    plan: 'free' as const,
    aiScansUsed,
    aiScansLimit,
    aiScansRemaining: Math.max(0, aiScansLimit - aiScansUsed),
    arenaToolsUsed,
    arenaToolsLimit,
    arenaToolsRemaining: Math.max(0, arenaToolsLimit - arenaToolsUsed),
    aiResetAt: getNextUtcMidnightIso(),
    libraryBytesUsed,
    libraryBytesLimit: FREE_PLAN_LIMITS.savedLibraryMaxBytes,
    maxImageBytes: FREE_PLAN_LIMITS.maxImageUploadBytes,
    maxImageDimension: FREE_PLAN_LIMITS.maxImageDimension,
    bulkMaxBatch: FREE_PLAN_LIMITS.bulkMaxBatch,
    historyRetentionDays: FREE_PLAN_LIMITS.historyRetentionDays,
  };
}

const inFlightAiUsers = new Set<number>();

function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    existing.count += 1;
    next();
  };
}

const aiRateLimiter = createRateLimiter(20, 60_000);
const authRateLimiter = createRateLimiter(15, 10 * 60_000);
const contactRateLimiter = createRateLimiter(10, 10 * 60_000);
const reviewRateLimiter = createRateLimiter(6, 10 * 60_000);
const translateRateLimiter = createRateLimiter(80, 60_000);

const serverTranslationCache = new Map<string, string>();
const BRAND_PLACEHOLDER = 'STBRAND99';

function normalizeBrandText(raw: string): string {
  return raw.replace(new RegExp(BRAND_PLACEHOLDER, 'gi'), 'SnapThumb');
}

async function translateSingleViaMyMemory(text: string, targetCode: string): Promise<string | null> {
  const mmCode = targetCode === 'iw' ? 'he' : targetCode;
  const masked = text.replace(/SnapThumb/gi, BRAND_PLACEHOLDER);
  try {
    const endpoint = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(masked)}&langpair=${encodeURIComponent(`en|${mmCode}`)}`;
    const resp = await fetch(endpoint, {
      headers: { 'User-Agent': YT_FETCH_HEADERS['User-Agent'] },
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      quotaFinished?: boolean;
      responseStatus?: number;
      responseData?: { translatedText?: string };
    };
    const rawOut = data?.responseData?.translatedText?.trim() || '';
    if (!rawOut || data?.quotaFinished || /MYMEMORY WARNING/i.test(rawOut)) {
      return null;
    }
    return normalizeBrandText(rawOut);
  } catch {
    return null;
  }
}

async function translateBatchViaGemini(
  phrases: string[],
  langName: string,
  langNativeName: string,
): Promise<string[] | null> {
  const ai = getGeminiClient();
  if (!ai || phrases.length === 0) return null;

  const maskedList = phrases.map((p) => p.replace(/SnapThumb/gi, BRAND_PLACEHOLDER));
  const prompt = [
    `Translate each English UI string in the JSON array below into natural, concise ${langName} (${langNativeName}).`,
    `Rules:`,
    `1. Return ONLY a valid JSON array of strings with exact length ${maskedList.length}, in the exact same order.`,
    `2. Keep tokens like ${BRAND_PLACEHOLDER}, URLs, Ctrl+V, HD, ZIP, PDF, JPG, PNG, SVG, KB, MB, px, W×H intact.`,
    `3. Do not include markdown fences or extra commentary.`,
    ``,
    JSON.stringify(maskedList),
  ].join('\n');

  const candidateModels: Array<'gemini-3.5-flash-lite' | 'gemini-helium'> = [
    'gemini-3.5-flash-lite',
    'gemini-helium',
  ];

  for (const model of candidateModels) {
    try {
      const stream = await ai.interactions.create({
        model,
        input: prompt,
        generation_config: { thinking_level: 'minimal' },
        stream: true,
        store: false,
      });
      let rawText = '';
      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
          rawText += event.delta.text;
        } else if (event.event_type === 'error') {
          throw new Error(event.error?.message || 'Gemini translation stream error.');
        }
      }
      rawText = rawText.trim();

      if (!rawText) continue;
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned) as unknown;
      if (Array.isArray(parsed) && parsed.length === phrases.length) {
        return parsed.map((item, idx) => {
          const val = typeof item === 'string' && item.trim() ? item.trim() : maskedList[idx];
          return normalizeBrandText(val);
        });
      }
    } catch {
      // Try next model or fallback provider
    }
  }
  return null;
}

async function translateBatchPhrases(
  phrases: string[],
  langId: string,
  langName: string,
  langNativeName: string,
  targetCode: string,
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const missing: string[] = [];

  for (const p of phrases) {
    const cached = serverTranslationCache.get(`${langId}::${p}`);
    if (cached !== undefined) {
      result[p] = cached;
    } else {
      missing.push(p);
    }
  }

  if (missing.length === 0) return result;

  // Primary: fast batch JSON translation with Gemini
  const geminiTranslated = await translateBatchViaGemini(missing, langName, langNativeName);
  const stillMissing: string[] = [];

  if (geminiTranslated) {
    missing.forEach((phrase, idx) => {
      const out = geminiTranslated[idx];
      if (out && out.trim()) {
        result[phrase] = out;
        if (serverTranslationCache.size > 15_000) serverTranslationCache.clear();
        serverTranslationCache.set(`${langId}::${phrase}`, out);
      } else {
        stillMissing.push(phrase);
      }
    });
  } else {
    stillMissing.push(...missing);
  }

  // Fallback: free MyMemory API for any remaining phrases
  if (stillMissing.length > 0) {
    const concurrency = 6;
    for (let i = 0; i < stillMissing.length; i += concurrency) {
      const slice = stillMissing.slice(i, i + concurrency);
      const mmResults = await Promise.all(
        slice.map((phrase) => translateSingleViaMyMemory(phrase, targetCode)),
      );
      slice.forEach((phrase, idx) => {
        const out = mmResults[idx];
        if (out && out.trim()) {
          result[phrase] = out;
          if (serverTranslationCache.size > 15_000) serverTranslationCache.clear();
          serverTranslationCache.set(`${langId}::${phrase}`, out);
        } else {
          result[phrase] = phrase;
        }
      });
    }
  }

  return result;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Enforce HTTPS behind reverse proxies and set strict browser security headers
  app.use((req, res, next) => {
    const protoHeader = req.headers['x-forwarded-proto'];
    const rawProto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;
    const forwardedProto = rawProto?.split(',')[0]?.trim().toLowerCase();
    const host = req.headers.host || '';
    const isLocalHost =
      host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('0.0.0.0');

    if (forwardedProto === 'http' && host && !isLocalHost && (req.method === 'GET' || req.method === 'HEAD')) {
      res.redirect(301, `https://${host}${req.originalUrl}`);
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

    if (req.secure || forwardedProto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
      res.setHeader('Content-Security-Policy', 'upgrade-insecure-requests');
    }

    next();
  });

  // Lightweight built-in gzip compression for text/JSON/JS/CSS responses
  app.use((req, res, next) => {
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    if (!acceptEnc.includes('gzip') || req.method === 'HEAD') {
      next();
      return;
    }
    const origSend = res.send.bind(res);
    res.send = ((body?: unknown) => {
      try {
        if (res.headersSent || res.getHeader('Content-Encoding')) {
          return origSend(body);
        }
        const ct = String(res.getHeader('Content-Type') || '');
        const compressible =
          /^(text\/|application\/(?:json|javascript|xml|x-javascript)|image\/svg\+xml)/i.test(ct) ||
          (typeof body === 'string' && !ct);
        if (!compressible) {
          return origSend(body);
        }
        const buf = Buffer.isBuffer(body)
          ? body
          : typeof body === 'string'
            ? Buffer.from(body, 'utf8')
            : null;
        if (!buf || buf.length < 1024) {
          return origSend(body);
        }
        const compressed = zlib.gzipSync(buf, { level: 6 });
        if (compressed.length < buf.length) {
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Length', String(compressed.length));
          return origSend(compressed);
        }
      } catch {
        // Fallback uncompressed
      }
      return origSend(body);
    }) as typeof res.send;
    next();
  });

  app.use(express.json({ limit: '8mb' }));

  const resolveSiteOrigin = (req: express.Request): string => {
    const fwdHostHeader = req.headers['x-forwarded-host'];
    const rawFwdHost = Array.isArray(fwdHostHeader) ? fwdHostHeader[0] : fwdHostHeader;
    const fwdHost = rawFwdHost?.split(',')[0]?.trim() || '';
    const host = (fwdHost || req.headers.host || '').trim();
    const isLocalHost =
      !host ||
      host.startsWith('localhost') ||
      host.startsWith('127.0.0.1') ||
      host.startsWith('0.0.0.0');
    if (isLocalHost) {
      const envUrl = process.env.APP_URL?.trim();
      if (envUrl && /^https?:\/\//i.test(envUrl)) {
        try {
          return new URL(envUrl).origin;
        } catch {
          // Fallback to request headers
        }
      }
    }
    const protoHeader = req.headers['x-forwarded-proto'];
    const rawProto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;
    const firstProto = rawProto?.split(',')[0]?.trim().toLowerCase();
    const proto = firstProto === 'http' || firstProto === 'https'
      ? firstProto
      : req.protocol === 'http' || req.protocol === 'https'
        ? req.protocol
        : 'https';
    return `${proto}://${host || 'localhost:3000'}`;
  };

  app.get('/robots.txt', (req, res) => {
    const origin = resolveSiteOrigin(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolveSiteOrigin(req);
    const today = new Date().toISOString().slice(0, 10);
    const escXml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const urlsXml = INDEXABLE_SEO_ROUTES.map((route) => {
      const imageBlock =
        route.path === '/'
          ? `\n    <image:image>\n      <image:loc>${escXml(`${origin}/og-image.jpg`)}</image:loc>\n      <image:title>${escXml(route.title)}</image:title>\n    </image:image>`
          : '';
      return `  <url>
    <loc>${escXml(`${origin}${route.path}`)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${route.changefreq}</changefreq>
    <priority>${route.priority}</priority>${imageBlock}
  </url>`;
    }).join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urlsXml}
</urlset>`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/i18n/translate', translateRateLimiter, async (req, res) => {
    try {
      const targetLang = typeof req.body?.targetLang === 'string' ? req.body.targetLang.trim() : '';
      if (!isValidSiteLanguage(targetLang)) {
        res.status(400).json({ error: 'Unsupported target language.' });
        return;
      }
      const langMeta = getLanguageOption(targetLang);
      const rawTexts: unknown[] = Array.isArray(req.body?.texts) ? req.body.texts : [];
      const texts: string[] = Array.from(
        new Set(
          rawTexts
            .filter((t): t is string => typeof t === 'string')
            .map((t: string) => t.trim())
            .filter((t: string) => t.length > 0 && t.length <= 450),
        ),
      ).slice(0, 80);

      if (texts.length === 0 || langMeta.translateCode === 'en') {
        const identity: Record<string, string> = {};
        for (const t of texts) identity[t] = t;
        res.json({ targetLang, translations: identity });
        return;
      }

      const translations = await translateBatchPhrases(
        texts,
        langMeta.id,
        langMeta.name,
        langMeta.nativeName,
        langMeta.translateCode,
      );

      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json({ targetLang, translations });
    } catch (error) {
      console.error('POST /api/i18n/translate failed:', error);
      res.status(500).json({ error: 'Translation service temporarily unavailable.' });
    }
  });

  // SnapThumb Email + Password Accounts (Cloud SQL PostgreSQL + scrypt + HttpOnly/Bearer session)
  app.post('/api/auth/register', authRateLimiter, async (req, res) => {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const rawName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 60) : '';

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) || rawEmail.length > 120) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
        return;
      }

      const existing = await findUserByEmailCaseInsensitive(rawEmail);
      if (existing) {
        if (!existing.passwordHash) {
          res.status(409).json({
            error: 'This email is already registered via Google Sign-In. Please click Continue with Google below.',
          });
          return;
        }
        res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
        return;
      }

      const displayName = rawName || rawEmail.split('@')[0].slice(0, 40) || 'Creator';
      const passwordHash = await hashPassword(password);
      const user = await createPasswordUser({
        uid: `local:${crypto.randomUUID()}`,
        email: rawEmail,
        displayName,
        passwordHash,
      });

      const sessionToken = createRawSessionToken();
      await createUserSession({
        userId: user.id,
        tokenHash: hashSessionToken(sessionToken),
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      });

      res.setHeader('Cache-Control', 'no-store');
      setSessionCookie(req, res, sessionToken);
      res.status(201).json({ user, sessionToken });
    } catch (error) {
      console.error('POST /api/auth/register failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unable to create account.' });
    }
  });

  app.post('/api/auth/login', authRateLimiter, async (req, res) => {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) || !password) {
        res.status(400).json({ error: 'Enter your email address and password.' });
        return;
      }

      const existing = await findUserByEmailCaseInsensitive(rawEmail);
      if (!existing) {
        res.status(401).json({ error: 'Incorrect email or password.' });
        return;
      }
      if (!existing.passwordHash) {
        res.status(409).json({
          error: 'This account uses Google Sign-In. Please click Continue with Google below.',
        });
        return;
      }

      const valid = await verifyPassword(password, existing.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Incorrect email or password.' });
        return;
      }

      const sessionToken = createRawSessionToken();
      await createUserSession({
        userId: existing.id,
        tokenHash: hashSessionToken(sessionToken),
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      });

      res.setHeader('Cache-Control', 'no-store');
      setSessionCookie(req, res, sessionToken);
      res.json({ user: sanitizeUser(existing), sessionToken });
    } catch (error) {
      console.error('POST /api/auth/login failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Sign-in failed.' });
    }
  });

  app.get('/api/auth/session', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const authHeader = req.headers.authorization;
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ')
          ? authHeader.slice('Bearer '.length).trim()
          : '';
      const cookieToken = extractSessionCookie(req);
      const token = bearerToken.startsWith('st_') ? bearerToken : cookieToken;
      if (!token || !token.startsWith('st_')) {
        res.json({ authenticated: false, user: null, sessionToken: null });
        return;
      }
      const user = await findActiveUserBySessionHash(hashSessionToken(token));
      if (!user) {
        clearSessionCookie(req, res);
        res.json({ authenticated: false, user: null, sessionToken: null });
        return;
      }
      res.json({ authenticated: true, user, sessionToken: token });
    } catch (error) {
      console.error('GET /api/auth/session failed:', error);
      res.json({ authenticated: false, user: null, sessionToken: null });
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ')
          ? authHeader.slice('Bearer '.length).trim()
          : '';
      const cookieToken = extractSessionCookie(req);
      if (!bearerToken && cookieToken && !passesCookieCsrfCheck(req)) {
        res.status(403).json({ error: 'Cross-site logout rejected.' });
        return;
      }
      const token = bearerToken.startsWith('st_') ? bearerToken : cookieToken;
      if (token && token.startsWith('st_')) {
        await deleteUserSessionByHash(hashSessionToken(token));
      }
      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/auth/logout failed:', error);
      clearSessionCookie(req, res);
      res.json({ ok: true });
    }
  });

  app.get('/api/plan/usage', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const usage = await buildUserPlanUsage(user.id);
      res.json({ usage });
    } catch (error) {
      console.error('GET /api/plan/usage failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load plan usage.' });
    }
  });

  // SnapThumb Bot — Fast Streaming Multimodal Chat Assistant (Free Plan: 3 messages/user/day UTC)
  app.post('/api/bot/chat', aiRateLimiter, async (req: AuthRequest, res) => {
    let authedUserId: number | null = null;
    try {
      const principal = await authenticateRequest(req);
      if (!principal) {
        res.status(401).json({
          error: `Sign in free to chat with SnapThumb Bot (${FREE_PLAN_LIMITS.aiScansPerDay} free messages per day).`,
        });
        return;
      }
      req.user = principal;
      const dbUser = await resolveAuthenticatedUser(req);
      authedUserId = dbUser.id;
    } catch {
      res.status(401).json({
        error: 'Your sign-in session expired. Please sign in again to continue.',
      });
      return;
    }

    if (inFlightAiUsers.has(authedUserId)) {
      res.status(429).json({
        error: 'SnapThumb Bot is still replying to your previous message. Wait a moment.',
      });
      return;
    }

    inFlightAiUsers.add(authedUserId);
    let sseStarted = false;
    let clientAborted = false;
    req.on('close', () => {
      clientAborted = true;
    });

    try {
      const usageBefore = await buildUserPlanUsage(authedUserId);
      if (usageBefore.aiScansRemaining <= 0) {
        res.status(429).json({
          error: `Daily Free Plan limit reached (${FREE_PLAN_LIMITS.aiScansPerDay}/${FREE_PLAN_LIMITS.aiScansPerDay} messages used). Resets daily at 00:00 UTC.`,
          resetAt: usageBefore.aiResetAt,
          usage: usageBefore,
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini API key is not configured on the server.',
        });
        return;
      }

      const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
      if (rawMessages.length === 0) {
        res.status(400).json({ error: 'Send a message or upload an image to start chatting.' });
        return;
      }

      const trimmedHistory = rawMessages.slice(-12);
      const lastRaw = trimmedHistory[trimmedHistory.length - 1] as Record<string, unknown>;
      if (!lastRaw || lastRaw.role !== 'user') {
        res.status(400).json({ error: 'Latest turn must be a user message.' });
        return;
      }

      type BotStepContent =
        | { type: 'text'; text: string }
        | {
            type: 'image';
            mime_type: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
            data: string;
          };
      type BotStep =
        | { type: 'user_input'; content: BotStepContent[] }
        | { type: 'model_output'; content: [{ type: 'text'; text: string }] };

      // Keep full binary image payloads only on the most recent 2 user messages that have images
      const userImageIndices: number[] = [];
      for (let i = 0; i < trimmedHistory.length; i++) {
        const m = trimmedHistory[i] as Record<string, unknown>;
        if (
          m?.role === 'user' &&
          ((typeof m.imageDataUrl === 'string' && m.imageDataUrl.trim()) ||
            (typeof m.videoIdOrUrl === 'string' && m.videoIdOrUrl.trim()))
        ) {
          userImageIndices.push(i);
        }
      }
      const keepImageSet = new Set(userImageIndices.slice(-2));

      const steps: BotStep[] = [];
      let totalInputBytes = 0;
      let latestPromptPreview = '';

      for (let i = 0; i < trimmedHistory.length; i++) {
        const item = trimmedHistory[i] as Record<string, unknown>;
        const role = item?.role === 'assistant' ? 'assistant' : 'user';
        const text = typeof item?.text === 'string' ? item.text.trim().slice(0, 2500) : '';

        if (role === 'assistant') {
          if (text) {
            steps.push({ type: 'model_output', content: [{ type: 'text', text }] });
          }
          continue;
        }

        const content: BotStepContent[] = [];
        const imageDataUrl = typeof item?.imageDataUrl === 'string' ? item.imageDataUrl.trim() : '';
        const videoIdOrUrl = typeof item?.videoIdOrUrl === 'string' ? item.videoIdOrUrl.trim() : '';
        let ytContextNote = '';

        if (keepImageSet.has(i)) {
          if (imageDataUrl) {
            const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
            if (!match) {
              res.status(400).json({ error: 'Upload a valid PNG, JPG, WEBP, or GIF image.' });
              return;
            }
            let mimeType = match[1].toLowerCase();
            if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
            if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
              res.status(400).json({ error: 'Unsupported image format. Use PNG, JPG, WEBP, or GIF.' });
              return;
            }
            const base64Data = match[2].replace(/\s+/g, '');
            const check = validateImageBinaryLimits(base64Data, mimeType);
            if (!check.ok) {
              res.status(check.status).json({ error: check.error });
              return;
            }
            totalInputBytes += check.byteLength;
            content.push({
              type: 'image',
              mime_type: mimeType as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif',
              data: base64Data,
            });
          } else if (videoIdOrUrl) {
            const vid = extractYouTubeVideoId(videoIdOrUrl);
            if (!vid) {
              res.status(400).json({
                error: 'Enter a valid YouTube URL, Shorts link, or 11-character video ID.',
              });
              return;
            }
            const [resolvedThumb, oembedTitle] = await Promise.all([
              resolveYoutubeThumbnailBase64(vid),
              fetch(
                `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}&format=json`,
                { signal: AbortSignal.timeout(3500) },
              )
                .then(async (r) => (r.ok ? ((await r.json()) as { title?: string; author_name?: string }) : null))
                .catch(() => null),
            ]);
            if (!resolvedThumb) {
              res.status(404).json({ error: 'Could not fetch a YouTube thumbnail for this link.' });
              return;
            }
            const check = validateImageBinaryLimits(resolvedThumb.base64Data, resolvedThumb.mimeType);
            if (!check.ok) {
              res.status(check.status).json({ error: check.error });
              return;
            }
            totalInputBytes += check.byteLength;
            content.push({
              type: 'image',
              mime_type: resolvedThumb.mimeType as 'image/jpeg',
              data: resolvedThumb.base64Data,
            });
            ytContextNote = oembedTitle?.title
              ? `[Attached YouTube Video ${vid}: "${oembedTitle.title}" by ${oembedTitle.author_name || 'Creator'}]`
              : `[Attached YouTube Video Thumbnail: ${vid}]`;
          }
        }

        const combinedText = [
          ytContextNote,
          text || (content.length > 0 ? 'Analyze this image/thumbnail and give detailed, actionable feedback.' : ''),
        ]
          .filter(Boolean)
          .join('\n');

        if (!combinedText && content.length === 0) {
          continue;
        }
        if (combinedText) {
          content.push({ type: 'text', text: combinedText });
        }
        if (i === trimmedHistory.length - 1) {
          latestPromptPreview = (text || ytContextNote || 'Image review').slice(0, 140);
        }
        steps.push({ type: 'user_input', content });
      }

      if (steps.length === 0 || steps[steps.length - 1].type !== 'user_input') {
        res.status(400).json({ error: 'Write a message or attach an image to continue.' });
        return;
      }

      const rawLang = typeof req.body?.preferredLanguage === 'string' ? req.body.preferredLanguage : 'en';
      const langMeta = getLanguageOption(rawLang);
      const rawFocus = typeof req.body?.focusMode === 'string' ? req.body.focusMode : 'general';
      const focusInstruction =
        rawFocus === 'ctr'
          ? 'Focus strictly on Click-Through Rate (CTR) psychology, curiosity gap, emotional readability, and A/B upgrade suggestions.'
          : rawFocus === 'titles'
            ? 'Focus heavily on high-CTR YouTube title hooks, searchable keywords, hashtags, and 20-second opening video script hooks.'
            : rawFocus === 'design'
              ? 'Focus specifically on graphic composition: focal hierarchy, contrast ratio, mobile 160px legibility, typography (2–4 words max), and timestamp safe-zone placement.'
              : '';

      const preferredLanguageNote =
        langMeta.id === 'hinglish'
          ? 'If the user does not specify a language, respond in friendly, natural Hinglish.'
          : langMeta.id === 'en'
            ? 'If the user does not specify a language, respond in clear, crisp English (or match the exact language of the user message).'
            : `If the user does not specify a language, respond naturally and fluently in ${langMeta.name} (${langMeta.nativeName}), or match the exact language the user writes in.`;

      const systemInstruction = [
        'You are SnapThumb Bot — a fast, accurate, ChatGPT-style AI assistant built inside SnapThumb for YouTube creators, thumbnail designers, and video editors.',
        'Format replies cleanly using concise headings, scannable bullet points, markdown tables when comparing options, and **bold** callouts without unnecessary fluff.',
        'When an image or YouTube thumbnail is attached, evaluate visual clarity at mobile feed size, focal subject & emotion, typography readability (2–4 punchy words max), color contrast, and timestamp safe-zone overlap — then provide concrete layout fixes, 5 viral title options, an opening hook, and relevant SEO keywords.',
        focusInstruction,
        `If asked about SnapThumb features or limits, state exact verified facts: Free Plan includes unrestricted thumbnail downloads, ${FREE_PLAN_LIMITS.aiScansPerDay} SnapThumb Bot messages/day (UTC reset), ${FREE_PLAN_LIMITS.bulkMaxBatch} URLs/batch in Bulk ZIP (/bulk-downloader), ${FREE_PLAN_LIMITS.maxImageUploadMb} MB / ${FREE_PLAN_LIMITS.maxImageDimension}px upload limit, ${FREE_PLAN_LIMITS.savedLibraryMaxMb} MB Cloud Vault (/saved), and ${FREE_PLAN_LIMITS.historyRetentionDays}-day history (/history). Browser tools cover PDF (/tools/pdf), ZIP (/tools/zip), Compressor (/tools/compress), Under 2 MB Optimizer (/tools/size-target), Width×Height Resizer (/tools/resize), QR Code Generator (/tools/qr-code), Feed Safe-Zone (/tools/safe-zone), Video ID Extractor (/tools/video-id), and Discover Live Videos (/discover). SnapThumb Pro is Coming Soon.`,
        'Troubleshooting help: explain that 1280×720 HD (maxresdefault) only exists if the uploader supplied a custom HD cover (otherwise use SD 640×480 or HQ 480×360), recommend Target KB/MB for files over YouTube’s 2 MB cap, and suggest Safe-Zone before publishing.',
        preferredLanguageNote,
        'Never invent real-time YouTube view metrics, click-through percentages, or features SnapThumb does not have.',
      ]
        .filter(Boolean)
        .join(' ');

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      sseStarted = true;

      const modelCandidates: Array<{
        model: 'gemini-helium' | 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen';
        thinkingLevel: 'minimal' | 'low';
      }> = [
        { model: 'gemini-helium', thinkingLevel: 'low' },
        { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
        { model: 'gemini-4-hydrogen', thinkingLevel: 'low' },
      ];

      let fullReply = '';
      let lastErr: unknown = null;

      for (const candidate of modelCandidates) {
        if (clientAborted) break;
        try {
          const stream = await ai.interactions.create({
            model: candidate.model,
            input: steps,
            system_instruction: systemInstruction,
            generation_config: { thinking_level: candidate.thinkingLevel },
            stream: true,
            store: false,
          });

          for await (const event of stream) {
            if (clientAborted) break;
            if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
              fullReply += event.delta.text;
              res.write(`data: ${JSON.stringify({ type: 'delta', text: event.delta.text })}\n\n`);
            } else if (event.event_type === 'error') {
              throw new Error(event.error?.message || 'Gemini stream returned an error.');
            }
          }

          if (fullReply.trim()) break;
        } catch (err) {
          lastErr = err;
          if (fullReply.trim() || clientAborted) {
            break;
          }
          const msg = err instanceof Error ? err.message : String(err);
          const recoverable =
            msg.includes('429') ||
            msg.includes('503') ||
            msg.includes('500') ||
            msg.includes('404') ||
            msg.includes('high demand') ||
            msg.includes('Rate limit') ||
            msg.includes('not found');
          if (!recoverable) {
            throw err;
          }
        }
      }

      if (clientAborted) {
        res.end();
        return;
      }

      if (!fullReply.trim()) {
        throw lastErr instanceof Error
          ? lastErr
          : new Error('SnapThumb Bot returned an empty response. Please try again.');
      }

      await createActivityLog(authedUserId, {
        toolName: 'gemini_bot_chat',
        summary: `SnapThumb Bot: ${latestPromptPreview}`.slice(0, 240),
        inputBytes: totalInputBytes,
        outputBytes: Buffer.byteLength(fullReply, 'utf8'),
        itemCount: 1,
      });

      const usageAfter = await buildUserPlanUsage(authedUserId);
      res.write(`data: ${JSON.stringify({ type: 'done', usage: usageAfter })}\n\n`);
      res.end();
    } catch (error) {
      console.error('POST /api/bot/chat failed:', error);
      const rawMsg = error instanceof Error ? error.message : 'SnapThumb Bot could not respond right now.';
      let friendlyMsg = rawMsg;
      let statusCode = 502;
      if (rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('403')) {
        statusCode = 403;
        friendlyMsg = 'Gemini API key was rejected. Check GEMINI_API_KEY in Settings > Secrets.';
      } else if (rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')) {
        statusCode = 429;
        friendlyMsg = 'Rate limit reached. Wait a few seconds and try again.';
      }

      if (!sseStarted) {
        res.status(statusCode).json({ error: friendlyMsg });
      } else if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: 'error', error: friendlyMsg })}\n\n`);
        res.end();
      }
    } finally {
      inFlightAiUsers.delete(authedUserId);
    }
  });

  // ---------------------------------------------------------------------------
  // Arena AI + Free Gemini Creator Studio Endpoints (Daily Quota & Cache Guard)
  // ---------------------------------------------------------------------------
  const ARENA_STUDIO_CACHE_TTL_MS = 30 * 60 * 1000;
  const arenaStudioCache = new Map<string, { expiresAt: number; data: unknown }>();
  let arenaModelsCache: { expiresAt: number; models: Array<{ id: string; label: string }> } | null = null;

  const DEFAULT_ARENA_MODELS = [
    { id: 'arena-auto', label: 'Arena Auto (Best Top Router)' },
  ];

  function cleanJsonText(raw: string): string {
    const trimmed = raw.trim();
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) return fenced[1].trim();
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return trimmed.slice(firstBrace, lastBrace + 1);
    }
    return trimmed;
  }

  async function getSafeArenaModels(): Promise<{
    hasArenaKey: boolean;
    models: Array<{ id: string; label: string }>;
  }> {
    const arenaKey = process.env.ARENA_API_KEY?.trim();
    if (!arenaKey) {
      return { hasArenaKey: false, models: DEFAULT_ARENA_MODELS };
    }
    if (arenaModelsCache && arenaModelsCache.expiresAt > Date.now()) {
      return { hasArenaKey: true, models: arenaModelsCache.models };
    }
    try {
      const resp = await fetch('https://api.arena.ai/v1/models', {
        headers: { Authorization: `Bearer ${arenaKey}` },
        signal: AbortSignal.timeout(6000),
      });
      if (resp.ok) {
        const body = (await resp.json()) as { data?: Array<{ id?: string; name?: string }> };
        const discovered = (body.data ?? [])
          .filter((m): m is { id: string; name?: string } => typeof m.id === 'string' && m.id.trim().length > 0)
          .slice(0, 12)
          .map((m) => ({
            id: m.id.trim(),
            label: m.name?.trim() || m.id.trim(),
          }));
        const hasAuto = discovered.some((m) => m.id === 'arena-auto');
        const models = hasAuto ? discovered : [...DEFAULT_ARENA_MODELS, ...discovered].slice(0, 12);
        arenaModelsCache = { expiresAt: Date.now() + 15 * 60 * 1000, models };
        return { hasArenaKey: true, models };
      }
    } catch {
      // Fallback to default router
    }
    return { hasArenaKey: true, models: DEFAULT_ARENA_MODELS };
  }

  async function parseUploadedOrYoutubeImage(params: {
    imageDataUrl?: string;
    videoIdOrUrl?: string;
  }): Promise<
    | { ok: true; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; base64Data: string; byteLength: number; metaNote: string }
    | { ok: false; status: number; error: string }
  > {
    const rawData = typeof params.imageDataUrl === 'string' ? params.imageDataUrl.trim() : '';
    const rawYt = typeof params.videoIdOrUrl === 'string' ? params.videoIdOrUrl.trim() : '';
    if (rawData) {
      const match = rawData.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
      if (!match) {
        return { ok: false, status: 400, error: 'Upload a valid PNG, JPG, WEBP, or GIF image.' };
      }
      let mimeType = match[1].toLowerCase();
      if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
      if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
        return { ok: false, status: 400, error: 'Unsupported image format. Use PNG, JPG, WEBP, or GIF.' };
      }
      const base64Data = match[2].replace(/\s+/g, '');
      const check = validateImageBinaryLimits(base64Data, mimeType);
      if (!check.ok) return check;
      return {
        ok: true,
        mimeType: mimeType as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif',
        base64Data,
        byteLength: check.byteLength,
        metaNote: 'Uploaded thumbnail artwork',
      };
    }
    if (rawYt) {
      const vid = extractYouTubeVideoId(rawYt);
      if (!vid) {
        return { ok: false, status: 400, error: 'Enter a valid YouTube link or 11-char video ID.' };
      }
      const [thumb, oembed] = await Promise.all([
        resolveYoutubeThumbnailBase64(vid),
        fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}&format=json`,
          { signal: AbortSignal.timeout(3500) },
        )
          .then(async (r) => (r.ok ? ((await r.json()) as { title?: string; author_name?: string }) : null))
          .catch(() => null),
      ]);
      if (!thumb) {
        return { ok: false, status: 404, error: 'Could not load thumbnail for that YouTube link.' };
      }
      const check = validateImageBinaryLimits(thumb.base64Data, thumb.mimeType);
      if (!check.ok) return check;
      return {
        ok: true,
        mimeType: 'image/jpeg',
        base64Data: thumb.base64Data,
        byteLength: check.byteLength,
        metaNote: oembed?.title
          ? `YouTube Video ${vid}: "${oembed.title}" by ${oembed.author_name || 'Creator'}`
          : `YouTube Video ${vid}`,
      };
    }
    return { ok: false, status: 400, error: 'Upload an image or paste a YouTube link.' };
  }

  async function extractImageVisionSummary(img: {
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
    base64Data: string;
  }): Promise<string> {
    const ai = getGeminiClient();
    if (!ai) return '';
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          { type: 'image', mime_type: img.mimeType, data: img.base64Data },
          {
            type: 'text',
            text: 'In 2 concise sentences: (1) transcribe EVERY visible word/number shown on this thumbnail verbatim, (2) describe main subject, facial expression/object, dominant colors, and clutter/contrast.',
          },
        ],
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      const textParts: string[] = [];
      const outputs = Array.isArray((interaction as { outputs?: unknown[] }).outputs)
        ? ((interaction as { outputs?: unknown[] }).outputs as Array<{ type?: string; text?: string }>)
        : [];
      for (const out of outputs) {
        if (out?.type === 'text' && typeof out.text === 'string') textParts.push(out.text);
      }
      return textParts.join(' ').trim().slice(0, 600);
    } catch {
      return '';
    }
  }

  async function callArenaOrGeminiJson<T>(params: {
    preferredModel?: string;
    systemPrompt: string;
    userPrompt: string;
    image?: { mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; base64Data: string };
  }): Promise<{ data: T; provider: string }> {
    const arenaKey = process.env.ARENA_API_KEY?.trim();
    const chosenModel =
      typeof params.preferredModel === 'string' &&
      /^[a-zA-Z0-9._:/-]{2,64}$/.test(params.preferredModel.trim())
        ? params.preferredModel.trim()
        : 'arena-auto';

    if (arenaKey) {
      const tryModels = chosenModel === 'arena-auto' ? ['arena-auto'] : [chosenModel, 'arena-auto'];
      for (const m of tryModels) {
        try {
          const userContent: unknown = params.image
            ? [
                { type: 'text', text: params.userPrompt },
                {
                  type: 'image_url',
                  image_url: { url: `data:${params.image.mimeType};base64,${params.image.base64Data}` },
                },
              ]
            : params.userPrompt;

          const resp = await fetch('https://api.arena.ai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${arenaKey}`,
            },
            body: JSON.stringify({
              model: m,
              max_tokens: 900,
              temperature: 0.55,
              messages: [
                { role: 'system', content: params.systemPrompt },
                { role: 'user', content: userContent },
              ],
            }),
            signal: AbortSignal.timeout(18000),
          });

          if (resp.ok) {
            const payload = (await resp.json()) as {
              model?: string;
              choices?: Array<{ message?: { content?: string } }>;
            };
            const raw = payload?.choices?.[0]?.message?.content ?? '';
            if (raw.trim()) {
              const parsed = JSON.parse(cleanJsonText(raw)) as T;
              return { data: parsed, provider: `Arena AI (${payload.model || m})` };
            }
          }
        } catch {
          // Fall through cleanly to next model or free Gemini
        }
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      throw new Error('Configure ARENA_API_KEY or GEMINI_API_KEY in Secrets to run AI Studio tools.');
    }

    const inputParts: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; data: string }
    > = [];
    if (params.image) {
      inputParts.push({
        type: 'image',
        mime_type: params.image.mimeType,
        data: params.image.base64Data,
      });
    }
    inputParts.push({ type: 'text', text: params.userPrompt });

    const candidates: Array<'gemini-helium' | 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen'> = [
      'gemini-helium',
      'gemini-3.5-flash-lite',
      'gemini-4-hydrogen',
    ];
    let lastErr: unknown = null;
    for (const model of candidates) {
      try {
        const stream = await ai.interactions.create({
          model,
          input: inputParts,
          system_instruction: params.systemPrompt,
          generation_config: { thinking_level: 'minimal' },
          stream: true,
          store: false,
        });
        let raw = '';
        for await (const event of stream) {
          if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
            raw += event.delta.text;
          } else if (event.event_type === 'error') {
            throw new Error(event.error?.message || 'Gemini interaction failed.');
          }
        }
        if (raw.trim()) {
          const parsed = JSON.parse(cleanJsonText(raw)) as T;
          return { data: parsed, provider: `Gemini (${model})` };
        }
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('AI Studio could not generate a response.');
  }


  app.get('/api/studio/models', async (_req, res) => {
    try {
      const info = await getSafeArenaModels();
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(info);
    } catch {
      res.json({ hasArenaKey: Boolean(process.env.ARENA_API_KEY?.trim()), models: DEFAULT_ARENA_MODELS });
    }
  });

  // SnapThumb Title Synergy — Thumbnail vs. Title Zero-Repeat Optimizer
  app.post('/api/studio/title-synergy', aiRateLimiter, requireAuth, async (req: AuthRequest, res) => {
    let authedUserId = 0;
    try {
      const user = await resolveAuthenticatedUser(req);
      authedUserId = user.id;
      if (inFlightAiUsers.has(authedUserId)) {
        res.status(429).json({ error: 'Another AI request is currently running. Please wait a second.' });
        return;
      }
      inFlightAiUsers.add(authedUserId);

      const draftTitle =
        typeof req.body?.draftTitle === 'string' ? req.body.draftTitle.trim().slice(0, 160) : '';
      const preferredModel = typeof req.body?.model === 'string' ? req.body.model.trim() : 'arena-auto';

      if (draftTitle.length < 3) {
        res.status(400).json({ error: 'Enter your draft YouTube video title (at least 3 characters).' });
        return;
      }

      const parsedImg = await parseUploadedOrYoutubeImage({
        imageDataUrl: req.body?.imageDataUrl,
        videoIdOrUrl: req.body?.videoIdOrUrl,
      });
      if (!parsedImg.ok) {
        res.status(parsedImg.status).json({ error: parsedImg.error });
        return;
      }

      const imgHash = crypto.createHash('sha256').update(parsedImg.base64Data).digest('hex').slice(0, 24);
      const cacheKey = crypto
        .createHash('sha256')
        .update(`synergy::${preferredModel}::${imgHash}::${draftTitle.toLowerCase()}`)
        .digest('hex');

      const cached = arenaStudioCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        const usage = await buildUserPlanUsage(authedUserId);
        res.json({ ...(cached.data as Record<string, unknown>), cached: true, usage });
        return;
      }

      const usageBefore = await buildUserPlanUsage(authedUserId);
      if (usageBefore.arenaToolsRemaining <= 0) {
        res.status(429).json({
          error: `Daily Arena Studio limit reached (${usageBefore.arenaToolsLimit}/${usageBefore.arenaToolsLimit} AI credits used today). Resets at 00:00 UTC.`,
          usage: usageBefore,
        });
        return;
      }

      const visionNote = await extractImageVisionSummary(parsedImg);
      type SynergyCombo = { title: string; thumbnailText: string; whyItWorks: string };

      const { data, provider } = await callArenaOrGeminiJson<{
        overlapScore?: number;
        verdict?: string;
        detectedThumbnailText?: string;
        diagnosis?: string[];
        combos?: SynergyCombo[];
      }>({
        preferredModel,
        image: { mimeType: parsedImg.mimeType, base64Data: parsedImg.base64Data },
        systemPrompt:
          'You are an elite YouTube CTR Strategist specializing in Title-Thumbnail Zero-Repeat Synergy. Return ONLY valid JSON with: "overlapScore" (integer 0-100 where 0 = zero word repetition/maximum curiosity, 100 = identical words), "verdict" (short 2-4 word verdict), "detectedThumbnailText" (exact words spotted in the thumbnail or "No visible text"), "diagnosis" (array of 2 concise actionable bullets), and "combos" (array of 5 objects with "title", "thumbnailText" (1-3 punchy words that NEVER repeat words in "title"), and "whyItWorks" (concise sentence)). No markdown fences.',
        userPrompt: [
          `Draft Video Title: "${draftTitle}"`,
          `Source Context: ${parsedImg.metaNote}`,
          visionNote ? `Visual Scan: ${visionNote}` : '',
          'Audit word overlap between thumbnail and title, then generate 5 high-curiosity non-repeating Title + Thumbnail Text combos.',
        ]
          .filter(Boolean)
          .join('\n'),
      });

      const combos = Array.isArray(data?.combos) ? data.combos.slice(0, 5) : [];
      if (combos.length === 0) {
        throw new Error('Could not generate Title Synergy recommendations.');
      }

      const resultPayload = {
        overlapScore: Math.max(0, Math.min(100, Math.round(Number(data.overlapScore ?? 35)))),
        verdict: typeof data.verdict === 'string' && data.verdict ? data.verdict : 'Curiosity Audit Ready',
        detectedThumbnailText:
          typeof data.detectedThumbnailText === 'string' ? data.detectedThumbnailText : 'No visible text',
        diagnosis: Array.isArray(data.diagnosis) ? data.diagnosis.slice(0, 3) : [],
        combos,
        provider,
      };

      if (arenaStudioCache.size > 250) arenaStudioCache.clear();
      arenaStudioCache.set(cacheKey, {
        expiresAt: Date.now() + ARENA_STUDIO_CACHE_TTL_MS,
        data: resultPayload,
      });

      await createActivityLog(authedUserId, {
        toolName: 'arena_title_synergy',
        summary: `Title Synergy (${provider}): ${draftTitle}`.slice(0, 240),
        inputBytes: parsedImg.byteLength,
        outputBytes: Buffer.byteLength(JSON.stringify(resultPayload), 'utf8'),
        itemCount: combos.length,
      });

      const usage = await buildUserPlanUsage(authedUserId);
      res.json({ ...resultPayload, cached: false, usage });
    } catch (error) {
      console.error('POST /api/studio/title-synergy failed:', error);
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Unable to audit title & thumbnail synergy.',
      });
    } finally {
      if (authedUserId) inFlightAiUsers.delete(authedUserId);
    }
  });


  app.get('/api/thumbnail/inspect', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const videoId = extractYouTubeVideoId(rawUrl);

    if (!videoId) {
      res.status(400).json({
        error: 'Enter a valid YouTube video URL, Shorts link, or 11-character video ID.',
      });
      return;
    }

    const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
    let title = `YouTube Video (${videoId})`;
    let authorName = 'YouTube Creator';

    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
        { signal: AbortSignal.timeout(5000) },
      );
      if (oembedRes.ok) {
        const meta = (await oembedRes.json()) as {
          title?: string;
          author_name?: string;
        };
        if (meta.title) title = meta.title;
        if (meta.author_name) authorName = meta.author_name;
      }
    } catch {
      // Fallback title
    }

    const variants = await Promise.all(
      ALLOWED_THUMBNAIL_VARIANTS.map(async (variant) => {
        const directUrl = `https://i.ytimg.com/vi/${videoId}/${variant.key}.jpg`;
        const proxyUrl = `/api/thumbnail/download?videoId=${encodeURIComponent(videoId)}&variant=${encodeURIComponent(variant.key)}`;
        let available = false;
        let sizeBytes = 0;

        try {
          const headRes = await fetch(directUrl, {
            method: 'HEAD',
            signal: AbortSignal.timeout(4000),
          });
          const checked = inspectYoutubeHeadResponse(headRes, variant.key);
          available = checked.available;
          sizeBytes = checked.sizeBytes;
        } catch {
          available = false;
        }

        return {
          ...variant,
          available,
          sizeBytes,
          directUrl,
          proxyUrl,
        };
      }),
    );

    res.setHeader('Cache-Control', 'public, max-age=180');
    res.json({
      videoId,
      canonicalUrl,
      title,
      authorName,
      variants,
    });
  });

  app.get('/api/thumbnail/download', async (req, res) => {
    const videoId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
    const variant = typeof req.query.variant === 'string' ? req.query.variant.trim() : 'maxresdefault';
    const inline = req.query.inline === '1';

    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || !ALLOWED_VARIANT_SET.has(variant)) {
      res.status(400).json({ error: 'Invalid thumbnail video ID or resolution variant.' });
      return;
    }

    const upstreamUrl = `https://i.ytimg.com/vi/${videoId}/${variant}.jpg`;
    try {
      const upstream = await fetch(upstreamUrl, { signal: AbortSignal.timeout(8000) });
      if (!upstream.ok) {
        res.status(404).json({ error: 'Thumbnail resolution is not available for this video.' });
        return;
      }
      const upstreamType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (upstreamType && !upstreamType.startsWith('image/')) {
        res.status(404).json({ error: 'Thumbnail image was not returned by YouTube.' });
        return;
      }
      const arrayBuf = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.length === 0) {
        res.status(404).json({ error: 'Empty thumbnail image received from YouTube.' });
        return;
      }
      const safeFile = `snapthumb-${videoId}-${variant}.jpg`.replace(/[^a-zA-Z0-9._-]/g, '-');
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Content-Length', String(buffer.length));
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="${safeFile}"`,
      );
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buffer);
    } catch (error) {
      console.error('Thumbnail fetch error:', error);
      res.status(502).json({ error: 'Unable to reach YouTube thumbnail CDN.' });
    }
  });

  // Real YouTube Search & Live Discovery Feed
  app.get('/api/yt/search', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const liveOnly = req.query.liveOnly === '1';
      if (!q) {
        res.status(400).json({ error: 'Enter a topic or video name to search.' });
        return;
      }
      const items = await searchRealYouTubeVideos(q, liveOnly);
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json({ items });
    } catch (error) {
      console.error('GET /api/yt/search failed:', error);
      res.status(502).json({ error: 'Could not load YouTube search results right now.' });
    }
  });

  app.get('/api/yt/feed', async (req, res) => {
    try {
      const category = typeof req.query.category === 'string' ? req.query.category : 'live_gaming';
      const queryMap: Record<string, { q: string; liveOnly: boolean }> = {
        live_gaming: { q: 'bgmi live gaming stream', liveOnly: true },
        bgmi_highlights: { q: 'bgmi esports highlights', liveOnly: false },
        tech_creators: { q: 'youtube studio camera setup', liveOnly: false },
        live_all: { q: 'live stream gaming music news', liveOnly: true },
        thumbnail_tips: { q: 'youtube thumbnail design tutorial', liveOnly: false },
      };
      const cfg = queryMap[category] ?? queryMap.live_gaming;
      const items = await searchRealYouTubeVideos(cfg.q, cfg.liveOnly);
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json({ category, items });
    } catch (error) {
      console.error('GET /api/yt/feed failed:', error);
      res.status(502).json({ error: 'Unable to fetch live feed right now.' });
    }
  });

  // Real Hidden Video Metadata & Tags Extractor (with ytInitialData fallback for cloud IPs)
  app.get('/api/yt/details', async (req, res) => {
    try {
      const rawUrl = typeof req.query.videoId === 'string' ? req.query.videoId : '';
      const videoId = extractYouTubeVideoId(rawUrl);
      if (!videoId) {
        res.status(400).json({ error: 'Valid 11-character YouTube video ID is required.' });
        return;
      }

      const cached = detailsCache.get(videoId);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader('Cache-Control', 'public, max-age=180');
        res.json(cached.data);
        return;
      }

      const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
      const [watchRes, oembedRes, ...variantChecks] = await Promise.all([
        fetch(canonicalUrl, { headers: YT_FETCH_HEADERS, signal: AbortSignal.timeout(9000) }).catch(
          () => null,
        ),
        fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
          { signal: AbortSignal.timeout(5000) },
        ).catch(() => null),
        ...ALLOWED_THUMBNAIL_VARIANTS.map(async (variant) => {
          const directUrl = `https://i.ytimg.com/vi/${videoId}/${variant.key}.jpg`;
          const proxyUrl = `/api/thumbnail/download?videoId=${encodeURIComponent(videoId)}&variant=${encodeURIComponent(variant.key)}`;
          let available = false;
          let sizeBytes = 0;
          try {
            const headRes = await fetch(directUrl, {
              method: 'HEAD',
              signal: AbortSignal.timeout(4000),
            });
            const checked = inspectYoutubeHeadResponse(headRes, variant.key);
            available = checked.available;
            sizeBytes = checked.sizeBytes;
          } catch {
            available = false;
          }
          return { ...variant, available, sizeBytes, directUrl, proxyUrl };
        }),
      ]);

      let title = `YouTube Video (${videoId})`;
      let channelName = 'YouTube Creator';
      let channelId = '';
      let category = 'YouTube Video';
      let publishDate = '';
      let publishedText = '';
      let lengthSeconds = 0;
      let viewCount = '0';
      let viewCountText = '';
      let isLiveContent = false;
      let isLiveNow = false;
      let isFamilySafe = true;
      let keywords: string[] = [];
      let extraHashtags: string[] = [];
      let shortDescription = '';

      if (oembedRes && oembedRes.ok) {
        const meta = (await oembedRes.json()) as { title?: string; author_name?: string };
        if (meta.title) title = meta.title;
        if (meta.author_name) channelName = meta.author_name;
      }

      if (watchRes && watchRes.ok) {
        const html = await watchRes.text();
        const player =
          extractBalancedJson(html, 'var ytInitialPlayerResponse = ') ??
          extractBalancedJson(html, 'window["ytInitialPlayerResponse"] = ');
        if (player) {
          const vd = (player.videoDetails ?? {}) as Record<string, unknown>;
          const mf = ((player.microformat as { playerMicroformatRenderer?: Record<string, unknown> } | undefined)?.playerMicroformatRenderer ?? {}) as Record<string, unknown>;
          if (typeof vd.title === 'string' && vd.title) title = vd.title;
          if (typeof vd.author === 'string' && vd.author) channelName = vd.author;
          if (typeof vd.channelId === 'string' && vd.channelId) channelId = vd.channelId;
          if (typeof vd.lengthSeconds === 'string' || typeof vd.lengthSeconds === 'number') {
            lengthSeconds = Number(vd.lengthSeconds) || 0;
          }
          if (typeof vd.viewCount === 'string' || typeof vd.viewCount === 'number') {
            viewCount = String(vd.viewCount);
          }
          if (Array.isArray(vd.keywords)) {
            keywords = vd.keywords.filter((k): k is string => typeof k === 'string');
          }
          if (typeof vd.shortDescription === 'string' && vd.shortDescription) {
            shortDescription = vd.shortDescription;
          }
          isLiveContent = Boolean(vd.isLiveContent);
          isLiveNow = Boolean(vd.isLive);
          if (typeof mf.category === 'string' && mf.category) category = mf.category;
          if (typeof mf.publishDate === 'string' && mf.publishDate) publishDate = mf.publishDate;
          if (typeof mf.uploadDate === 'string' && !publishDate) publishDate = mf.uploadDate;
          if (typeof mf.isFamilySafe === 'boolean') isFamilySafe = mf.isFamilySafe;
        }

        // Critical fallback when YouTube hides videoDetails behind LOGIN_REQUIRED on server IPs
        const initData =
          extractBalancedJson(html, 'var ytInitialData = ') ??
          extractBalancedJson(html, 'window["ytInitialData"] = ');
        if (initData) {
          const d = extractMetaFromYtInitialData(initData);
          if ((!title || title.startsWith('YouTube Video (')) && d.title) title = d.title;
          if ((!channelName || channelName === 'YouTube Creator') && d.channelName) {
            channelName = d.channelName;
          }
          if (!channelId && d.channelId) channelId = d.channelId;
          if ((viewCount === '0' || !viewCount) && d.viewCountNum > 0) {
            viewCount = String(d.viewCountNum);
          }
          if (d.viewCountText) {
            viewCountText = d.viewCountText;
            if (/watching/i.test(d.viewCountText)) isLiveNow = true;
          }
          if (!publishDate && d.publishedText) {
            publishedText = d.publishedText;
            publishDate = d.publishedText;
          } else if (d.publishedText) {
            publishedText = d.publishedText;
          }
          if (!shortDescription && d.description) {
            shortDescription = d.description;
          }
          extraHashtags = d.extraHashtags;
        }

        if (category === 'YouTube Video') {
          const genreMatch = html.match(/<meta\s+itemprop="genre"\s+content="([^"]+)"/i);
          if (genreMatch?.[1]) category = genreMatch[1];
        }
        if (!channelId) {
          const cidMatch = html.match(/"channelId":"(UC[a-zA-Z0-9_-]{20,24})"/);
          if (cidMatch?.[1]) channelId = cidMatch[1];
        }
        if (keywords.length === 0) {
          const metaKw = html.match(/<meta\s+name="keywords"\s+content="([^"]+)"/i)?.[1] ?? '';
          if (
            metaKw &&
            !/^video,\s*sharing,\s*camera phone/i.test(metaKw.trim())
          ) {
            keywords = metaKw
              .split(',')
              .map((t) => decodeXmlEntities(t.trim()))
              .filter(Boolean)
              .slice(0, 40);
          }
        }
      }

      const hashtags = Array.from(
        new Set([...extraHashtags, ...extractHashtags(`${title} ${shortDescription}`)]),
      ).slice(0, 25);

      const finalTagsSource: 'tags' | 'hashtags' | 'none' =
        keywords.length > 0 ? 'tags' : hashtags.length > 0 ? 'hashtags' : 'none';

      const payload = {
        videoId,
        canonicalUrl,
        title,
        channelName,
        channelId,
        channelUrl: channelId ? `https://www.youtube.com/channel/${channelId}` : canonicalUrl,
        category,
        publishDate,
        publishedText: publishedText || publishDate,
        lengthSeconds,
        viewCount,
        viewCountText:
          viewCountText ||
          (Number(viewCount) > 0 ? `${Number(viewCount).toLocaleString()} views` : ''),
        isLiveContent,
        isLiveNow,
        isFamilySafe,
        keywords,
        hashtags,
        tagsSource: finalTagsSource,
        shortDescription,
        variants: variantChecks,
      };

      detailsCache.set(videoId, { expiresAt: Date.now() + CACHE_TTL_MS, data: payload });
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json(payload);
    } catch (error) {
      console.error('GET /api/yt/details failed:', error);
      res.status(502).json({ error: 'Unable to extract video metadata.' });
    }
  });

  // Real Channel Resolver & Atom RSS Feed
  app.get('/api/yt/channel', async (req, res) => {
    try {
      const rawQuery = typeof req.query.query === 'string' ? req.query.query : '';
      const targetUrl = sanitizeChannelInput(rawQuery);
      if (!targetUrl) {
        res.status(400).json({ error: 'Enter a valid YouTube @handle, channel URL, or UC... channel ID.' });
        return;
      }

      let channelId = '';
      const directUcMatch = targetUrl.match(/\/channel\/(UC[a-zA-Z0-9_-]{20,24})/);
      if (directUcMatch) {
        channelId = directUcMatch[1];
      } else {
        const pageRes = await fetch(targetUrl, {
          headers: YT_FETCH_HEADERS,
          signal: AbortSignal.timeout(7000),
        });
        if (!pageRes.ok) {
          res.status(404).json({ error: 'YouTube channel not found.' });
          return;
        }
        const html = await pageRes.text();
        const idMatch =
          html.match(/"externalId":"(UC[a-zA-Z0-9_-]{20,24})"/) ??
          html.match(/channel_id=(UC[a-zA-Z0-9_-]{20,24})/);
        if (idMatch) channelId = idMatch[1];
      }

      if (!/^UC[a-zA-Z0-9_-]{20,24}$/.test(channelId)) {
        res.status(404).json({ error: 'Could not resolve channel ID from that handle or URL.' });
        return;
      }

      const rssRes = await fetch(
        `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`,
        { signal: AbortSignal.timeout(7000) },
      );
      if (!rssRes.ok) {
        res.status(502).json({ error: 'Unable to fetch channel RSS feed.' });
        return;
      }

      const xml = await rssRes.text();
      const channelNameMatch = xml.match(/<title>([\s\S]*?)<\/title>/);
      const channelName = channelNameMatch ? decodeXmlEntities(channelNameMatch[1]) : channelId;

      const entries: Array<{
        videoId: string;
        title: string;
        publishedAt: string;
        views: string;
        thumbnailUrl: string;
      }> = [];

      const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
      let match: RegExpExecArray | null;
      while ((match = entryRegex.exec(xml)) !== null && entries.length < 12) {
        const block = match[1];
        const vid = block.match(/<yt:videoId>([a-zA-Z0-9_-]{11})<\/yt:videoId>/)?.[1];
        const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/)?.[1];
        const pubMatch = block.match(/<published>([\s\S]*?)<\/published>/)?.[1];
        const viewsMatch = block.match(/views="(\d+)"/)?.[1];
        if (vid) {
          entries.push({
            videoId: vid,
            title: titleMatch ? decodeXmlEntities(titleMatch) : vid,
            publishedAt: pubMatch ?? '',
            views: viewsMatch ?? '0',
            thumbnailUrl: `/api/thumbnail/download?videoId=${encodeURIComponent(vid)}&variant=hqdefault&inline=1`,
          });
        }
      }

      res.json({
        channelId,
        channelName,
        channelUrl: `https://www.youtube.com/channel/${channelId}`,
        videos: entries,
      });
    } catch (error) {
      console.error('GET /api/yt/channel failed:', error);
      res.status(502).json({ error: 'Failed to inspect YouTube channel.' });
    }
  });

  // Creator Profile, Preferences & Workspace Stats
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const stats = await getUserWorkspaceStats(user.id);
      res.json({ user, stats });
    } catch (error) {
      console.error('GET /api/me failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load profile' });
    }
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const payload: {
        displayName?: string;
        channelHandle?: string;
        avatarUrl?: string;
        saveHistory?: boolean;
        confirmClear?: boolean;
        themePref?: string;
      } = {};

      if (typeof req.body?.displayName === 'string') {
        payload.displayName = req.body.displayName.trim().slice(0, 80);
      }
      if (typeof req.body?.channelHandle === 'string') {
        payload.channelHandle = req.body.channelHandle.trim().slice(0, 60);
      }
      if (typeof req.body?.avatarUrl === 'string') {
        const trimmedAvatar = req.body.avatarUrl.trim();
        if (trimmedAvatar === '') {
          payload.avatarUrl = '';
        } else {
          const safeAvatar = sanitizeStoredImageUrl(trimmedAvatar);
          if (!safeAvatar) {
            res.status(400).json({ error: 'Please upload a valid PNG, JPG, or WEBP profile picture.' });
            return;
          }
          payload.avatarUrl = safeAvatar;
        }
      }
      if (typeof req.body?.saveHistory === 'boolean') {
        payload.saveHistory = req.body.saveHistory;
      }
      if (typeof req.body?.confirmClear === 'boolean') {
        payload.confirmClear = req.body.confirmClear;
      }
      if (
        typeof req.body?.themePref === 'string' &&
        /^(dark|light)(:(teal|crimson|indigo|emerald|amber|ocean))?$/.test(req.body.themePref)
      ) {
        payload.themePref = req.body.themePref;
      }

      const updated = await updateUserProfile(user.id, payload);
      res.json({ user: updated });
    } catch (error) {
      console.error('PATCH /api/me failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update profile' });
    }
  });

  // Cloud Lookup History
  app.get('/api/history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const items = await listLookupHistory(user.id);
      res.json({ items });
    } catch (error) {
      console.error('GET /api/history failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load history' });
    }
  });

  app.post('/api/history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId.trim() : '';
      const title =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 180)
          : `YouTube Video (${videoId})`;
      const authorName =
        typeof req.body?.authorName === 'string' ? req.body.authorName.trim().slice(0, 120) : '';

      if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
        res.status(400).json({ error: 'Valid 11-character YouTube video ID is required.' });
        return;
      }

      const item = await recordLookupHistory(user.id, { videoId, title, authorName });
      res.status(201).json({ item });
    } catch (error) {
      console.error('POST /api/history failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to record history' });
    }
  });

  app.delete('/api/history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      await clearLookupHistory(user.id);
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/history failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to clear history' });
    }
  });

  app.delete('/api/history/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid history ID' });
        return;
      }
      const deleted = await deleteLookupHistoryItem(user.id, id);
      if (!deleted) {
        res.status(404).json({ error: 'History item not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/history/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete history item' });
    }
  });

  // Saved Thumbnails Library
  app.get('/api/thumbnails', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const items = await listSavedThumbnails(user.id);
      res.json({ items });
    } catch (error) {
      console.error('GET /api/thumbnails failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load thumbnails' });
    }
  });

  app.post('/api/thumbnails', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId.trim() : '';
      const resolution = typeof req.body?.resolution === 'string' ? req.body.resolution.trim() : 'maxresdefault';
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 180) : '';
      const authorName =
        typeof req.body?.authorName === 'string' ? req.body.authorName.trim().slice(0, 120) : '';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';

      if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || !ALLOWED_VARIANT_SET.has(resolution) || !title) {
        res.status(400).json({ error: 'Valid YouTube video ID, resolution, and title are required.' });
        return;
      }

      const currentBytes = await getUserLibraryStorageBytes(user.id);
      const estimatedAddition = Buffer.byteLength(title + authorName + notes, 'utf8') + 200;
      if (currentBytes + estimatedAddition > FREE_PLAN_LIMITS.savedLibraryMaxBytes) {
        res.status(413).json({
          error: `Saved Library storage limit (${FREE_PLAN_LIMITS.savedLibraryMaxMb} MB) reached on the Free Plan. Delete older items to free space.`,
        });
        return;
      }

      const created = await createSavedThumbnail(user.id, {
        videoId,
        videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
        title,
        authorName,
        resolution,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/${resolution}.jpg`,
        notes,
      });

      res.status(201).json({ item: created });
    } catch (error) {
      console.error('POST /api/thumbnails failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save thumbnail' });
    }
  });

  app.delete('/api/thumbnails/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid thumbnail ID' });
        return;
      }
      const deleted = await deleteSavedThumbnail(user.id, id);
      if (!deleted) {
        res.status(404).json({ error: 'Thumbnail not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/thumbnails/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete thumbnail' });
    }
  });

  // Media Presets
  app.get('/api/presets', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const items = await listMediaPresets(user.id);
      res.json({ items });
    } catch (error) {
      console.error('GET /api/presets failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load presets' });
    }
  });

  app.post('/api/presets', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
      const toolType = typeof req.body?.toolType === 'string' ? req.body.toolType.trim() : '';
      const configJson =
        req.body?.configJson && typeof req.body.configJson === 'object' && !Array.isArray(req.body.configJson)
          ? (req.body.configJson as Record<string, unknown>)
          : null;

      if (!name || !['compress', 'resize', 'size_target', 'zip'].includes(toolType) || !configJson) {
        res.status(400).json({ error: 'Valid preset name, tool type, and configuration are required.' });
        return;
      }

      const created = await createMediaPreset(user.id, { name, toolType, configJson });
      res.status(201).json({ item: created });
    } catch (error) {
      console.error('POST /api/presets failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save preset' });
    }
  });

  app.delete('/api/presets/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid preset ID' });
        return;
      }
      const deleted = await deleteMediaPreset(user.id, id);
      if (!deleted) {
        res.status(404).json({ error: 'Preset not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/presets/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete preset' });
    }
  });

  // Chapters & Video Metadata Drafts
  app.get('/api/chapters', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const items = await listChapterTemplates(user.id);
      res.json({ items });
    } catch (error) {
      console.error('GET /api/chapters failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load drafts' });
    }
  });

  app.post('/api/chapters', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
      const videoTitle =
        typeof req.body?.videoTitle === 'string' ? req.body.videoTitle.trim().slice(0, 160) : '';
      const descriptionIntro =
        typeof req.body?.descriptionIntro === 'string'
          ? req.body.descriptionIntro.slice(0, 4000)
          : '';
      const tagsCsv =
        typeof req.body?.tagsCsv === 'string' ? req.body.tagsCsv.slice(0, 1000) : '';
      const rawChapters: unknown[] = Array.isArray(req.body?.chaptersJson) ? req.body.chaptersJson : [];

      const chaptersJson: ChapterItem[] = rawChapters
        .filter(
          (c: unknown): c is ChapterItem =>
            typeof c === 'object' &&
            c !== null &&
            typeof (c as ChapterItem).time === 'string' &&
            typeof (c as ChapterItem).label === 'string',
        )
        .slice(0, 100)
        .map((c: ChapterItem, idx: number) => ({
          id: typeof c.id === 'string' && c.id ? c.id.slice(0, 40) : `ch-${idx + 1}`,
          time: c.time.trim().slice(0, 12),
          label: c.label.trim().slice(0, 120),
        }));

      if (!title) {
        res.status(400).json({ error: 'Draft name is required.' });
        return;
      }

      const created = await createChapterTemplate(user.id, {
        title,
        videoTitle,
        descriptionIntro,
        tagsCsv,
        chaptersJson,
      });
      res.status(201).json({ item: created });
    } catch (error) {
      console.error('POST /api/chapters failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save draft' });
    }
  });

  app.put('/api/chapters/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid draft ID' });
        return;
      }
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
      const videoTitle =
        typeof req.body?.videoTitle === 'string' ? req.body.videoTitle.trim().slice(0, 160) : '';
      const descriptionIntro =
        typeof req.body?.descriptionIntro === 'string'
          ? req.body.descriptionIntro.slice(0, 4000)
          : '';
      const tagsCsv =
        typeof req.body?.tagsCsv === 'string' ? req.body.tagsCsv.slice(0, 1000) : '';
      const rawChapters: unknown[] = Array.isArray(req.body?.chaptersJson) ? req.body.chaptersJson : [];

      const chaptersJson: ChapterItem[] = rawChapters
        .filter(
          (c: unknown): c is ChapterItem =>
            typeof c === 'object' &&
            c !== null &&
            typeof (c as ChapterItem).time === 'string' &&
            typeof (c as ChapterItem).label === 'string',
        )
        .slice(0, 100)
        .map((c: ChapterItem, idx: number) => ({
          id: typeof c.id === 'string' && c.id ? c.id.slice(0, 40) : `ch-${idx + 1}`,
          time: c.time.trim().slice(0, 12),
          label: c.label.trim().slice(0, 120),
        }));

      if (!title) {
        res.status(400).json({ error: 'Draft name is required.' });
        return;
      }

      const updated = await updateChapterTemplate(user.id, id, {
        title,
        videoTitle,
        descriptionIntro,
        tagsCsv,
        chaptersJson,
      });
      if (!updated) {
        res.status(404).json({ error: 'Draft not found' });
        return;
      }
      res.json({ item: updated });
    } catch (error) {
      console.error('PUT /api/chapters/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update draft' });
    }
  });

  app.delete('/api/chapters/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid draft ID' });
        return;
      }
      const deleted = await deleteChapterTemplate(user.id, id);
      if (!deleted) {
        res.status(404).json({ error: 'Draft not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/chapters/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete draft' });
    }
  });

  // Upload Readiness Checklists
  app.get('/api/checklists', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const items = await listUploadChecklists(user.id);
      res.json({ items });
    } catch (error) {
      console.error('GET /api/checklists failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load checklists' });
    }
  });

  app.post('/api/checklists', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const videoTopic =
        typeof req.body?.videoTopic === 'string' ? req.body.videoTopic.trim().slice(0, 140) : '';
      const hookIdea =
        typeof req.body?.hookIdea === 'string' ? req.body.hookIdea.trim().slice(0, 260) : '';
      const targetPublishDate =
        typeof req.body?.targetPublishDate === 'string'
          ? req.body.targetPublishDate.trim().slice(0, 40)
          : '';
      const rawChecks =
        req.body?.checksJson && typeof req.body.checksJson === 'object' && !Array.isArray(req.body.checksJson)
          ? (req.body.checksJson as Record<string, unknown>)
          : {};
      const checksJson: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(rawChecks).slice(0, 25)) {
        checksJson[String(k).slice(0, 40)] = Boolean(v);
      }

      if (!videoTopic) {
        res.status(400).json({ error: 'Video topic title is required.' });
        return;
      }

      const item = await createUploadChecklist(user.id, {
        videoTopic,
        hookIdea,
        targetPublishDate,
        checksJson,
      });
      res.status(201).json({ item });
    } catch (error) {
      console.error('POST /api/checklists failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save checklist' });
    }
  });

  app.put('/api/checklists/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid checklist ID' });
        return;
      }
      const videoTopic =
        typeof req.body?.videoTopic === 'string' ? req.body.videoTopic.trim().slice(0, 140) : '';
      const hookIdea =
        typeof req.body?.hookIdea === 'string' ? req.body.hookIdea.trim().slice(0, 260) : '';
      const targetPublishDate =
        typeof req.body?.targetPublishDate === 'string'
          ? req.body.targetPublishDate.trim().slice(0, 40)
          : '';
      const rawChecks =
        req.body?.checksJson && typeof req.body.checksJson === 'object' && !Array.isArray(req.body.checksJson)
          ? (req.body.checksJson as Record<string, unknown>)
          : {};
      const checksJson: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(rawChecks).slice(0, 25)) {
        checksJson[String(k).slice(0, 40)] = Boolean(v);
      }

      if (!videoTopic) {
        res.status(400).json({ error: 'Video topic title is required.' });
        return;
      }

      const item = await updateUploadChecklist(user.id, id, {
        videoTopic,
        hookIdea,
        targetPublishDate,
        checksJson,
      });
      if (!item) {
        res.status(404).json({ error: 'Checklist not found' });
        return;
      }
      res.json({ item });
    } catch (error) {
      console.error('PUT /api/checklists/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update checklist' });
    }
  });

  app.delete('/api/checklists/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid checklist ID' });
        return;
      }
      const deleted = await deleteUploadChecklist(user.id, id);
      if (!deleted) {
        res.status(404).json({ error: 'Checklist not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/checklists/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete checklist' });
    }
  });

  // Tracked Channels Watchlist
  app.get('/api/channels', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const items = await listTrackedChannels(user.id);
      res.json({ items });
    } catch (error) {
      console.error('GET /api/channels failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load channels' });
    }
  });

  app.post('/api/channels', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId.trim() : '';
      const channelHandle =
        typeof req.body?.channelHandle === 'string' ? req.body.channelHandle.trim().slice(0, 80) : '';
      const channelName =
        typeof req.body?.channelName === 'string' ? req.body.channelName.trim().slice(0, 120) : '';
      const rawChannelUrl =
        typeof req.body?.channelUrl === 'string' ? req.body.channelUrl.trim().slice(0, 220) : '';
      const safeChannelUrl =
        (rawChannelUrl ? sanitizeChannelInput(rawChannelUrl) : null) ??
        `https://www.youtube.com/channel/${channelId}`;

      if (!/^UC[a-zA-Z0-9_-]{20,24}$/.test(channelId) || !channelName) {
        res.status(400).json({ error: 'Valid YouTube channel ID and name are required.' });
        return;
      }

      const item = await createTrackedChannel(user.id, {
        channelId,
        channelHandle,
        channelName,
        channelUrl: safeChannelUrl,
      });
      res.status(201).json({ item });
    } catch (error) {
      console.error('POST /api/channels failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to track channel' });
    }
  });

  app.delete('/api/channels/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid channel ID' });
        return;
      }
      const deleted = await deleteTrackedChannel(user.id, id);
      if (!deleted) {
        res.status(404).json({ error: 'Channel not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/channels/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to remove channel' });
    }
  });

  // Thumbnail A/B Tests
  app.get('/api/ab-tests', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const items = await listAbTests(user.id);
      res.json({ items });
    } catch (error) {
      console.error('GET /api/ab-tests failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load A/B tests' });
    }
  });

  app.post('/api/ab-tests', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
      const videoTitle =
        typeof req.body?.videoTitle === 'string' ? req.body.videoTitle.trim().slice(0, 160) : '';
      const durationLabel =
        typeof req.body?.durationLabel === 'string' ? req.body.durationLabel.trim().slice(0, 16) : '12:34';
      const variantALabel =
        typeof req.body?.variantALabel === 'string' ? req.body.variantALabel.trim().slice(0, 60) : 'Concept A';
      const rawVariantAUrl =
        typeof req.body?.variantAUrl === 'string' ? req.body.variantAUrl.trim() : '';
      const variantBLabel =
        typeof req.body?.variantBLabel === 'string' ? req.body.variantBLabel.trim().slice(0, 60) : 'Concept B';
      const rawVariantBUrl =
        typeof req.body?.variantBUrl === 'string' ? req.body.variantBUrl.trim() : '';
      const winner = ['A', 'B', 'undecided'].includes(req.body?.winner) ? req.body.winner : 'undecided';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 400) : '';

      const variantAUrl = sanitizeStoredImageUrl(rawVariantAUrl);
      const variantBUrl = sanitizeStoredImageUrl(rawVariantBUrl);

      if (!title || !videoTitle || !variantAUrl || !variantBUrl) {
        res.status(400).json({
          error: `Valid test title, video title, and safe images (max ${FREE_PLAN_LIMITS.maxImageUploadMb} MB, ${FREE_PLAN_LIMITS.maxImageDimension}×${FREE_PLAN_LIMITS.maxImageDimension} px) are required.`,
        });
        return;
      }

      const currentBytes = await getUserLibraryStorageBytes(user.id);
      const estimatedAddition = Buffer.byteLength(
        title + videoTitle + variantAUrl + variantBUrl + notes,
        'utf8',
      );
      if (currentBytes + estimatedAddition > FREE_PLAN_LIMITS.savedLibraryMaxBytes) {
        res.status(413).json({
          error: `Saved Library storage limit (${FREE_PLAN_LIMITS.savedLibraryMaxMb} MB) reached on the Free Plan. Remove older assets to save more.`,
        });
        return;
      }

      const item = await createAbTest(user.id, {
        title,
        videoTitle,
        durationLabel,
        variantALabel,
        variantAUrl,
        variantBLabel,
        variantBUrl,
        winner,
        notes,
      });
      res.status(201).json({ item });
    } catch (error) {
      console.error('POST /api/ab-tests failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save A/B test' });
    }
  });

  app.patch('/api/ab-tests/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      const winner = ['A', 'B', 'undecided'].includes(req.body?.winner) ? req.body.winner : null;
      if (!Number.isInteger(id) || id <= 0 || !winner) {
        res.status(400).json({ error: 'Valid A/B test ID and winner selection are required.' });
        return;
      }
      const item = await updateAbTestWinner(user.id, id, winner);
      if (!item) {
        res.status(404).json({ error: 'A/B test not found' });
        return;
      }
      res.json({ item });
    } catch (error) {
      console.error('PATCH /api/ab-tests/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update winner' });
    }
  });

  app.delete('/api/ab-tests/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid A/B test ID' });
        return;
      }
      const deleted = await deleteAbTest(user.id, id);
      if (!deleted) {
        res.status(404).json({ error: 'A/B test not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/ab-tests/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete A/B test' });
    }
  });

  // Upload Pipeline Board
  app.get('/api/pipeline', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const items = await listPipelineItems(user.id);
      res.json({ items });
    } catch (error) {
      console.error('GET /api/pipeline failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load pipeline' });
    }
  });

  app.post('/api/pipeline', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
      const stage = ['idea', 'scripting', 'thumbnail_ready', 'scheduled', 'published'].includes(
        req.body?.stage,
      )
        ? req.body.stage
        : 'idea';
      const hookText =
        typeof req.body?.hookText === 'string' ? req.body.hookText.trim().slice(0, 200) : '';
      const targetDate =
        typeof req.body?.targetDate === 'string' ? req.body.targetDate.trim().slice(0, 40) : '';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';

      if (!title) {
        res.status(400).json({ error: 'Video title is required.' });
        return;
      }

      const item = await createPipelineItem(user.id, {
        title,
        stage,
        hookText,
        targetDate,
        notes,
      });
      res.status(201).json({ item });
    } catch (error) {
      console.error('POST /api/pipeline failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to add pipeline video' });
    }
  });

  app.patch('/api/pipeline/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      const stage = ['idea', 'scripting', 'thumbnail_ready', 'scheduled', 'published'].includes(
        req.body?.stage,
      )
        ? req.body.stage
        : null;
      if (!Number.isInteger(id) || id <= 0 || !stage) {
        res.status(400).json({ error: 'Valid pipeline item ID and stage are required.' });
        return;
      }
      const item = await updatePipelineStage(user.id, id, stage);
      if (!item) {
        res.status(404).json({ error: 'Pipeline item not found' });
        return;
      }
      res.json({ item });
    } catch (error) {
      console.error('PATCH /api/pipeline/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update stage' });
    }
  });

  app.delete('/api/pipeline/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid pipeline item ID' });
        return;
      }
      const deleted = await deletePipelineItem(user.id, id);
      if (!deleted) {
        res.status(404).json({ error: 'Pipeline item not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/pipeline/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete pipeline item' });
    }
  });

  // Shareable Creator Media Kits
  app.get('/api/kits', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const items = await listSharedKits(user.id);
      res.json({ items });
    } catch (error) {
      console.error('GET /api/kits failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load shared kits' });
    }
  });

  app.post('/api/kits', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 2000) : '';
      const rawVid = typeof req.body?.videoId === 'string' ? req.body.videoId.trim() : '';
      const videoId = extractYouTubeVideoId(rawVid) ?? '';
      const tagsCsv = typeof req.body?.tagsCsv === 'string' ? req.body.tagsCsv.trim().slice(0, 1000) : '';
      const chaptersText =
        typeof req.body?.chaptersText === 'string' ? req.body.chaptersText.trim().slice(0, 2000) : '';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';

      if (!title) {
        res.status(400).json({ error: 'Media kit title is required.' });
        return;
      }

      const slug = crypto.randomBytes(5).toString('hex');
      const thumbnailUrl = videoId
        ? `/api/thumbnail/download?videoId=${encodeURIComponent(videoId)}&variant=maxresdefault&inline=1`
        : '';

      const currentBytes = await getUserLibraryStorageBytes(user.id);
      const estimatedAddition = Buffer.byteLength(
        title + description + thumbnailUrl + tagsCsv + chaptersText + notes,
        'utf8',
      );
      if (currentBytes + estimatedAddition > FREE_PLAN_LIMITS.savedLibraryMaxBytes) {
        res.status(413).json({
          error: `Saved Library storage limit (${FREE_PLAN_LIMITS.savedLibraryMaxMb} MB) reached on the Free Plan. Delete older items first.`,
        });
        return;
      }

      const item = await createSharedKit(user.id, {
        slug,
        title,
        description,
        videoId,
        thumbnailUrl,
        tagsCsv,
        chaptersText,
        notes,
      });
      res.status(201).json({ item });
    } catch (error) {
      console.error('POST /api/kits failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create creator kit' });
    }
  });

  app.get('/api/kits/public/:slug', async (req, res) => {
    try {
      const slug = typeof req.params.slug === 'string' ? req.params.slug.trim() : '';
      if (!/^[a-f0-9]{10}$/.test(slug)) {
        res.status(400).json({ error: 'Invalid creator kit link.' });
        return;
      }
      const kit = await getPublicSharedKit(slug);
      if (!kit) {
        res.status(404).json({ error: 'Shared kit not found or deleted.' });
        return;
      }
      res.json({ kit });
    } catch (error) {
      console.error('GET /api/kits/public/:slug failed:', error);
      res.status(500).json({ error: 'Failed to load shared creator kit.' });
    }
  });

  app.delete('/api/kits/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid kit ID' });
        return;
      }
      const deleted = await deleteSharedKit(user.id, id);
      if (!deleted) {
        res.status(404).json({ error: 'Kit not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/kits/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete kit' });
    }
  });

  // Public Contact Form submission stored in Cloud SQL PostgreSQL
  app.post('/api/contact', contactRateLimiter, async (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 120) : '';
      const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim().slice(0, 140) : '';
      const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 2000) : '';

      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 5) {
        res.status(400).json({ error: 'Enter your name, a valid email address, and a message (min 5 chars).' });
        return;
      }

      await createContactMessage({ name, email, subject, message });
      res.status(201).json({ ok: true });
    } catch (error) {
      console.error('POST /api/contact failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unable to send message.' });
    }
  });

  // Public Visitor Reviews (Cloud SQL PostgreSQL)
  app.get('/api/reviews', async (_req, res) => {
    try {
      const data = await listPublicSiteReviews(50);
      res.json(data);
    } catch (error) {
      console.error('GET /api/reviews failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load reviews.' });
    }
  });

  app.post('/api/reviews', reviewRateLimiter, async (req, res) => {
    try {
      const reviewerName =
        typeof req.body?.reviewerName === 'string'
          ? req.body.reviewerName.replace(/\s+/g, ' ').trim().slice(0, 60)
          : '';
      const roleOrFeature =
        typeof req.body?.roleOrFeature === 'string'
          ? req.body.roleOrFeature.replace(/\s+/g, ' ').trim().slice(0, 60)
          : '';
      const ratingNum = Number(req.body?.rating);
      const comment =
        typeof req.body?.comment === 'string'
          ? req.body.comment.trim().slice(0, 600)
          : '';

      if (reviewerName.length < 2) {
        res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
        return;
      }
      if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
        res.status(400).json({ error: 'Please select a star rating from 1 to 5.' });
        return;
      }
      if (comment.length < 5) {
        res.status(400).json({ error: 'Please write a short review (at least 5 characters).' });
        return;
      }

      const item = await createPublicSiteReview({
        reviewerName,
        roleOrFeature,
        rating: ratingNum,
        comment,
      });
      res.status(201).json({ item });
    } catch (error) {
      console.error('POST /api/reviews failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to publish review.' });
    }
  });

  // Activity Log
  app.get('/api/activity', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const items = await listActivityLogs(user.id);
      res.json({ items });
    } catch (error) {
      console.error('GET /api/activity failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load activity' });
    }
  });

  app.post('/api/activity', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthenticatedUser(req);
      const toolName =
        typeof req.body?.toolName === 'string' ? req.body.toolName.trim().slice(0, 60) : '';
      const summary =
        typeof req.body?.summary === 'string' ? req.body.summary.trim().slice(0, 240) : '';
      const inputBytes = Math.max(0, Math.round(Number(req.body?.inputBytes ?? 0)) || 0);
      const outputBytes = Math.max(0, Math.round(Number(req.body?.outputBytes ?? 0)) || 0);
      const itemCount = Math.max(1, Math.min(1000, Math.round(Number(req.body?.itemCount ?? 1)) || 1));

      if (!toolName || !summary) {
        res.status(400).json({ error: 'Tool name and summary are required.' });
        return;
      }
      if (
        toolName === 'gemini_image_analyzer' ||
        toolName === 'gemini_bot_chat' ||
        toolName === 'arena_title_synergy'
      ) {
        res.status(400).json({ error: 'AI feature usage is recorded automatically by the server.' });
        return;
      }

      const item = await createActivityLog(user.id, {
        toolName,
        summary,
        inputBytes,
        outputBytes,
        itemCount,
      });
      res.status(201).json({ item });
    } catch (error) {
      console.error('POST /api/activity failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to record activity' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const staticGzipCache = new Map<string, { data: Buffer; contentType: string }>();
    const COMPRESSIBLE_STATIC_MIME: Record<string, string> = {
      '.js': 'application/javascript; charset=utf-8',
      '.mjs': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.txt': 'text/plain; charset=utf-8',
    };
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      const acceptEnc = String(req.headers['accept-encoding'] || '');
      if (!acceptEnc.includes('gzip')) {
        next();
        return;
      }
      const ext = path.extname(req.path).toLowerCase();
      const mime = COMPRESSIBLE_STATIC_MIME[ext];
      if (!mime) {
        next();
        return;
      }
      const cleanRel = path.normalize(req.path).replace(/^([/\\])+/, '');
      const fullPath = path.resolve(distDir, cleanRel);
      const relCheck = path.relative(distDir, fullPath);
      if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
        next();
        return;
      }
      let cached = staticGzipCache.get(fullPath);
      if (!cached) {
        try {
          if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
            next();
            return;
          }
          const raw = fs.readFileSync(fullPath);
          if (raw.length < 1024) {
            next();
            return;
          }
          cached = { data: zlib.gzipSync(raw, { level: 6 }), contentType: mime };
          if (staticGzipCache.size < 200) {
            staticGzipCache.set(fullPath, cached);
          }
        } catch {
          next();
          return;
        }
      }
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(cached.data.length));
      if (fullPath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
      res.status(200).end(req.method === 'HEAD' ? undefined : cached.data);
    });
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      }),
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      try {
        const origin = resolveSiteOrigin(req);
        const routeMeta = resolveSeoRouteByPath(req.path);
        const escAttr = (s: string) =>
          s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const canonical = escAttr(`${origin}${routeMeta.path}`);
        const ogImage = escAttr(`${origin}/og-image.jpg`);
        const pageTitle = escAttr(routeMeta.title);
        const pageDesc = escAttr(routeMeta.description);
        const pageKeys = escAttr(routeMeta.keywords);
        const html = fs
          .readFileSync(indexPath, 'utf8')
          .replace(/<title>[\s\S]*?<\/title>/i, `<title>${pageTitle}</title>`)
          .replace(
            /(<meta\s+name="description"\s+content=")[^"]*(")/i,
            `$1${pageDesc}$2`,
          )
          .replace(
            /(<meta\s+name="keywords"\s+content=")[^"]*(")/i,
            `$1${pageKeys}$2`,
          )
          .replace(
            /(<meta\s+property="og:title"\s+content=")[^"]*(")/i,
            `$1${pageTitle}$2`,
          )
          .replace(
            /(<meta\s+property="og:description"\s+content=")[^"]*(")/i,
            `$1${pageDesc}$2`,
          )
          .replace(
            /(<meta\s+name="twitter:title"\s+content=")[^"]*(")/i,
            `$1${pageTitle}$2`,
          )
          .replace(
            /(<meta\s+name="twitter:description"\s+content=")[^"]*(")/i,
            `$1${pageDesc}$2`,
          )
          .replace(
            /(<meta\s+property="og:image"\s+content=")\/og-image\.jpg(")/i,
            `$1${ogImage}$2`,
          )
          .replace(
            /(<meta\s+name="twitter:image"\s+content=")\/og-image\.jpg(")/i,
            `$1${ogImage}$2`,
          )
          .replace(/"url": "\/"/g, `"url": "${escAttr(origin)}/"`)
          .replace(/"\/#organization"/g, `"${escAttr(origin)}/#organization"`)
          .replace(/"\/#website"/g, `"${escAttr(origin)}/#website"`)
          .replace(/"\/favicon-192\.png"/g, `"${escAttr(origin)}/favicon-192.png"`)
          .replace(
            '</head>',
            `  <link rel="canonical" href="${canonical}" />\n    <meta property="og:url" content="${canonical}" />\n  </head>`,
          );
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(html);
      } catch {
        res.sendFile(indexPath);
      }
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`SnapThumb server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});

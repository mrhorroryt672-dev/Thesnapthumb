export const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'gaming.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

export function extractYouTubeVideoId(rawInput: string): string | null {
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput
    .trim()
    .replace(/^<+|>+$/g, '')
    .replace(/[),.;!?]+$/, '');
  if (!trimmed) return null;

  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YT_HOSTS.has(host)) {
    return null;
  }

  // Handle YouTube attribution links like youtube.com/attribution_link?u=/watch%3Fv%3D...
  if (parsed.pathname.startsWith('/attribution_link')) {
    const nestedU = parsed.searchParams.get('u');
    if (nestedU) {
      return extractYouTubeVideoId(`https://www.youtube.com${nestedU.startsWith('/') ? '' : '/'}${nestedU}`);
    }
  }

  let candidate = '';
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
  } else {
    const vParam = parsed.searchParams.get('v') || parsed.searchParams.get('vi');
    if (vParam) {
      candidate = vParam;
    } else {
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (
        segments.length >= 2 &&
        ['shorts', 'embed', 'live', 'v', 'vi', 'e'].includes(segments[0].toLowerCase())
      ) {
        candidate = segments[1];
      }
    }
  }

  return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
}

export function normalizeCanonicalYouTubeUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

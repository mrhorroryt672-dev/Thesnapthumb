const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

export function sanitizeSafeImageUrl(raw: string | null | undefined, fallback = ''): string {
  const val = typeof raw === 'string' ? raw.trim() : '';
  if (!val) return fallback;

  if (
    val.startsWith('/assets/') ||
    val.startsWith('/src/assets/') ||
    val.startsWith('/api/thumbnail/download?')
  ) {
    return val;
  }

  if (SAFE_DATA_IMAGE_RE.test(val) && val.length <= 2_000_000) {
    return val;
  }

  try {
    const parsed = new URL(val);
    if (
      parsed.protocol === 'https:' &&
      ['i.ytimg.com', 'img.youtube.com', 'lh3.googleusercontent.com'].includes(
        parsed.hostname.toLowerCase(),
      )
    ) {
      return parsed.toString();
    }
  } catch {
    // Reject invalid URLs
  }

  return fallback;
}

export function sanitizeSafeExternalHref(
  raw: string | null | undefined,
  fallback = 'https://www.youtube.com',
): string {
  const val = typeof raw === 'string' ? raw.trim() : '';
  if (!val) return fallback;

  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed or dangerous URLs such as javascript: or data:
  }

  return fallback;
}

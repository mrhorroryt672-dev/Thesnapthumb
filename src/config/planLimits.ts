export const FREE_PLAN_LIMITS = {
  planName: 'Free Plan',
  aiScansPerDay: 3, // Daily SnapThumb Bot AI messages per signed-in user
  arenaToolsPerDay: 5, // Daily SnapThumb Title Synergy Arena AI audits per signed-in user
  maxImageUploadBytes: 5 * 1024 * 1024, // 5 MB
  maxImageUploadMb: 5,
  maxImageDimension: 4096, // 4096 x 4096 px
  savedLibraryMaxBytes: 100 * 1024 * 1024, // 100 MB
  savedLibraryMaxMb: 100,
  bulkMaxBatch: 5,
  historyRetentionDays: 30,
} as const;

export function getNextUtcMidnightIso(now = new Date()): string {
  const next = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0),
  );
  return next.toISOString();
}

export function formatResetCountdown(resetAtIso: string | undefined): string {
  if (!resetAtIso) return 'Resets daily at 00:00 UTC';
  const target = new Date(resetAtIso).getTime();
  if (!Number.isFinite(target)) return 'Resets daily at 00:00 UTC';
  const diffMs = target - Date.now();
  if (diffMs <= 0) return 'Resetting shortly';
  const totalMinutes = Math.ceil(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `Resets in ${minutes}m`;
  if (minutes === 0) return `Resets in ${hours}h`;
  return `Resets in ${hours}h ${minutes}m`;
}

export function isWithinRetentionDays(
  isoDate: string,
  days: number = FREE_PLAN_LIMITS.historyRetentionDays,
): boolean {
  const ts = new Date(isoDate).getTime();
  if (!Number.isFinite(ts)) return false;
  return ts >= Date.now() - days * 24 * 60 * 60 * 1000;
}

export async function validateClientImageFile(
  file: File,
  options?: { allowSvg?: boolean },
): Promise<string | null> {
  const isImage =
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(file.name);
  if (!isImage) {
    return 'Please select a valid image file (PNG, JPG, WEBP, or GIF).';
  }
  if (!options?.allowSvg && (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name))) {
    return 'SVG files are not supported here. Please upload PNG, JPG, WEBP, or GIF.';
  }
  if (file.size > FREE_PLAN_LIMITS.maxImageUploadBytes) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return `Image is ${mb} MB. Free Plan supports up to ${FREE_PLAN_LIMITS.maxImageUploadMb} MB per image.`;
  }

  // Validate pixel dimensions in browser when decodable
  if (file.type !== 'image/svg+xml' && !/\.svg$/i.test(file.name)) {
    const objectUrl = URL.createObjectURL(file);
    try {
      const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = () => reject(new Error('invalid'));
        img.src = objectUrl;
      });
      if (
        dims.w > FREE_PLAN_LIMITS.maxImageDimension ||
        dims.h > FREE_PLAN_LIMITS.maxImageDimension
      ) {
        return `Image is ${dims.w}×${dims.h} px. Free Plan supports up to ${FREE_PLAN_LIMITS.maxImageDimension}×${FREE_PLAN_LIMITS.maxImageDimension} px.`;
      }
    } catch {
      return 'Could not read image dimensions. Please upload a valid PNG, JPG, WEBP, or GIF.';
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  return null;
}

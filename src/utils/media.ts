import type { ImageOutputFormat, ResizeFitMode } from '../types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, exp);
  return `${val >= 100 || exp === 0 ? Math.round(val) : val.toFixed(exp === 1 ? 1 : 2)} ${units[exp]}`;
}

export function formatPercentSaved(inputBytes: number, outputBytes: number): string {
  if (inputBytes <= 0) return '0%';
  const pct = ((inputBytes - outputBytes) / inputBytes) * 100;
  return `${pct >= 0 ? '-' : '+'}${Math.abs(pct).toFixed(1)}%`;
}

export function extensionForFormat(format: ImageOutputFormat): string {
  if (format === 'image/webp') return 'webp';
  if (format === 'image/png') return 'png';
  return 'jpg';
}

export function stripExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(0, idx) : filename;
}

export async function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image file.'));
    img.src = src;
  });
}

export async function fileToImageDimensions(
  file: File | Blob,
): Promise<{ width: number; height: number; objectUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      objectUrl,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export async function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: ImageOutputFormat,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Browser failed to encode image output.'));
          return;
        }
        resolve(blob);
      },
      format,
      format === 'image/png' ? undefined : quality,
    );
  });
}

export async function compressImageFile(
  file: File,
  options: {
    format: ImageOutputFormat;
    quality: number; // 0.05 to 1.0
    maxWidth?: number | null;
  },
): Promise<{
  blob: Blob;
  url: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
}> {
  const srcUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(srcUrl);
    const originalWidth = img.naturalWidth;
    const originalHeight = img.naturalHeight;

    let targetWidth = originalWidth;
    let targetHeight = originalHeight;
    if (options.maxWidth && options.maxWidth > 0 && originalWidth > options.maxWidth) {
      const ratio = options.maxWidth / originalWidth;
      targetWidth = Math.round(originalWidth * ratio);
      targetHeight = Math.round(originalHeight * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    if (options.format === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const blob = await canvasToBlob(canvas, options.format, options.quality);
    const url = URL.createObjectURL(blob);
    return {
      blob,
      url,
      width: targetWidth,
      height: targetHeight,
      originalWidth,
      originalHeight,
    };
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

export async function compressToTargetFileSize(
  file: File,
  options: {
    targetBytes: number;
    format: 'image/webp' | 'image/jpeg';
    allowDownscale: boolean;
  },
): Promise<{
  blob: Blob;
  url: string;
  width: number;
  height: number;
  qualityUsed: number;
  iterations: number;
  metTarget: boolean;
}> {
  const srcUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(srcUrl);
    let scale = 1;
    let iterations = 0;

    let bestBlob: Blob | null = null;
    let bestWidth = img.naturalWidth;
    let bestHeight = img.naturalHeight;
    let bestQuality = 0.85;

    const renderAt = async (currentScale: number, q: number) => {
      const w = Math.max(16, Math.round(img.naturalWidth * currentScale));
      const h = Math.max(16, Math.round(img.naturalHeight * currentScale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');
      if (options.format === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      const blob = await canvasToBlob(canvas, options.format, q);
      return { blob, w, h };
    };

    const maxScalePasses = options.allowDownscale ? 5 : 1;

    for (let pass = 0; pass < maxScalePasses; pass++) {
      let low = 0.08;
      let high = 0.98;
      let passMatched: { blob: Blob; w: number; h: number; q: number } | null = null;

      for (let step = 0; step < 7; step++) {
        iterations++;
        const mid = (low + high) / 2;
        const attempt = await renderAt(scale, mid);

        if (
          !bestBlob ||
          (attempt.blob.size <= options.targetBytes && bestBlob.size > options.targetBytes) ||
          (attempt.blob.size <= options.targetBytes &&
            bestBlob.size <= options.targetBytes &&
            attempt.blob.size > bestBlob.size) ||
          (attempt.blob.size > options.targetBytes && attempt.blob.size < bestBlob.size)
        ) {
          bestBlob = attempt.blob;
          bestWidth = attempt.w;
          bestHeight = attempt.h;
          bestQuality = mid;
        }

        if (attempt.blob.size <= options.targetBytes) {
          passMatched = { ...attempt, q: mid };
          low = mid;
        } else {
          high = mid;
        }
      }

      if (passMatched) {
        bestBlob = passMatched.blob;
        bestWidth = passMatched.w;
        bestHeight = passMatched.h;
        bestQuality = passMatched.q;
        break;
      }

      scale *= 0.78;
    }

    if (!bestBlob) {
      throw new Error('Could not process image.');
    }

    return {
      blob: bestBlob,
      url: URL.createObjectURL(bestBlob),
      width: bestWidth,
      height: bestHeight,
      qualityUsed: Math.round(bestQuality * 100),
      iterations,
      metTarget: bestBlob.size <= options.targetBytes,
    };
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

export async function resizeImageFile(
  file: File,
  options: {
    width: number;
    height: number;
    fit: ResizeFitMode;
    format: ImageOutputFormat;
    quality: number;
    backgroundColor: string;
    rotation?: 0 | 90 | 180 | 270;
    flipHorizontal?: boolean;
  },
): Promise<{
  blob: Blob;
  url: string;
  width: number;
  height: number;
}> {
  const srcUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(srcUrl);
    const targetW = Math.max(1, Math.min(8192, Math.round(options.width)));
    const targetH = Math.max(1, Math.min(8192, Math.round(options.height)));
    const rotation = options.rotation ?? 0;
    const swap = rotation === 90 || rotation === 270;

    // Pre-transform source onto an intermediate canvas if rotated or flipped
    let drawSource: CanvasImageSource = img;
    let srcW = img.naturalWidth;
    let srcH = img.naturalHeight;

    if (rotation !== 0 || options.flipHorizontal) {
      const tempW = swap ? img.naturalHeight : img.naturalWidth;
      const tempH = swap ? img.naturalWidth : img.naturalHeight;
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = tempW;
      tempCanvas.height = tempH;
      const tCtx = tempCanvas.getContext('2d');
      if (tCtx) {
        tCtx.translate(tempW / 2, tempH / 2);
        if (rotation !== 0) tCtx.rotate((rotation * Math.PI) / 180);
        if (options.flipHorizontal) tCtx.scale(-1, 1);
        tCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
        drawSource = tempCanvas;
        srcW = tempW;
        srcH = tempH;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (options.fit === 'contain' || options.format === 'image/jpeg') {
      ctx.fillStyle = options.backgroundColor || '#0F172A';
      ctx.fillRect(0, 0, targetW, targetH);
    }

    if (options.fit === 'stretch') {
      ctx.drawImage(drawSource, 0, 0, targetW, targetH);
    } else if (options.fit === 'contain') {
      const scale = Math.min(targetW / srcW, targetH / srcH);
      const drawW = srcW * scale;
      const drawH = srcH * scale;
      const dx = (targetW - drawW) / 2;
      const dy = (targetH - drawH) / 2;
      ctx.drawImage(drawSource, dx, dy, drawW, drawH);
    } else {
      const scale = Math.max(targetW / srcW, targetH / srcH);
      const drawW = srcW * scale;
      const drawH = srcH * scale;
      const dx = (targetW - drawW) / 2;
      const dy = (targetH - drawH) / 2;
      ctx.drawImage(drawSource, dx, dy, drawW, drawH);
    }

    const blob = await canvasToBlob(canvas, options.format, options.quality);
    return {
      blob,
      url: URL.createObjectURL(blob),
      width: targetW,
      height: targetH,
    };
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

export async function fetchLocalAssetAsFile(url: string, filename: string): Promise<File> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Unable to load sample asset.');
  const blob = await res.blob();
  return new File([blob], filename, { type: blob.type || 'image/jpeg' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const safeName = filename.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 140) || 'snapthumb-file';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 4000);
}

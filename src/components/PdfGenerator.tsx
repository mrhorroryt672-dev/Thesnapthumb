import { useEffect, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  FileText,
  ImagePlus,
  LayoutGrid,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  Type,
} from 'lucide-react';
import { validateClientImageFile } from '../config/planLimits';
import { formatBytes } from '../utils/media';

interface PdfGeneratorProps {
  onRecordActivity: (payload: {
    toolName: string;
    summary: string;
    inputBytes: number;
    outputBytes: number;
    itemCount: number;
  }) => void;
}

interface PdfImageEntry {
  id: string;
  file: File;
  url: string;
  caption: string;
  rotation: 0 | 90 | 180 | 270;
}

type PdfStylePreset = 'teal' | 'slate' | 'royal' | 'minimal';
type PdfImageLayout = 'flow' | 'one-per-page' | 'two-up';
type PdfFontScale = 'compact' | 'standard' | 'large';

const PDF_TEMPLATES: Array<{ label: string; title: string; body: string }> = [
  {
    label: 'Creator Brief',
    title: 'Creator Project Brief',
    body: `# Overview\nWrite your notes, script outline, or report here.\n\n## Key Deliverables\n- Supports # H1, ## H2, ### H3 headings\n- Supports - bullet lists & 1. numbered steps\n- Supports > callout quotes, --- dividers & ---page--- breaks\n\n> Tip: Switch Image Layout to "1 Per Page" or "2-Up Grid" for instant Photo-to-PDF albums!`,
  },
  {
    label: 'Photo Album',
    title: 'Visual Lookbook & Screenshots',
    body: `# Photo Collection\nCurated visual snapshots exported cleanly without watermarks.`,
  },
  {
    label: 'Study Notes',
    title: 'Chapter Summary & Action Plan',
    body: `# Core Concepts\n1. Main takeaway from lecture or tutorial\n2. Supporting examples and formulas\n\n---\n\n## Practice Checklist\n- Review flashcards\n- Complete summary sheet`,
  },
];

function sanitizeLatinPunctuation(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, '--')
    .replace(/\u2013/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ');
}

function needsCanvasTextFallback(line: string): boolean {
  return /[^\u0000-\u00ff]/.test(sanitizeLatinPunctuation(line));
}

function renderUnicodeLineToDataUrl(
  text: string,
  options: {
    widthMm: number;
    fontSizePt: number;
    bold?: boolean;
    italic?: boolean;
    colorRgb: [number, number, number];
  },
): { dataUrl: string; widthMm: number; heightMm: number } {
  const pxPerMm = 7.5; // ~190 DPI crisp text rendering
  const maxWidthPx = Math.max(200, Math.round(options.widthMm * pxPerMm));
  const fontSizePx = Math.round(options.fontSizePt * (pxPerMm * 0.352778) * 1.15);
  const lineHeightPx = Math.round(fontSizePx * 1.38);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: '', widthMm: options.widthMm, heightMm: options.fontSizePt * 0.48 };
  }

  const fontStyle = `${options.italic ? 'italic ' : ''}${options.bold ? '700 ' : '500 '}${fontSizePx}px "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
  ctx.font = fontStyle;

  // Word-wrap manually inside maxWidthPx
  const words = text.split(/(\s+)/);
  const wrappedLines: string[] = [];
  let current = '';
  for (const token of words) {
    const test = current + token;
    if (ctx.measureText(test).width > maxWidthPx && current.trim().length > 0) {
      wrappedLines.push(current.trimEnd());
      current = token.trimStart();
    } else {
      current = test;
    }
  }
  if (current.trim().length > 0) wrappedLines.push(current.trimEnd());
  if (wrappedLines.length === 0) wrappedLines.push(' ');

  canvas.width = maxWidthPx;
  canvas.height = Math.max(lineHeightPx, wrappedLines.length * lineHeightPx + 4);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = fontStyle;
  ctx.textBaseline = 'top';
  ctx.fillStyle = `rgb(${options.colorRgb[0]}, ${options.colorRgb[1]}, ${options.colorRgb[2]})`;

  wrappedLines.forEach((line, idx) => {
    ctx.fillText(line, 0, idx * lineHeightPx + 2);
  });

  return {
    dataUrl: canvas.toDataURL('image/png'),
    widthMm: options.widthMm,
    heightMm: canvas.height / pxPerMm,
  };
}

async function loadImageAsJpegDataUrl(
  file: File,
  rotation: 0 | 90 | 180 | 270,
  jpegQuality: number,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to read image: ${file.name}`));
      el.src = objectUrl;
    });

    const maxEdge = 1850;
    const natW = img.naturalWidth || 800;
    const natH = img.naturalHeight || 600;
    const scale = Math.min(1, maxEdge / Math.max(natW, natH));
    const baseW = Math.max(1, Math.round(natW * scale));
    const baseH = Math.max(1, Math.round(natH * scale));

    const swap = rotation === 90 || rotation === 270;
    const outW = swap ? baseH : baseW;
    const outH = swap ? baseW : baseH;

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);
    ctx.restore();

    return {
      dataUrl: canvas.toDataURL('image/jpeg', jpegQuality),
      width: outW,
      height: outH,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function PdfGenerator({ onRecordActivity }: PdfGeneratorProps) {
  const [title, setTitle] = useState('Creator Project Brief');
  const [author, setAuthor] = useState('');
  const [filenameInput, setFilenameInput] = useState('');
  const [footerNote, setFooterNote] = useState('');
  const [textBody, setTextBody] = useState(PDF_TEMPLATES[0].body);
  const [images, setImages] = useState<PdfImageEntry[]>([]);
  const [pageSize, setPageSize] = useState<'a4' | 'letter'>('a4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [stylePreset, setStylePreset] = useState<PdfStylePreset>('teal');
  const [imageLayout, setImageLayout] = useState<PdfImageLayout>('flow');
  const [fontScale, setFontScale] = useState<PdfFontScale>('standard');
  const [imageQuality, setImageQuality] = useState<number>(88);
  const [includePageNumbers, setIncludePageNumbers] = useState(true);
  const [includePageBorder, setIncludePageBorder] = useState(false);
  const [includeImageFrame, setIncludeImageFrame] = useState(true);
  const [imagesOnlyMode, setImagesOnlyMode] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [draggingImages, setDraggingImages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastPdfInfo, setLastPdfInfo] = useState<{
    filename: string;
    sizeBytes: number;
    pages: number;
  } | null>(null);

  const imagesRef = useRef<PdfImageEntry[]>([]);
  imagesRef.current = images;

  useEffect(() => {
    return () => {
      imagesRef.current.forEach((img) => URL.revokeObjectURL(img.url));
    };
  }, []);

  const handleAddImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    const additions: PdfImageEntry[] = [];
    let firstError: string | null = null;
    for (const file of Array.from(files)) {
      const err = await validateClientImageFile(file);
      if (err) {
        if (!firstError) firstError = `${file.name}: ${err}`;
        continue;
      }
      additions.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        url: URL.createObjectURL(file),
        caption: '',
        rotation: 0,
      });
    }
    if (firstError) {
      setError(firstError);
    }
    if (additions.length === 0) return;
    setImages((prev) => [...prev, ...additions]);
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((i) => i.id !== id);
    });
  };

  const rotateImage = (id: string) => {
    setImages((prev) =>
      prev.map((img) =>
        img.id === id
          ? { ...img, rotation: (((img.rotation + 90) % 360) as 0 | 90 | 180 | 270) }
          : img,
      ),
    );
  };

  const moveImage = (index: number, delta: -1 | 1) => {
    setImages((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const updateCaption = (id: string, caption: string) => {
    setImages((prev) => prev.map((img) => (img.id === id ? { ...img, caption } : img)));
  };

  const handleGeneratePdf = async () => {
    const cleanTitle = title.trim();
    const cleanBody = imagesOnlyMode ? '' : textBody.trim();
    if (!cleanTitle && !cleanBody && images.length === 0) {
      setError('Add a title, text content, or at least one image before exporting.');
      return;
    }
    if (imagesOnlyMode && images.length === 0) {
      setError('Photo Album mode needs at least one image. Upload photos or switch back to Text + Images.');
      return;
    }

    setGenerating(true);
    setError(null);

    try {
      const doc = new jsPDF({
        orientation,
        unit: 'mm',
        format: pageSize,
      });

      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margin = 15;
      const contentW = pageW - margin * 2;
      const bottomLimit = pageH - 18;

      const accentColor: [number, number, number] =
        stylePreset === 'teal'
          ? [13, 130, 128]
          : stylePreset === 'royal'
            ? [29, 78, 216]
            : stylePreset === 'slate'
              ? [30, 41, 59]
              : [71, 85, 105];

      const bodySize = fontScale === 'compact' ? 9.8 : fontScale === 'large' ? 12.2 : 11;
      const lineStep = fontScale === 'compact' ? 4.8 : fontScale === 'large' ? 6.1 : 5.4;

      let cursorY = 16;

      const ensureRoom = (neededMm: number) => {
        if (cursorY + neededMm > bottomLimit) {
          doc.addPage();
          cursorY = 16;
        }
      };

      const drawTextSafe = (
        rawText: string,
        x: number,
        widthMm: number,
        opts: {
          fontSize: number;
          lineH: number;
          bold?: boolean;
          italic?: boolean;
          color: [number, number, number];
        },
      ) => {
        const text = sanitizeLatinPunctuation(rawText);
        if (needsCanvasTextFallback(text)) {
          const rendered = renderUnicodeLineToDataUrl(rawText, {
            widthMm,
            fontSizePt: opts.fontSize,
            bold: opts.bold,
            italic: opts.italic,
            colorRgb: opts.color,
          });
          if (rendered.dataUrl) {
            ensureRoom(rendered.heightMm + 1);
            doc.addImage(rendered.dataUrl, 'PNG', x, cursorY - 3.5, rendered.widthMm, rendered.heightMm);
            cursorY += rendered.heightMm + 1.5;
            return;
          }
        }

        doc.setFont('helvetica', opts.bold ? 'bold' : opts.italic ? 'italic' : 'normal');
        doc.setFontSize(opts.fontSize);
        doc.setTextColor(...opts.color);
        const wrapped = doc.splitTextToSize(text, widthMm) as string[];
        for (const wLine of wrapped) {
          ensureRoom(opts.lineH + 1);
          doc.text(wLine, x, cursorY);
          cursorY += opts.lineH;
        }
      };

      // Top Header (Skip heavy banner in Images-Only mode unless user provided a title)
      if (!imagesOnlyMode || cleanTitle) {
        const safeTitle = sanitizeLatinPunctuation(cleanTitle || 'Document');
        const metaParts = [
          author.trim() ? `By ${sanitizeLatinPunctuation(author.trim())}` : '',
          new Date().toLocaleDateString(),
        ].filter(Boolean);
        const metaLine = metaParts.join('  •  ');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(17);
        const titleLines = doc.splitTextToSize(safeTitle, contentW) as string[];
        const titleBlockH = titleLines.length * 6.8;

        if (stylePreset !== 'minimal') {
          const headerH = Math.max(26, 13 + titleBlockH + (metaLine ? 7 : 2));
          doc.setFillColor(...accentColor);
          doc.rect(0, 0, pageW, headerH, 'F');

          if (needsCanvasTextFallback(cleanTitle)) {
            const renderedTitle = renderUnicodeLineToDataUrl(cleanTitle, {
              widthMm: contentW,
              fontSizePt: 17,
              bold: true,
              colorRgb: [255, 255, 255],
            });
            if (renderedTitle.dataUrl) {
              doc.addImage(
                renderedTitle.dataUrl,
                'PNG',
                margin,
                8,
                renderedTitle.widthMm,
                renderedTitle.heightMm,
              );
            }
          } else {
            doc.setTextColor(255, 255, 255);
            doc.text(titleLines, margin, 13);
          }

          if (metaLine) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9.5);
            doc.setTextColor(226, 232, 240);
            doc.text(metaLine, margin, 13 + titleBlockH + 1);
          }
          cursorY = headerH + 9;
        } else {
          doc.setTextColor(15, 23, 42);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(19);
          doc.text(titleLines, margin, cursorY);
          cursorY += titleBlockH + 1;
          if (metaLine) {
            doc.setTextColor(100, 116, 139);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9.5);
            doc.text(metaLine, margin, cursorY);
            cursorY += 4.5;
          }
          doc.setDrawColor(203, 213, 225);
          doc.line(margin, cursorY, pageW - margin, cursorY);
          cursorY += 8;
        }
      }

      // Render structured body content cleanly line-by-line (never clips long paragraphs)
      if (cleanBody) {
        const lines = cleanBody.split(/\r?\n/);
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) {
            cursorY += 3.5;
            continue;
          }

          if (line === '---page---') {
            doc.addPage();
            cursorY = 16;
            continue;
          }

          if (/^---+$/.test(line)) {
            ensureRoom(7);
            doc.setDrawColor(203, 213, 225);
            doc.line(margin, cursorY, pageW - margin, cursorY);
            cursorY += 6;
            continue;
          }

          if (line.startsWith('### ')) {
            cursorY += 1.5;
            drawTextSafe(line.slice(4).trim(), margin, contentW, {
              fontSize: bodySize + 1,
              lineH: lineStep + 0.6,
              bold: true,
              color: [30, 41, 59],
            });
            cursorY += 1;
          } else if (line.startsWith('## ')) {
            cursorY += 2;
            drawTextSafe(line.slice(3).trim(), margin, contentW, {
              fontSize: bodySize + 2.2,
              lineH: lineStep + 1,
              bold: true,
              color: accentColor,
            });
            cursorY += 1.5;
          } else if (line.startsWith('# ')) {
            cursorY += 2.5;
            drawTextSafe(line.slice(2).trim(), margin, contentW, {
              fontSize: bodySize + 3.5,
              lineH: lineStep + 1.4,
              bold: true,
              color: accentColor,
            });
            cursorY += 2;
          } else if (line.startsWith('> ')) {
            const quoteText = line.slice(2).trim();
            ensureRoom(10);
            const startY = cursorY - 3;
            doc.setFillColor(241, 245, 249);
            doc.setDrawColor(...accentColor);
            const approxLines = Math.max(
              1,
              (doc.splitTextToSize(sanitizeLatinPunctuation(quoteText), contentW - 10) as string[]).length,
            );
            const boxH = approxLines * lineStep + 4;
            ensureRoom(boxH + 3);
            doc.rect(margin, startY, contentW, boxH, 'F');
            doc.setFillColor(...accentColor);
            doc.rect(margin, startY, 1.5, boxH, 'F');
            cursorY += 1;
            drawTextSafe(quoteText, margin + 5, contentW - 10, {
              fontSize: bodySize - 0.3,
              lineH: lineStep,
              italic: true,
              color: [51, 65, 85],
            });
            cursorY += 3;
          } else if (/^[-*]\s+/.test(line)) {
            const bulletText = line.replace(/^[-*]\s+/, '').trim();
            ensureRoom(lineStep + 2);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(bodySize);
            doc.setTextColor(...accentColor);
            doc.text('•', margin + 1.5, cursorY);
            drawTextSafe(bulletText, margin + 6, contentW - 6, {
              fontSize: bodySize,
              lineH: lineStep,
              color: [30, 41, 59],
            });
            cursorY += 1.2;
          } else if (/^\d+\.\s+/.test(line)) {
            const match = line.match(/^(\d+\.)\s+(.*)$/);
            if (match) {
              ensureRoom(lineStep + 2);
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(bodySize);
              doc.setTextColor(...accentColor);
              doc.text(match[1], margin + 0.5, cursorY);
              drawTextSafe(match[2].trim(), margin + 8, contentW - 8, {
                fontSize: bodySize,
                lineH: lineStep,
                color: [30, 41, 59],
              });
              cursorY += 1.2;
            }
          } else {
            drawTextSafe(line, margin, contentW, {
              fontSize: bodySize,
              lineH: lineStep,
              color: [30, 41, 59],
            });
            cursorY += 2;
          }
        }
        cursorY += 4;
      }

      // Render images according to selected Image Layout Mode
      if (images.length > 0) {
        const qualityVal = Math.max(0.4, Math.min(0.98, imageQuality / 100));

        if (imageLayout === 'two-up') {
          const colGap = 6;
          const colW = (contentW - colGap) / 2;
          const maxCellImgH = (pageH - margin * 2) * 0.42;

          for (let i = 0; i < images.length; i += 2) {
            const pair = images.slice(i, i + 2);
            const loadedPair = await Promise.all(
              pair.map((p) => loadImageAsJpegDataUrl(p.file, p.rotation, qualityVal)),
            );
            const rowImgsH = Math.max(
              ...loadedPair.map((ld) => {
                const h = colW / (ld.width / ld.height);
                return Math.min(maxCellImgH, h);
              }),
            );
            const hasCap = pair.some((p) => p.caption.trim());
            ensureRoom(rowImgsH + (hasCap ? 12 : 6));

            pair.forEach((entry, colIdx) => {
              const ld = loadedPair[colIdx];
              const aspect = ld.width / ld.height;
              let drawW = colW;
              let drawH = drawW / aspect;
              if (drawH > rowImgsH) {
                drawH = rowImgsH;
                drawW = drawH * aspect;
              }
              const boxX = margin + colIdx * (colW + colGap);
              const imgX = boxX + (colW - drawW) / 2;
              const imgY = cursorY + (rowImgsH - drawH) / 2;

              if (includeImageFrame) {
                doc.setDrawColor(215, 223, 232);
                doc.rect(imgX - 0.5, imgY - 0.5, drawW + 1, drawH + 1);
              }
              doc.addImage(ld.dataUrl, 'JPEG', imgX, imgY, drawW, drawH, undefined, 'FAST');

              if (entry.caption.trim()) {
                doc.setFont('helvetica', 'italic');
                doc.setFontSize(8.8);
                doc.setTextColor(100, 116, 139);
                doc.text(
                  sanitizeLatinPunctuation(entry.caption.trim()),
                  boxX + colW / 2,
                  cursorY + rowImgsH + 4.5,
                  { align: 'center', maxWidth: colW },
                );
              }
            });

            cursorY += rowImgsH + (hasCap ? 12 : 7);
          }
        } else {
          for (let i = 0; i < images.length; i++) {
            const entry = images[i];
            if (imageLayout === 'one-per-page' && (i > 0 || cleanBody || cursorY > 52)) {
              doc.addPage();
              cursorY = 16;
            }

            const loaded = await loadImageAsJpegDataUrl(entry.file, entry.rotation, qualityVal);
            const captionReserve = entry.caption.trim() ? 12 : 4;
            const maxImgH = pageH - margin * 2 - captionReserve - 4;
            const aspect = loaded.width / loaded.height;

            let drawW = contentW;
            let drawH = drawW / aspect;
            if (drawH > maxImgH) {
              drawH = maxImgH;
              drawW = drawH * aspect;
            }

            if (imageLayout === 'flow') {
              ensureRoom(drawH + captionReserve);
            }

            const x = margin + (contentW - drawW) / 2;
            const y =
              imageLayout === 'one-per-page'
                ? Math.max(cursorY, (pageH - drawH - captionReserve) / 2)
                : cursorY;

            if (includeImageFrame) {
              doc.setDrawColor(215, 223, 232);
              doc.rect(x - 0.5, y - 0.5, drawW + 1, drawH + 1);
            }
            doc.addImage(loaded.dataUrl, 'JPEG', x, y, drawW, drawH, undefined, 'FAST');
            cursorY = y + drawH + 3;

            if (entry.caption.trim()) {
              doc.setFont('helvetica', 'italic');
              doc.setFontSize(9.5);
              doc.setTextColor(100, 116, 139);
              doc.text(sanitizeLatinPunctuation(entry.caption.trim()), pageW / 2, cursorY + 2.5, {
                align: 'center',
                maxWidth: contentW,
              });
              cursorY += 9;
            } else {
              cursorY += 4;
            }
          }
        }
      }

      // Page Borders, Custom Footer Note, and Crisp Page Numbers
      const totalPages = doc.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        if (includePageBorder) {
          doc.setDrawColor(203, 213, 225);
          doc.setLineWidth(0.35);
          doc.rect(8, 8, pageW - 16, pageH - 16);
        }
        if (includePageNumbers || footerNote.trim()) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.8);
          doc.setTextColor(110, 122, 138);
          const leftFooter = sanitizeLatinPunctuation(footerNote.trim() || cleanTitle);
          if (leftFooter) {
            doc.text(leftFooter, margin, pageH - 8, { maxWidth: contentW * 0.65 });
          }
          if (includePageNumbers) {
            doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 8, {
              align: 'right',
            });
          }
        }
      }

      const rawFileBase = filenameInput.trim() || cleanTitle || 'snapthumb-document';
      const safeSlug = rawFileBase
        .toLowerCase()
        .replace(/\.pdf$/i, '')
        .replace(/[^a-z0-9-_]+/g, '-')
        .replace(/(^-|-$)/g, '');
      const filename = `${safeSlug || 'snapthumb-document'}.pdf`;

      const pdfBlob = doc.output('blob');
      doc.save(filename);

      const inputBytes = images.reduce((acc, item) => acc + item.file.size, 0) + cleanBody.length;
      setLastPdfInfo({
        filename,
        sizeBytes: pdfBlob.size,
        pages: totalPages,
      });

      onRecordActivity({
        toolName: 'pdf_generator',
        summary: `Exported ${filename} (${totalPages} page${totalPages > 1 ? 's' : ''}, ${images.length} image${images.length !== 1 ? 's' : ''})`,
        inputBytes,
        outputBytes: pdfBlob.size,
        itemCount: Math.max(1, images.length),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate PDF.');
    } finally {
      setGenerating(false);
    }
  };

  const accentHex =
    stylePreset === 'teal'
      ? '#0d8280'
      : stylePreset === 'royal'
        ? '#1d4ed8'
        : stylePreset === 'slate'
          ? '#1e293b'
          : '#475569';

  return (
    <div className="snap-card p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)] shrink-0">
            <FileText className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[var(--text)]">
              Image &amp; Text to Professional PDF
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Live page preview, Unicode &amp; emoji support, 2-up grids, image rotation &amp; zero watermarks
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
            <button
              type="button"
              onClick={() => setImagesOnlyMode(false)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                !imagesOnlyMode
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              Text + Images
            </button>
            <button
              type="button"
              onClick={() => setImagesOnlyMode(true)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                imagesOnlyMode
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              Photo Album Only
            </button>
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={() => void handleGeneratePdf()}
            className="snap-primary-btn px-5 py-2 text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 min-h-[38px]"
          >
            <Download className="h-3.5 w-3.5" />
            {generating ? 'Building PDF...' : 'Generate & Download PDF'}
          </button>
        </div>
      </div>

      {/* Document Settings Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label htmlFor="pdf-doc-title" className="block text-xs font-bold text-[var(--muted)] mb-1">
            Document Title
          </label>
          <input
            id="pdf-doc-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Document Title"
            className="snap-input w-full px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label htmlFor="pdf-doc-author" className="block text-xs font-bold text-[var(--muted)] mb-1">
            Author (optional)
          </label>
          <input
            id="pdf-doc-author"
            type="text"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="Your Name"
            className="snap-input w-full px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label htmlFor="pdf-page-size" className="block text-xs font-bold text-[var(--muted)] mb-1">
            Page Format
          </label>
          <select
            id="pdf-page-size"
            value={`${pageSize}-${orientation}`}
            onChange={(e) => {
              const [sz, orient] = e.target.value.split('-') as [
                'a4' | 'letter',
                'portrait' | 'landscape',
              ];
              setPageSize(sz);
              setOrientation(orient);
            }}
            className="snap-input w-full px-3 py-2 text-xs"
          >
            <option value="a4-portrait">A4 Portrait</option>
            <option value="a4-landscape">A4 Landscape</option>
            <option value="letter-portrait">Letter Portrait</option>
            <option value="letter-landscape">Letter Landscape</option>
          </select>
        </div>
        <div>
          <label htmlFor="pdf-style-preset" className="block text-xs font-bold text-[var(--muted)] mb-1">
            Header Theme
          </label>
          <select
            id="pdf-style-preset"
            value={stylePreset}
            onChange={(e) => setStylePreset(e.target.value as PdfStylePreset)}
            className="snap-input w-full px-3 py-2 text-xs"
          >
            <option value="teal">Teal Studio Header</option>
            <option value="royal">Royal Blue Header</option>
            <option value="slate">Executive Slate Header</option>
            <option value="minimal">Minimal Clean Rule</option>
          </select>
        </div>
        <div>
          <label htmlFor="pdf-img-layout" className="block text-xs font-bold text-[var(--muted)] mb-1">
            Image Layout
          </label>
          <select
            id="pdf-img-layout"
            value={imageLayout}
            onChange={(e) => setImageLayout(e.target.value as PdfImageLayout)}
            className="snap-input w-full px-3 py-2 text-xs"
          >
            <option value="flow">Flow After Text</option>
            <option value="one-per-page">1 Image Per Page</option>
            <option value="two-up">2-Up Photo Grid</option>
          </select>
        </div>
      </div>

      {/* Main Editor + Images + Live Miniature Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left/Center: Editor & Images */}
        <div className="xl:col-span-8 space-y-5">
          {!imagesOnlyMode && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="pdf-text-body"
                  className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--text)]"
                >
                  <Type className="h-3.5 w-3.5 text-[var(--accent2)]" />
                  Document Content
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {PDF_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => {
                        setTitle(tpl.title);
                        setTextBody(tpl.body);
                      }}
                      className="rounded-lg border border-[var(--line)] bg-[var(--panel2)] px-2.5 py-1 text-[11px] font-bold text-[var(--text)] hover:border-[var(--accent-border)] hover:text-[var(--accent2)] cursor-pointer"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Formatting Toolbar */}
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px]">
                {[
                  { label: '+ H1', insert: '\n\n# Section Title\n' },
                  { label: '+ H2', insert: '\n\n## Subsection\n' },
                  { label: '+ Bullet', insert: '\n- Bullet point' },
                  { label: '+ Numbered', insert: '\n1. Step item' },
                  { label: '+ Quote', insert: '\n> Important highlight' },
                  { label: '+ Divider', insert: '\n---\n' },
                  { label: '+ Page Break', insert: '\n---page---\n' },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() =>
                      setTextBody((prev) => `${prev.trimEnd()}${btn.insert}`)
                    }
                    className="rounded-md px-2 py-1 font-bold text-[var(--accent2)] hover:bg-[var(--accent-soft)] cursor-pointer"
                  >
                    {btn.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setTextBody('')}
                  className="ml-auto rounded-md px-2 py-1 font-bold text-[var(--muted)] hover:text-rose-500 cursor-pointer"
                >
                  Clear
                </button>
              </div>

              <textarea
                id="pdf-text-body"
                rows={8}
                value={textBody}
                onChange={(e) => setTextBody(e.target.value)}
                placeholder="Type or paste notes in any language or emoji (# Heading, ## Subheading, - Bullet, 1. Step, > Quote, ---page---)..."
                className="snap-input w-full p-3.5 text-xs leading-relaxed"
              />
            </div>
          )}

          {/* Images Dropzone & Reorder List */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--text)]">
                <LayoutGrid className="h-3.5 w-3.5 text-[var(--accent2)]" />
                Images ({images.length})
              </span>
              <div className="flex items-center gap-2">
                {images.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      images.forEach((img) => URL.revokeObjectURL(img.url));
                      setImages([]);
                    }}
                    className="text-xs font-bold text-[var(--muted)] hover:text-rose-500 cursor-pointer"
                  >
                    Clear Images
                  </button>
                )}
                <label className="snap-secondary-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
                  <ImagePlus className="h-3.5 w-3.5 text-[var(--accent2)]" />
                  Add Photos
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    onChange={(e) => {
                      void handleAddImages(e.target.files);
                      e.target.value = '';
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            {images.length === 0 ? (
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDraggingImages(true);
                }}
                onDragLeave={() => setDraggingImages(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDraggingImages(false);
                  void handleAddImages(e.dataTransfer.files);
                }}
                className={`flex min-h-[168px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
                  draggingImages
                    ? 'border-[var(--accent2)] bg-[var(--accent-soft)]'
                    : 'border-[var(--line)] bg-[var(--panel2)] hover:border-[var(--accent2)]'
                }`}
              >
                <ImagePlus className="h-7 w-7 text-[var(--accent2)]" />
                <span className="text-xs font-extrabold text-[var(--text)]">
                  Drop or click to add photos, receipts, or thumbnails
                </span>
                <span className="text-[11px] text-[var(--muted)]">
                  PNG, JPG, WEBP, GIF · Rotate, caption &amp; reorder cleanly
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  onChange={(e) => {
                    void handleAddImages(e.target.files);
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
              </label>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDraggingImages(true);
                }}
                onDragLeave={() => setDraggingImages(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDraggingImages(false);
                  void handleAddImages(e.dataTransfer.files);
                }}
                className={`max-h-[280px] overflow-y-auto space-y-2 rounded-xl border p-2 ${
                  draggingImages ? 'border-[var(--accent2)] bg-[var(--accent-soft)]' : 'border-[var(--line)] bg-[var(--bg-elevated)]'
                }`}
              >
                {images.map((item, idx) => (
                  <div
                    key={item.id}
                    className="snap-card-inner p-2.5 flex items-center gap-3"
                  >
                    <div className="h-14 w-20 rounded-lg border border-[var(--line)] bg-black/40 overflow-hidden grid place-items-center shrink-0">
                      <img
                        src={item.url}
                        alt={item.file.name}
                        style={{ transform: `rotate(${item.rotation}deg)` }}
                        className="max-h-full max-w-full object-contain transition-transform"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[var(--text)] truncate">
                          {idx + 1}. {item.file.name}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--muted)] shrink-0">
                          {item.rotation}°
                        </span>
                      </div>
                      <input
                        type="text"
                        value={item.caption}
                        onChange={(e) => updateCaption(item.id, e.target.value)}
                        placeholder="Optional caption below image..."
                        className="snap-input w-full px-2.5 py-1 text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => rotateImage(item.id)}
                        title="Rotate 90°"
                        aria-label="Rotate image 90 degrees"
                        className="snap-secondary-btn p-1.5 cursor-pointer"
                      >
                        <RotateCw className="h-3.5 w-3.5 text-[var(--accent2)]" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveImage(idx, -1)}
                        aria-label="Move image up"
                        className="snap-secondary-btn p-1.5 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === images.length - 1}
                        onClick={() => moveImage(idx, 1)}
                        aria-label="Move image down"
                        className="snap-secondary-btn p-1.5 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeImage(item.id)}
                        aria-label="Remove image"
                        className="snap-secondary-btn p-1.5 text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Fine Export Options */}
          <div className="snap-card-inner p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--text)]">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent2)]" />
              Export &amp; Typography Tuning
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="pdf-filename" className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  Custom Filename
                </label>
                <input
                  id="pdf-filename"
                  type="text"
                  value={filenameInput}
                  onChange={(e) => setFilenameInput(e.target.value)}
                  placeholder="auto-from-title.pdf"
                  className="snap-input w-full px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label htmlFor="pdf-footer-note" className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  Footer Label (optional)
                </label>
                <input
                  id="pdf-footer-note"
                  type="text"
                  value={footerNote}
                  onChange={(e) => setFooterNote(e.target.value)}
                  placeholder="Confidential / Channel Name"
                  className="snap-input w-full px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label htmlFor="pdf-font-scale" className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  Font Scale &amp; Image Quality ({imageQuality}%)
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="pdf-font-scale"
                    value={fontScale}
                    onChange={(e) => setFontScale(e.target.value as PdfFontScale)}
                    className="snap-input px-2 py-1.5 text-xs"
                  >
                    <option value="compact">Compact</option>
                    <option value="standard">Standard</option>
                    <option value="large">Large</option>
                  </select>
                  <input
                    type="range"
                    min={50}
                    max={98}
                    value={imageQuality}
                    onChange={(e) => setImageQuality(Number(e.target.value))}
                    aria-label="PDF JPEG compression quality"
                    className="w-full accent-[#149e99] cursor-pointer"
                  />
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              <label className="inline-flex items-center gap-2 text-[var(--text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePageNumbers}
                  onChange={(e) => setIncludePageNumbers(e.target.checked)}
                  className="h-4 w-4 accent-[#149e99]"
                />
                <span>Page numbers</span>
              </label>
              <label className="inline-flex items-center gap-2 text-[var(--text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePageBorder}
                  onChange={(e) => setIncludePageBorder(e.target.checked)}
                  className="h-4 w-4 accent-[#149e99]"
                />
                <span>Page margin border</span>
              </label>
              <label className="inline-flex items-center gap-2 text-[var(--text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeImageFrame}
                  onChange={(e) => setIncludeImageFrame(e.target.checked)}
                  className="h-4 w-4 accent-[#149e99]"
                />
                <span>Hairline frame around photos</span>
              </label>
            </div>
          </div>
        </div>

        {/* Right: Live Page Preview */}
        <div className="xl:col-span-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-extrabold text-[var(--text)]">
            <span className="inline-flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5 text-[var(--accent2)]" />
              Live Page Preview
            </span>
            <span className="font-mono text-[11px] text-[var(--muted)] uppercase">
              {pageSize} · {orientation}
            </span>
          </div>

          <div
            className={`mx-auto w-full rounded-xl bg-white text-slate-900 shadow-lg border border-slate-200 overflow-hidden flex flex-col justify-between ${
              orientation === 'landscape' ? 'aspect-[1.414/1] max-w-[380px]' : 'aspect-[1/1.414] max-w-[320px]'
            } ${includePageBorder ? 'ring-1 ring-inset ring-slate-300' : ''}`}
          >
            <div className="flex-1 overflow-hidden">
              {(!imagesOnlyMode || title.trim()) && (
                stylePreset !== 'minimal' ? (
                  <div
                    className="px-4 py-3 text-white"
                    style={{ backgroundColor: accentHex }}
                  >
                    <div className="text-xs font-extrabold leading-tight line-clamp-2">
                      {title.trim() || 'Document'}
                    </div>
                    <div className="mt-0.5 text-[9px] text-white/80">
                      {[author.trim() ? `By ${author.trim()}` : '', new Date().toLocaleDateString()]
                        .filter(Boolean)
                        .join(' • ')}
                    </div>
                  </div>
                ) : (
                  <div className="px-4 pt-3 pb-2 border-b border-slate-200">
                    <div className="text-sm font-extrabold text-slate-900 leading-tight line-clamp-2">
                      {title.trim() || 'Document'}
                    </div>
                    <div className="mt-0.5 text-[9px] text-slate-500">
                      {[author.trim() ? `By ${author.trim()}` : '', new Date().toLocaleDateString()]
                        .filter(Boolean)
                        .join(' • ')}
                    </div>
                  </div>
                )
              )}

              <div className="p-3.5 space-y-2 text-[9px] leading-snug text-slate-700">
                {!imagesOnlyMode &&
                  textBody
                    .split(/\r?\n/)
                    .filter((l) => l.trim() && l.trim() !== '---page---')
                    .slice(0, 8)
                    .map((line, i) => {
                      const t = line.trim();
                      if (t.startsWith('#')) {
                        return (
                          <div
                            key={i}
                            className="font-extrabold text-[10.5px]"
                            style={{ color: accentHex }}
                          >
                            {t.replace(/^#+\s*/, '')}
                          </div>
                        );
                      }
                      if (/^---+$/.test(t)) {
                        return <hr key={i} className="border-slate-200" />;
                      }
                      return (
                        <div key={i} className="truncate">
                          {t}
                        </div>
                      );
                    })}

                {images.length > 0 && (
                  <div
                    className={`pt-1 ${
                      imageLayout === 'two-up'
                        ? 'grid grid-cols-2 gap-1.5'
                        : 'space-y-1.5'
                    }`}
                  >
                    {images
                      .slice(0, imageLayout === 'two-up' ? 4 : imageLayout === 'one-per-page' ? 1 : 2)
                      .map((img) => (
                        <div
                          key={img.id}
                          className={`rounded bg-slate-50 overflow-hidden grid place-items-center ${
                            includeImageFrame ? 'border border-slate-200' : ''
                          } ${imageLayout === 'two-up' ? 'h-16' : 'h-24'}`}
                        >
                          <img
                            src={img.url}
                            alt={img.file.name}
                            style={{ transform: `rotate(${img.rotation}deg)` }}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-3.5 py-2 border-t border-slate-100 flex items-center justify-between text-[8px] text-slate-400">
              <span className="truncate max-w-[65%]">{footerNote.trim() || title.trim()}</span>
              {includePageNumbers && <span>Page 1</span>}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs font-bold text-rose-600 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {lastPdfInfo && (
        <div className="snap-card-inner p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-[var(--green)]">
            Exported {lastPdfInfo.filename} ({lastPdfInfo.pages} page
            {lastPdfInfo.pages > 1 ? 's' : ''})
          </span>
          <span className="font-mono text-[var(--muted)]">
            {formatBytes(lastPdfInfo.sizeBytes)}
          </span>
        </div>
      )}
    </div>
  );
}

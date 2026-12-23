import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  FileText,
  ImagePlus,
  Link2,
  Mail,
  Palette,
  QrCode,
  ShieldCheck,
  Sparkles,
  Type,
  UserPlus,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { validateClientImageFile } from '../config/planLimits';
import { triggerBlobDownload } from '../utils/media';

interface QrCodeGeneratorProps {
  onRecordActivity: (payload: {
    toolName: string;
    summary: string;
    inputBytes: number;
    outputBytes: number;
    itemCount: number;
  }) => void;
}

type EccLevel = 'L' | 'M' | 'Q' | 'H';
type PayloadMode = 'url' | 'wifi' | 'vcard' | 'whatsapp' | 'text';
type DotStyle = 'square' | 'rounded' | 'dots' | 'diamond' | 'fluid';
type EyeFrameStyle = 'square' | 'rounded' | 'circle' | 'leaf';
type EyePupilStyle = 'square' | 'rounded' | 'circle' | 'diamond';
type BuiltinLogoId = 'none' | 'youtube' | 'snapthumb' | 'wifi' | 'star' | 'heart' | 'custom';
type FrameStyle = 'none' | 'badge-bottom' | 'card-poster';

interface QrPreset {
  name: string;
  fg1: string;
  fg2: string;
  useGradient: boolean;
  bg: string;
  eyeColor: string;
  dotStyle: DotStyle;
  eyeFrame: EyeFrameStyle;
  eyePupil: EyePupilStyle;
}

const DESIGN_PRESETS: QrPreset[] = [
  {
    name: 'Classic Ink',
    fg1: '#0F172A',
    fg2: '#0F172A',
    useGradient: false,
    bg: '#FFFFFF',
    eyeColor: '#0F172A',
    dotStyle: 'square',
    eyeFrame: 'square',
    eyePupil: 'square',
  },
  {
    name: 'SnapThumb Teal',
    fg1: '#0F766E',
    fg2: '#0284C7',
    useGradient: true,
    bg: '#FFFFFF',
    eyeColor: '#0D9488',
    dotStyle: 'rounded',
    eyeFrame: 'rounded',
    eyePupil: 'circle',
  },
  {
    name: 'YouTube Crimson',
    fg1: '#B91C1C',
    fg2: '#E11D48',
    useGradient: true,
    bg: '#FFFFFF',
    eyeColor: '#991B1B',
    dotStyle: 'fluid',
    eyeFrame: 'leaf',
    eyePupil: 'circle',
  },
  {
    name: 'Royal Studio',
    fg1: '#1E3A8A',
    fg2: '#2563EB',
    useGradient: true,
    bg: '#F8FAFC',
    eyeColor: '#1D4ED8',
    dotStyle: 'dots',
    eyeFrame: 'circle',
    eyePupil: 'circle',
  },
  {
    name: 'Midnight Gold',
    fg1: '#FACC15',
    fg2: '#F59E0B',
    useGradient: true,
    bg: '#0B1322',
    eyeColor: '#FDE047',
    dotStyle: 'diamond',
    eyeFrame: 'leaf',
    eyePupil: 'diamond',
  },
  {
    name: 'Violet Gradient',
    fg1: '#6D28D9',
    fg2: '#DB2777',
    useGradient: true,
    bg: '#FFFFFF',
    eyeColor: '#5B21B6',
    dotStyle: 'fluid',
    eyeFrame: 'rounded',
    eyePupil: 'rounded',
  },
];

function normalizeChannelToSubscribeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^@[a-zA-Z0-9._-]{2,60}$/.test(trimmed)) {
    return `https://www.youtube.com/${trimmed}?sub_confirmation=1`;
  }
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (host !== 'youtube.com' && host !== 'm.youtube.com') return null;
    if (parsed.pathname === '/watch' || parsed.pathname.startsWith('/shorts/')) return null;
    parsed.searchParams.set('sub_confirmation', '1');
    return parsed.toString();
  } catch {
    return null;
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [15, 23, 42];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function isFinderEyeCell(r: number, c: number, size: number): boolean {
  const inTL = r < 7 && c < 7;
  const inTR = r < 7 && c >= size - 7;
  const inBL = r >= size - 7 && c < 7;
  return inTL || inTR || inBL;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawLeafRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

function getBuiltinLogoSvgInner(id: BuiltinLogoId, accentColor: string): string {
  if (id === 'youtube') {
    return `<rect x="4" y="14" width="92" height="72" rx="20" fill="#EF4444"/><polygon points="40,33 70,50 40,67" fill="#FFFFFF"/>`;
  }
  if (id === 'snapthumb') {
    return `<rect x="6" y="6" width="88" height="88" rx="24" fill="${escapeXml(accentColor)}"/><rect x="20" y="27" width="60" height="46" rx="10" fill="none" stroke="#FFFFFF" stroke-width="7"/><polygon points="43,39 63,50 43,61" fill="#FFFFFF"/>`;
  }
  if (id === 'wifi') {
    return `<circle cx="50" cy="76" r="7" fill="${escapeXml(accentColor)}"/><path d="M32 60a25 25 0 0 1 36 0" fill="none" stroke="${escapeXml(accentColor)}" stroke-width="7.5" stroke-linecap="round"/><path d="M18 44a45 45 0 0 1 64 0" fill="none" stroke="${escapeXml(accentColor)}" stroke-width="7.5" stroke-linecap="round"/><path d="M6 28a62 62 0 0 1 88 0" fill="none" stroke="${escapeXml(accentColor)}" stroke-width="7.5" stroke-linecap="round"/>`;
  }
  if (id === 'heart') {
    return `<path d="M50 84 C20 64 8 46 12 28 C16 14 34 12 50 28 C66 12 84 14 88 28 C92 46 80 64 50 84 Z" fill="#F43F5E"/>`;
  }
  if (id === 'star') {
    return `<polygon points="50,8 62,36 92,39 69,59 76,89 50,73 24,89 31,59 8,39 38,36" fill="#F59E0B" stroke="#D97706" stroke-width="3" stroke-linejoin="round"/>`;
  }
  return '';
}

export function QrCodeGenerator({ onRecordActivity }: QrCodeGeneratorProps) {
  // Payload Type States
  const [payloadMode, setPayloadMode] = useState<PayloadMode>('url');
  const [urlOrText, setUrlOrText] = useState('https://www.youtube.com');
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPass, setWifiPass] = useState('');
  const [wifiEnc, setWifiEnc] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  const [wifiHidden, setWifiHidden] = useState(false);
  const [vcName, setVcName] = useState('');
  const [vcOrg, setVcOrg] = useState('');
  const [vcPhone, setVcPhone] = useState('');
  const [vcEmail, setVcEmail] = useState('');
  const [vcUrl, setVcUrl] = useState('');
  const [waNumber, setWaNumber] = useState('');
  const [waMessage, setWaMessage] = useState('Hi! Found you via QR code.');

  // Visual Styling States
  const [ecc, setEcc] = useState<EccLevel>('M');
  const [margin, setMargin] = useState(2);
  const [dotStyle, setDotStyle] = useState<DotStyle>('rounded');
  const [eyeFrame, setEyeFrame] = useState<EyeFrameStyle>('rounded');
  const [eyePupil, setEyePupil] = useState<EyePupilStyle>('circle');
  const [fgColor1, setFgColor1] = useState('#0F766E');
  const [fgColor2, setFgColor2] = useState('#0284C7');
  const [useGradient, setUseGradient] = useState(true);
  const [gradientAngle, setGradientAngle] = useState(135);
  const [eyeColor, setEyeColor] = useState('#0D9488');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [transparentBg, setTransparentBg] = useState(false);

  // Center Logo & Frame States
  const [logoId, setLogoId] = useState<BuiltinLogoId>('none');
  const [customLogoDataUrl, setCustomLogoDataUrl] = useState<string | null>(null);
  const [logoSizePct, setLogoSizePct] = useState(22);
  const [logoShape, setLogoShape] = useState<'circle' | 'rounded'>('rounded');
  const [frameStyle, setFrameStyle] = useState<FrameStyle>('none');
  const [frameLabel, setFrameLabel] = useState('SCAN ME');
  const [frameColor, setFrameColor] = useState('#0F172A');
  const [frameTextColor, setFrameTextColor] = useState('#FFFFFF');
  const [exportSize, setExportSize] = useState<512 | 1024 | 2048>(1024);

  const [svgMarkup, setSvgMarkup] = useState('');
  const [previewPngUrl, setPreviewPngUrl] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const customLogoInputRef = useRef<HTMLInputElement>(null);

  const encodedPayload = useMemo(() => {
    if (payloadMode === 'wifi') {
      if (!wifiSsid.trim()) return '';
      const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
      return `WIFI:T:${wifiEnc};S:${esc(wifiSsid.trim())};P:${wifiEnc === 'nopass' ? '' : esc(wifiPass)};H:${wifiHidden ? 'true' : 'false'};;`;
    }
    if (payloadMode === 'vcard') {
      if (!vcName.trim() && !vcPhone.trim() && !vcEmail.trim()) return '';
      return [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${vcName.trim() || 'Creator'}`,
        vcOrg.trim() ? `ORG:${vcOrg.trim()}` : '',
        vcPhone.trim() ? `TEL:${vcPhone.trim()}` : '',
        vcEmail.trim() ? `EMAIL:${vcEmail.trim()}` : '',
        vcUrl.trim() ? `URL:${vcUrl.trim()}` : '',
        'END:VCARD',
      ]
        .filter(Boolean)
        .join('\n');
    }
    if (payloadMode === 'whatsapp') {
      const digits = waNumber.replace(/[^\d]/g, '');
      if (!digits) return '';
      const q = waMessage.trim() ? `?text=${encodeURIComponent(waMessage.trim())}` : '';
      return `https://wa.me/${digits}${q}`;
    }
    return urlOrText.trim();
  }, [
    payloadMode,
    urlOrText,
    wifiSsid,
    wifiPass,
    wifiEnc,
    wifiHidden,
    vcName,
    vcOrg,
    vcPhone,
    vcEmail,
    vcUrl,
    waNumber,
    waMessage,
  ]);

  const hasActiveLogo = logoId !== 'none' && (logoId !== 'custom' || Boolean(customLogoDataUrl));
  const effectiveEcc: EccLevel = hasActiveLogo && (ecc === 'L' || ecc === 'M') ? 'H' : ecc;
  const subCandidate = payloadMode === 'url' ? normalizeChannelToSubscribeUrl(urlOrText) : null;

  const scanContrast = useMemo(() => {
    if (transparentBg) return null;
    return contrastRatio(fgColor1, bgColor);
  }, [fgColor1, bgColor, transparentBg]);

  const buildSvgString = (
    matrixSize: number,
    isDark: (r: number, c: number) => boolean,
    outPx: number,
    embeddedLogoHref?: string | null,
  ): string => {
    const padModules = margin;
    const totalGrid = matrixSize + padModules * 2;
    const frameExtraTop = frameStyle === 'card-poster' ? outPx * 0.05 : 0;
    const frameExtraBottom = frameStyle !== 'none' ? outPx * 0.16 : 0;
    const qrSide = outPx;
    const svgW = outPx + (frameStyle === 'card-poster' ? outPx * 0.1 : 0);
    const svgH = qrSide + frameExtraTop + frameExtraBottom;
    const qrX = (svgW - qrSide) / 2;
    const qrY = frameExtraTop;
    const cell = qrSide / totalGrid;

    const logoScale = hasActiveLogo ? logoSizePct / 100 : 0;
    const logoBoxGrid = matrixSize * logoScale;
    const logoHalfGrid = logoBoxGrid / 2 + 0.45;
    const centerGrid = matrixSize / 2;

    const parts: string[] = [];
    parts.push(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">`,
    );

    const rad = (gradientAngle * Math.PI) / 180;
    const x1 = 50 - Math.cos(rad) * 50;
    const y1 = 50 - Math.sin(rad) * 50;
    const x2 = 50 + Math.cos(rad) * 50;
    const y2 = 50 + Math.sin(rad) * 50;

    parts.push('<defs>');
    parts.push(
      `<linearGradient id="qrFgGrad" x1="${x1.toFixed(1)}%" y1="${y1.toFixed(1)}%" x2="${x2.toFixed(1)}%" y2="${y2.toFixed(1)}%">`,
    );
    parts.push(`<stop offset="0%" stop-color="${escapeXml(fgColor1)}"/>`);
    parts.push(
      `<stop offset="100%" stop-color="${escapeXml(useGradient ? fgColor2 : fgColor1)}"/>`,
    );
    parts.push('</linearGradient>');
    parts.push('</defs>');

    if (frameStyle === 'card-poster') {
      parts.push(
        `<rect x="0" y="0" width="${svgW}" height="${svgH}" rx="${Math.round(svgW * 0.06)}" fill="${escapeXml(frameColor)}"/>`,
      );
      if (!transparentBg) {
        parts.push(
          `<rect x="${qrX}" y="${qrY}" width="${qrSide}" height="${qrSide}" rx="${Math.round(qrSide * 0.04)}" fill="${escapeXml(bgColor)}"/>`,
        );
      }
    } else if (!transparentBg) {
      parts.push(
        `<rect x="${qrX}" y="${qrY}" width="${qrSide}" height="${qrSide}" rx="${frameStyle === 'badge-bottom' ? Math.round(qrSide * 0.04) : 0}" fill="${escapeXml(bgColor)}"/>`,
      );
    }

    const fillRef = useGradient ? 'url(#qrFgGrad)' : escapeXml(fgColor1);

    // Draw body modules
    const bodyPaths: string[] = [];
    for (let r = 0; r < matrixSize; r++) {
      for (let c = 0; c < matrixSize; c++) {
        if (!isDark(r, c)) continue;
        if (isFinderEyeCell(r, c, matrixSize)) continue;
        if (
          hasActiveLogo &&
          Math.abs(r + 0.5 - centerGrid) < logoHalfGrid &&
          Math.abs(c + 0.5 - centerGrid) < logoHalfGrid
        ) {
          continue;
        }

        const x = qrX + (padModules + c) * cell;
        const y = qrY + (padModules + r) * cell;

        if (dotStyle === 'dots') {
          bodyPaths.push(
            `<circle cx="${(x + cell / 2).toFixed(2)}" cy="${(y + cell / 2).toFixed(2)}" r="${(cell * 0.43).toFixed(2)}"/>`,
          );
        } else if (dotStyle === 'rounded') {
          bodyPaths.push(
            `<rect x="${(x + cell * 0.06).toFixed(2)}" y="${(y + cell * 0.06).toFixed(2)}" width="${(cell * 0.88).toFixed(2)}" height="${(cell * 0.88).toFixed(2)}" rx="${(cell * 0.28).toFixed(2)}"/>`,
          );
        } else if (dotStyle === 'diamond') {
          const cx = x + cell / 2;
          const cy = y + cell / 2;
          const radD = cell * 0.47;
          bodyPaths.push(
            `<polygon points="${cx.toFixed(2)},${(cy - radD).toFixed(2)} ${(cx + radD).toFixed(2)},${cy.toFixed(2)} ${cx.toFixed(2)},${(cy + radD).toFixed(2)} ${(cx - radD).toFixed(2)},${cy.toFixed(2)}"/>`,
          );
        } else if (dotStyle === 'fluid') {
          const up = r > 0 && isDark(r - 1, c) && !isFinderEyeCell(r - 1, c, matrixSize);
          const dn = r < matrixSize - 1 && isDark(r + 1, c) && !isFinderEyeCell(r + 1, c, matrixSize);
          const lt = c > 0 && isDark(r, c - 1) && !isFinderEyeCell(r, c - 1, matrixSize);
          const rt = c < matrixSize - 1 && isDark(r, c + 1) && !isFinderEyeCell(r, c + 1, matrixSize);
          const rx = cell * 0.34;
          bodyPaths.push(
            `<rect x="${(x + (lt ? -0.3 : cell * 0.04)).toFixed(2)}" y="${(y + (up ? -0.3 : cell * 0.04)).toFixed(2)}" width="${(cell * (lt || rt ? 0.98 : 0.92)).toFixed(2)}" height="${(cell * (up || dn ? 0.98 : 0.92)).toFixed(2)}" rx="${up || dn || lt || rt ? (cell * 0.14).toFixed(2) : rx.toFixed(2)}"/>`,
          );
        } else {
          bodyPaths.push(
            `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${(cell + 0.3).toFixed(2)}" height="${(cell + 0.3).toFixed(2)}"/>`,
          );
        }
      }
    }
    parts.push(`<g fill="${fillRef}">${bodyPaths.join('')}</g>`);

    // Draw 3 Finder Eyes
    const eyes = [
      { r: 0, c: 0 },
      { r: 0, c: matrixSize - 7 },
      { r: matrixSize - 7, c: 0 },
    ];
    for (const eye of eyes) {
      const ex = qrX + (padModules + eye.c) * cell;
      const ey = qrY + (padModules + eye.r) * cell;
      const outer = cell * 7;
      const strokeW = cell;
      const strokeInset = strokeW / 2;
      const frameDraw = outer - strokeW;

      if (eyeFrame === 'circle') {
        parts.push(
          `<circle cx="${(ex + outer / 2).toFixed(2)}" cy="${(ey + outer / 2).toFixed(2)}" r="${(frameDraw / 2).toFixed(2)}" fill="none" stroke="${escapeXml(eyeColor)}" stroke-width="${strokeW.toFixed(2)}"/>`,
        );
      } else if (eyeFrame === 'leaf') {
        const rr = cell * 1.9;
        const x0 = ex + strokeInset;
        const y0 = ey + strokeInset;
        const d = `M ${x0 + rr} ${y0} L ${x0 + frameDraw} ${y0} L ${x0 + frameDraw} ${y0 + frameDraw - rr} Q ${x0 + frameDraw} ${y0 + frameDraw} ${x0 + frameDraw - rr} ${y0 + frameDraw} L ${x0} ${y0 + frameDraw} L ${x0} ${y0 + rr} Q ${x0} ${y0} ${x0 + rr} ${y0} Z`;
        parts.push(
          `<path d="${d}" fill="none" stroke="${escapeXml(eyeColor)}" stroke-width="${strokeW.toFixed(2)}"/>`,
        );
      } else {
        const rx = eyeFrame === 'rounded' ? cell * 1.65 : 0;
        parts.push(
          `<rect x="${(ex + strokeInset).toFixed(2)}" y="${(ey + strokeInset).toFixed(2)}" width="${frameDraw.toFixed(2)}" height="${frameDraw.toFixed(2)}" rx="${rx.toFixed(2)}" fill="none" stroke="${escapeXml(eyeColor)}" stroke-width="${strokeW.toFixed(2)}"/>`,
        );
      }

      // Inner 3x3 pupil
      const px = ex + cell * 2;
      const py = ey + cell * 2;
      const pSize = cell * 3;
      if (eyePupil === 'circle') {
        parts.push(
          `<circle cx="${(px + pSize / 2).toFixed(2)}" cy="${(py + pSize / 2).toFixed(2)}" r="${(pSize / 2).toFixed(2)}" fill="${escapeXml(eyeColor)}"/>`,
        );
      } else if (eyePupil === 'diamond') {
        const cx = px + pSize / 2;
        const cy = py + pSize / 2;
        const radP = pSize * 0.56;
        parts.push(
          `<polygon points="${cx},${cy - radP} ${cx + radP},${cy} ${cx},${cy + radP} ${cx - radP},${cy}" fill="${escapeXml(eyeColor)}"/>`,
        );
      } else {
        const rx = eyePupil === 'rounded' ? cell * 0.85 : 0;
        parts.push(
          `<rect x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${pSize.toFixed(2)}" height="${pSize.toFixed(2)}" rx="${rx.toFixed(2)}" fill="${escapeXml(eyeColor)}"/>`,
        );
      }
    }

    // Center Logo
    if (hasActiveLogo) {
      const logoPx = qrSide * (logoSizePct / 100);
      const lx = qrX + (qrSide - logoPx) / 2;
      const ly = qrY + (qrSide - logoPx) / 2;
      const badgePad = logoPx * 0.14;
      const bx = lx - badgePad;
      const by = ly - badgePad;
      const bw = logoPx + badgePad * 2;

      const bgFill = transparentBg ? '#FFFFFF' : bgColor;
      if (logoShape === 'circle') {
        parts.push(
          `<circle cx="${(qrX + qrSide / 2).toFixed(2)}" cy="${(qrY + qrSide / 2).toFixed(2)}" r="${(bw / 2).toFixed(2)}" fill="${escapeXml(bgFill)}"/>`,
        );
      } else {
        parts.push(
          `<rect x="${bx.toFixed(2)}" y="${by.toFixed(2)}" width="${bw.toFixed(2)}" height="${bw.toFixed(2)}" rx="${(bw * 0.22).toFixed(2)}" fill="${escapeXml(bgFill)}"/>`,
        );
      }

      if (logoId === 'custom' && embeddedLogoHref) {
        parts.push(
          `<image href="${escapeXml(embeddedLogoHref)}" x="${lx.toFixed(2)}" y="${ly.toFixed(2)}" width="${logoPx.toFixed(2)}" height="${logoPx.toFixed(2)}" preserveAspectRatio="xMidYMid slice"/>`,
        );
      } else if (logoId !== 'custom') {
        parts.push(
          `<g transform="translate(${lx.toFixed(2)}, ${ly.toFixed(2)}) scale(${(logoPx / 100).toFixed(4)})">${getBuiltinLogoSvgInner(logoId, fgColor1)}</g>`,
        );
      }
    }

    // Bottom Callout Frame Banner
    if (frameStyle !== 'none' && frameLabel.trim()) {
      const labelY = qrY + qrSide + frameExtraBottom * 0.56;
      if (frameStyle === 'badge-bottom') {
        const pillW = Math.min(svgW * 0.86, Math.max(svgW * 0.45, frameLabel.trim().length * outPx * 0.042 + outPx * 0.1));
        const pillH = frameExtraBottom * 0.72;
        const pillX = (svgW - pillW) / 2;
        const pillY = qrY + qrSide + (frameExtraBottom - pillH) * 0.35;
        parts.push(
          `<rect x="${pillX.toFixed(2)}" y="${pillY.toFixed(2)}" width="${pillW.toFixed(2)}" height="${pillH.toFixed(2)}" rx="${(pillH / 2).toFixed(2)}" fill="${escapeXml(frameColor)}"/>`,
        );
      }
      const fontSize = Math.round(outPx * 0.068);
      parts.push(
        `<text x="${(svgW / 2).toFixed(2)}" y="${labelY.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-weight="800" font-size="${fontSize}" letter-spacing="1.5" fill="${escapeXml(frameTextColor)}">${escapeXml(frameLabel.trim().toUpperCase())}</text>`,
      );
    }

    parts.push('</svg>');
    return parts.join('');
  };

  const renderQrToCanvasBlob = async (outPx: number): Promise<Blob> => {
    const qr = QRCode.create(encodedPayload, { errorCorrectionLevel: effectiveEcc });
    const size = qr.modules.size;
    const isDark = (r: number, c: number) => Boolean(qr.modules.get(r, c));

    const padModules = margin;
    const totalGrid = size + padModules * 2;
    const frameExtraTop = frameStyle === 'card-poster' ? outPx * 0.05 : 0;
    const frameExtraBottom = frameStyle !== 'none' ? outPx * 0.16 : 0;
    const qrSide = outPx;
    const canvasW = Math.round(outPx + (frameStyle === 'card-poster' ? outPx * 0.1 : 0));
    const canvasH = Math.round(qrSide + frameExtraTop + frameExtraBottom);
    const qrX = (canvasW - qrSide) / 2;
    const qrY = frameExtraTop;
    const cell = qrSide / totalGrid;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');

    if (frameStyle === 'card-poster') {
      drawRoundedRectPath(ctx, 0, 0, canvasW, canvasH, canvasW * 0.06);
      ctx.fillStyle = frameColor;
      ctx.fill();
      if (!transparentBg) {
        drawRoundedRectPath(ctx, qrX, qrY, qrSide, qrSide, qrSide * 0.04);
        ctx.fillStyle = bgColor;
        ctx.fill();
      }
    } else if (!transparentBg) {
      drawRoundedRectPath(ctx, qrX, qrY, qrSide, qrSide, frameStyle === 'badge-bottom' ? qrSide * 0.04 : 0);
      ctx.fillStyle = bgColor;
      ctx.fill();
    }

    let fillStyle: string | CanvasGradient = fgColor1;
    if (useGradient) {
      const rad = (gradientAngle * Math.PI) / 180;
      const half = qrSide / 2;
      const cx = qrX + half;
      const cy = qrY + half;
      const grad = ctx.createLinearGradient(
        cx - Math.cos(rad) * half,
        cy - Math.sin(rad) * half,
        cx + Math.cos(rad) * half,
        cy + Math.sin(rad) * half,
      );
      grad.addColorStop(0, fgColor1);
      grad.addColorStop(1, fgColor2);
      fillStyle = grad;
    }

    const logoScale = hasActiveLogo ? logoSizePct / 100 : 0;
    const logoHalfGrid = (size * logoScale) / 2 + 0.45;
    const centerGrid = size / 2;

    ctx.fillStyle = fillStyle;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isDark(r, c)) continue;
        if (isFinderEyeCell(r, c, size)) continue;
        if (
          hasActiveLogo &&
          Math.abs(r + 0.5 - centerGrid) < logoHalfGrid &&
          Math.abs(c + 0.5 - centerGrid) < logoHalfGrid
        ) {
          continue;
        }
        const x = qrX + (padModules + c) * cell;
        const y = qrY + (padModules + r) * cell;

        if (dotStyle === 'dots') {
          ctx.beginPath();
          ctx.arc(x + cell / 2, y + cell / 2, cell * 0.43, 0, Math.PI * 2);
          ctx.fill();
        } else if (dotStyle === 'rounded') {
          drawRoundedRectPath(ctx, x + cell * 0.06, y + cell * 0.06, cell * 0.88, cell * 0.88, cell * 0.28);
          ctx.fill();
        } else if (dotStyle === 'diamond') {
          const cx = x + cell / 2;
          const cy = y + cell / 2;
          const rd = cell * 0.47;
          ctx.beginPath();
          ctx.moveTo(cx, cy - rd);
          ctx.lineTo(cx + rd, cy);
          ctx.lineTo(cx, cy + rd);
          ctx.lineTo(cx - rd, cy);
          ctx.closePath();
          ctx.fill();
        } else if (dotStyle === 'fluid') {
          const up = r > 0 && isDark(r - 1, c) && !isFinderEyeCell(r - 1, c, size);
          const dn = r < size - 1 && isDark(r + 1, c) && !isFinderEyeCell(r + 1, c, size);
          const lt = c > 0 && isDark(r, c - 1) && !isFinderEyeCell(r, c - 1, size);
          const rt = c < size - 1 && isDark(r, c + 1) && !isFinderEyeCell(r, c + 1, size);
          drawRoundedRectPath(
            ctx,
            x + (lt ? -0.3 : cell * 0.04),
            y + (up ? -0.3 : cell * 0.04),
            cell * (lt || rt ? 0.98 : 0.92),
            cell * (up || dn ? 0.98 : 0.92),
            up || dn || lt || rt ? cell * 0.14 : cell * 0.34,
          );
          ctx.fill();
        } else {
          ctx.fillRect(x, y, cell + 0.35, cell + 0.35);
        }
      }
    }

    // Finder Eyes
    const eyes = [
      { r: 0, c: 0 },
      { r: 0, c: size - 7 },
      { r: size - 7, c: 0 },
    ];
    for (const eye of eyes) {
      const ex = qrX + (padModules + eye.c) * cell;
      const ey = qrY + (padModules + eye.r) * cell;
      const outer = cell * 7;
      const strokeW = cell;
      const inset = strokeW / 2;
      const frameDraw = outer - strokeW;

      ctx.strokeStyle = eyeColor;
      ctx.lineWidth = strokeW;
      if (eyeFrame === 'circle') {
        ctx.beginPath();
        ctx.arc(ex + outer / 2, ey + outer / 2, frameDraw / 2, 0, Math.PI * 2);
        ctx.stroke();
      } else if (eyeFrame === 'leaf') {
        drawLeafRectPath(ctx, ex + inset, ey + inset, frameDraw, frameDraw, cell * 1.9);
        ctx.stroke();
      } else {
        drawRoundedRectPath(
          ctx,
          ex + inset,
          ey + inset,
          frameDraw,
          frameDraw,
          eyeFrame === 'rounded' ? cell * 1.65 : 0,
        );
        ctx.stroke();
      }

      const px = ex + cell * 2;
      const py = ey + cell * 2;
      const pSize = cell * 3;
      ctx.fillStyle = eyeColor;
      if (eyePupil === 'circle') {
        ctx.beginPath();
        ctx.arc(px + pSize / 2, py + pSize / 2, pSize / 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (eyePupil === 'diamond') {
        const cx = px + pSize / 2;
        const cy = py + pSize / 2;
        const radP = pSize * 0.56;
        ctx.beginPath();
        ctx.moveTo(cx, cy - radP);
        ctx.lineTo(cx + radP, cy);
        ctx.lineTo(cx, cy + radP);
        ctx.lineTo(cx - radP, cy);
        ctx.closePath();
        ctx.fill();
      } else {
        drawRoundedRectPath(
          ctx,
          px,
          py,
          pSize,
          pSize,
          eyePupil === 'rounded' ? cell * 0.85 : 0,
        );
        ctx.fill();
      }
    }

    // Center Logo Rendering on Canvas
    if (hasActiveLogo) {
      const logoPx = qrSide * (logoSizePct / 100);
      const lx = qrX + (qrSide - logoPx) / 2;
      const ly = qrY + (qrSide - logoPx) / 2;
      const badgePad = logoPx * 0.14;
      const bx = lx - badgePad;
      const by = ly - badgePad;
      const bw = logoPx + badgePad * 2;

      ctx.fillStyle = transparentBg ? '#FFFFFF' : bgColor;
      if (logoShape === 'circle') {
        ctx.beginPath();
        ctx.arc(qrX + qrSide / 2, qrY + qrSide / 2, bw / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        drawRoundedRectPath(ctx, bx, by, bw, bw, bw * 0.22);
        ctx.fill();
      }

      const logoSrc =
        logoId === 'custom' && customLogoDataUrl
          ? customLogoDataUrl
          : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
              `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${getBuiltinLogoSvgInner(logoId, fgColor1)}</svg>`,
            )}`;

      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          ctx.save();
          if (logoShape === 'circle') {
            ctx.beginPath();
            ctx.arc(lx + logoPx / 2, ly + logoPx / 2, logoPx / 2, 0, Math.PI * 2);
            ctx.clip();
          } else {
            drawRoundedRectPath(ctx, lx, ly, logoPx, logoPx, logoPx * 0.18);
            ctx.clip();
          }
          ctx.drawImage(img, lx, ly, logoPx, logoPx);
          ctx.restore();
          resolve();
        };
        img.onerror = () => resolve();
        img.src = logoSrc;
      });
    }

    // Bottom Callout Text
    if (frameStyle !== 'none' && frameLabel.trim()) {
      const labelY = qrY + qrSide + frameExtraBottom * 0.52;
      if (frameStyle === 'badge-bottom') {
        const labelUpper = frameLabel.trim().toUpperCase();
        const pillW = Math.min(canvasW * 0.86, Math.max(canvasW * 0.45, labelUpper.length * outPx * 0.044 + outPx * 0.12));
        const pillH = frameExtraBottom * 0.7;
        const pillX = (canvasW - pillW) / 2;
        const pillY = qrY + qrSide + (frameExtraBottom - pillH) * 0.36;
        drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
        ctx.fillStyle = frameColor;
        ctx.fill();
      }
      const fontSize = Math.round(outPx * 0.066);
      ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillStyle = frameTextColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(frameLabel.trim().toUpperCase(), canvasW / 2, labelY);
    }

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Failed to render QR PNG.'))),
        'image/png',
      );
    });
  };

  useEffect(() => {
    if (!encodedPayload) {
      setSvgMarkup('');
      setPreviewPngUrl('');
      setError(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    (async () => {
      try {
        const qr = QRCode.create(encodedPayload, { errorCorrectionLevel: effectiveEcc });
        const svg = buildSvgString(
          qr.modules.size,
          (r, c) => Boolean(qr.modules.get(r, c)),
          512,
          customLogoDataUrl,
        );
        const pngBlob = await renderQrToCanvasBlob(560);
        if (cancelled) return;
        createdUrl = URL.createObjectURL(pngBlob);
        setSvgMarkup(svg);
        setPreviewPngUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return createdUrl!;
        });
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to encode QR payload.');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    encodedPayload,
    effectiveEcc,
    margin,
    dotStyle,
    eyeFrame,
    eyePupil,
    fgColor1,
    fgColor2,
    useGradient,
    gradientAngle,
    eyeColor,
    bgColor,
    transparentBg,
    logoId,
    customLogoDataUrl,
    logoSizePct,
    logoShape,
    frameStyle,
    frameLabel,
    frameColor,
    frameTextColor,
  ]);

  const handlePaste = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (clip) {
        setPayloadMode('url');
        setUrlOrText(clip);
      }
    } catch {
      setError('Clipboard read blocked. Paste directly into the box.');
    }
  };

  const handleUploadCustomLogo = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const err = await validateClientImageFile(file);
    if (err) {
      setError(err);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCustomLogoDataUrl(String(reader.result));
      setLogoId('custom');
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadPng = async () => {
    if (!encodedPayload) return;
    const blob = await renderQrToCanvasBlob(exportSize);
    triggerBlobDownload(blob, `snapthumb-qr-${exportSize}px.png`);
    onRecordActivity({
      toolName: 'qr_generator',
      summary: `Exported ${exportSize}px Designer PNG QR (${payloadMode})`,
      inputBytes: encodedPayload.length,
      outputBytes: blob.size,
      itemCount: 1,
    });
  };

  const handleDownloadSvg = () => {
    if (!encodedPayload) return;
    const qr = QRCode.create(encodedPayload, { errorCorrectionLevel: effectiveEcc });
    const fullSvg = buildSvgString(
      qr.modules.size,
      (r, c) => Boolean(qr.modules.get(r, c)),
      exportSize,
      customLogoDataUrl,
    );
    const blob = new Blob([fullSvg], { type: 'image/svg+xml;charset=utf-8' });
    triggerBlobDownload(blob, 'snapthumb-qr-vector.svg');
    onRecordActivity({
      toolName: 'qr_generator',
      summary: `Exported Vector SVG QR (${payloadMode})`,
      inputBytes: encodedPayload.length,
      outputBytes: blob.size,
      itemCount: 1,
    });
  };

  const handleDownloadPdfSheet = async () => {
    if (!encodedPayload) return;
    const pngBlob = await renderQrToCanvasBlob(1024);
    const dataUrl = await new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.readAsDataURL(pngBlob);
    });
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(15, 23, 42);
    doc.text(frameLabel.trim() || 'Scan QR Code', pageW / 2, 32, { align: 'center' });
    doc.addImage(dataUrl, 'PNG', (pageW - 120) / 2, 46, 120, 120);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(encodedPayload.slice(0, 120), pageW / 2, 182, { align: 'center', maxWidth: 160 });
    doc.save('snapthumb-qr-poster.pdf');
    onRecordActivity({
      toolName: 'qr_generator',
      summary: `Exported Printable QR PDF (${payloadMode})`,
      inputBytes: encodedPayload.length,
      outputBytes: pngBlob.size,
      itemCount: 1,
    });
  };

  const handleCopyImage = async () => {
    if (!encodedPayload) return;
    try {
      const blob = await renderQrToCanvasBlob(1024);
      if ('ClipboardItem' in window && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopiedKey('img');
        setTimeout(() => setCopiedKey(null), 1800);
        return;
      }
      await navigator.clipboard.writeText(encodedPayload);
      setCopiedKey('text');
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setError('Image clipboard copy is not supported in this browser — use Download PNG instead.');
    }
  };

  const applyPreset = (p: QrPreset) => {
    setFgColor1(p.fg1);
    setFgColor2(p.fg2);
    setUseGradient(p.useGradient);
    setBgColor(p.bg);
    setTransparentBg(false);
    setEyeColor(p.eyeColor);
    setDotStyle(p.dotStyle);
    setEyeFrame(p.eyeFrame);
    setEyePupil(p.eyePupil);
  };

  return (
    <div className="snap-card p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)] shrink-0">
            <QrCode className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[var(--text)]">
              Designer QR Code Studio
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Custom dot shapes, corner eyes, gradients, center logo, scan frames, Wi-Fi, vCard &amp; 2048px PNG/SVG/PDF
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePaste()}
            className="snap-secondary-btn px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer min-h-[36px]"
          >
            <ClipboardPaste className="h-3.5 w-3.5 text-[var(--accent2)]" />
            Paste URL
          </button>
          {subCandidate && urlOrText.trim() !== subCandidate && (
            <button
              type="button"
              onClick={() => setUrlOrText(subCandidate)}
              className="snap-secondary-btn px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer min-h-[36px] border-emerald-500/40 text-emerald-400"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add Subscribe Pop-up
            </button>
          )}
        </div>
      </div>

      {/* Payload Mode Switcher */}
      <div className="flex overflow-x-auto gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-1">
        {(
          [
            { id: 'url', label: 'Link / YouTube', icon: Link2 },
            { id: 'wifi', label: 'Wi-Fi Login', icon: Wifi },
            { id: 'vcard', label: 'Contact Card', icon: Users },
            { id: 'whatsapp', label: 'WhatsApp', icon: Mail },
            { id: 'text', label: 'Plain Text', icon: Type },
          ] as const
        ).map((m) => {
          const Icon = m.icon;
          const active = payloadMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setPayloadMode(m.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                  : 'border border-transparent text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              {m.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Content & Full Designer Customization Controls */}
        <div className="xl:col-span-7 space-y-5">
          {/* Mode-Specific Content Inputs */}
          {payloadMode === 'url' || payloadMode === 'text' ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="qr-target-input" className="font-bold text-[var(--text)]">
                  {payloadMode === 'url' ? 'Website, YouTube Link, or @Handle' : 'Plain Text Content'}
                </label>
                <span className="font-mono text-[11px] text-[var(--muted)]">
                  {urlOrText.trim().length} / 1500
                </span>
              </div>
              <div className="relative">
                <textarea
                  id="qr-target-input"
                  rows={2}
                  maxLength={1500}
                  value={urlOrText}
                  onChange={(e) => setUrlOrText(e.target.value)}
                  placeholder={
                    payloadMode === 'url'
                      ? 'https://youtube.com/@yourchannel or any URL...'
                      : 'Enter any message, promo code, or note...'
                  }
                  className="snap-input w-full px-3.5 py-2.5 pr-9 text-sm"
                />
                {urlOrText && (
                  <button
                    type="button"
                    onClick={() => setUrlOrText('')}
                    aria-label="Clear input"
                    className="absolute right-2.5 top-2.5 p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ) : payloadMode === 'wifi' ? (
            <div className="snap-card-inner p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  Network Name (SSID)
                </label>
                <input
                  type="text"
                  value={wifiSsid}
                  onChange={(e) => setWifiSsid(e.target.value)}
                  placeholder="Studio_5G"
                  className="snap-input w-full px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  Wi-Fi Password
                </label>
                <input
                  type="text"
                  disabled={wifiEnc === 'nopass'}
                  value={wifiPass}
                  onChange={(e) => setWifiPass(e.target.value)}
                  placeholder="••••••••"
                  className="snap-input w-full px-3 py-2 text-xs disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  Security
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={wifiEnc}
                    onChange={(e) => setWifiEnc(e.target.value as 'WPA' | 'WEP' | 'nopass')}
                    className="snap-input flex-1 px-2.5 py-2 text-xs"
                  >
                    <option value="WPA">WPA/WPA2</option>
                    <option value="WEP">WEP</option>
                    <option value="nopass">Open (None)</option>
                  </select>
                  <label className="inline-flex items-center gap-1 text-[11px] text-[var(--text)] cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={wifiHidden}
                      onChange={(e) => setWifiHidden(e.target.checked)}
                      className="accent-[#149e99]"
                    />
                    Hidden
                  </label>
                </div>
              </div>
            </div>
          ) : payloadMode === 'vcard' ? (
            <div className="snap-card-inner p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={vcName}
                onChange={(e) => setVcName(e.target.value)}
                placeholder="Full Name (e.g. Alex Rivera)"
                className="snap-input px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={vcOrg}
                onChange={(e) => setVcOrg(e.target.value)}
                placeholder="Channel / Brand Name"
                className="snap-input px-3 py-2 text-xs"
              />
              <input
                type="tel"
                value={vcPhone}
                onChange={(e) => setVcPhone(e.target.value)}
                placeholder="Phone (+1 555 123 4567)"
                className="snap-input px-3 py-2 text-xs"
              />
              <input
                type="email"
                value={vcEmail}
                onChange={(e) => setVcEmail(e.target.value)}
                placeholder="Email address"
                className="snap-input px-3 py-2 text-xs"
              />
              <input
                type="url"
                value={vcUrl}
                onChange={(e) => setVcUrl(e.target.value)}
                placeholder="Website or YouTube Channel URL"
                className="snap-input sm:col-span-2 px-3 py-2 text-xs"
              />
            </div>
          ) : (
            <div className="snap-card-inner p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  WhatsApp Number (with country code)
                </label>
                <input
                  type="tel"
                  value={waNumber}
                  onChange={(e) => setWaNumber(e.target.value)}
                  placeholder="919876543210"
                  className="snap-input w-full px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  Pre-filled Message
                </label>
                <input
                  type="text"
                  value={waMessage}
                  onChange={(e) => setWaMessage(e.target.value)}
                  placeholder="Hello!"
                  className="snap-input w-full px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {/* 1-Click Designer Theme Presets */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--text)]">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent2)]" />
              1-Click Designer Styles
            </div>
            <div className="flex flex-wrap gap-2">
              {DESIGN_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="snap-secondary-btn px-3 py-1.5 text-xs inline-flex items-center gap-2 cursor-pointer"
                >
                  <span
                    className="h-3 w-3 rounded-full border border-white/20 shrink-0"
                    style={{
                      background: p.useGradient
                        ? `linear-gradient(135deg, ${p.fg1}, ${p.fg2})`
                        : p.fg1,
                    }}
                  />
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          {/* Geometry: Dots, Eye Frame, Eye Pupil */}
          <div className="snap-card-inner p-4 space-y-3.5">
            <div className="text-xs font-extrabold text-[var(--text)]">
              Shapes &amp; Corner Eyes
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <span className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  Body Module Shape
                </span>
                <select
                  value={dotStyle}
                  onChange={(e) => setDotStyle(e.target.value as DotStyle)}
                  className="snap-input w-full px-2.5 py-2 text-xs"
                >
                  <option value="square">Classic Square</option>
                  <option value="rounded">Soft Rounded</option>
                  <option value="dots">Circular Dots</option>
                  <option value="diamond">Diamond Cut</option>
                  <option value="fluid">Fluid Connected</option>
                </select>
              </div>
              <div>
                <span className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  Corner Eye Frame
                </span>
                <select
                  value={eyeFrame}
                  onChange={(e) => setEyeFrame(e.target.value as EyeFrameStyle)}
                  className="snap-input w-full px-2.5 py-2 text-xs"
                >
                  <option value="square">Sharp Square</option>
                  <option value="rounded">Rounded Box</option>
                  <option value="circle">Perfect Circle</option>
                  <option value="leaf">Leaf / Shield</option>
                </select>
              </div>
              <div>
                <span className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  Eye Inner Pupil
                </span>
                <select
                  value={eyePupil}
                  onChange={(e) => setEyePupil(e.target.value as EyePupilStyle)}
                  className="snap-input w-full px-2.5 py-2 text-xs"
                >
                  <option value="square">Square</option>
                  <option value="rounded">Rounded</option>
                  <option value="circle">Circle Dot</option>
                  <option value="diamond">Diamond</option>
                </select>
              </div>
            </div>
          </div>

          {/* Colors & Gradients */}
          <div className="snap-card-inner p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--text)]">
                <Palette className="h-3.5 w-3.5 text-[var(--accent2)]" />
                Colors, Gradients &amp; Background
              </span>
              <div className="flex items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--text)]">
                  <input
                    type="checkbox"
                    checked={useGradient}
                    onChange={(e) => setUseGradient(e.target.checked)}
                    className="accent-[#149e99]"
                  />
                  Gradient
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--text)]">
                  <input
                    type="checkbox"
                    checked={transparentBg}
                    onChange={(e) => setTransparentBg(e.target.checked)}
                    className="accent-[#149e99]"
                  />
                  Transparent BG
                </label>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  {useGradient ? 'Gradient Start' : 'QR Color'}
                </label>
                <div className="snap-input flex items-center gap-2 px-2 py-1">
                  <input
                    type="color"
                    value={fgColor1}
                    onChange={(e) => setFgColor1(e.target.value)}
                    className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="text-[11px] font-mono">{fgColor1.toUpperCase()}</span>
                </div>
              </div>

              {useGradient && (
                <div>
                  <label className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                    Gradient End
                  </label>
                  <div className="snap-input flex items-center gap-2 px-2 py-1">
                    <input
                      type="color"
                      value={fgColor2}
                      onChange={(e) => setFgColor2(e.target.value)}
                      className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0"
                    />
                    <span className="text-[11px] font-mono">{fgColor2.toUpperCase()}</span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  Eye Accent Color
                </label>
                <div className="snap-input flex items-center gap-2 px-2 py-1">
                  <input
                    type="color"
                    value={eyeColor}
                    onChange={(e) => setEyeColor(e.target.value)}
                    className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="text-[11px] font-mono">{eyeColor.toUpperCase()}</span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                  Background
                </label>
                <div className="snap-input flex items-center gap-2 px-2 py-1">
                  <input
                    type="color"
                    disabled={transparentBg}
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0 disabled:opacity-40"
                  />
                  <span className="text-[11px] font-mono">
                    {transparentBg ? 'CLEAR' : bgColor.toUpperCase()}
                  </span>
                </div>
              </div>
            </div>

            {useGradient && (
              <div className="flex items-center gap-3 text-xs">
                <span className="text-[11px] font-bold text-[var(--muted)] whitespace-nowrap">
                  Gradient Angle ({gradientAngle}°)
                </span>
                <input
                  type="range"
                  min={0}
                  max={315}
                  step={45}
                  value={gradientAngle}
                  onChange={(e) => setGradientAngle(Number(e.target.value))}
                  className="w-full accent-[#149e99] cursor-pointer"
                />
              </div>
            )}
          </div>

          {/* Center Logo & Scan Callout Frame */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="snap-card-inner p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[var(--text)]">Center Logo Overlay</span>
                <button
                  type="button"
                  onClick={() => customLogoInputRef.current?.click()}
                  className="text-[11px] font-bold text-[var(--accent2)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <ImagePlus className="h-3 w-3" />
                  Upload Logo
                </button>
                <input
                  ref={customLogoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadCustomLogo(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'none', label: 'None' },
                    { id: 'snapthumb', label: 'SnapThumb' },
                    { id: 'youtube', label: 'YouTube' },
                    { id: 'wifi', label: 'Wi-Fi' },
                    { id: 'star', label: 'Star' },
                    { id: 'heart', label: 'Heart' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLogoId(item.id)}
                    className={`rounded-lg py-1.5 text-[11px] font-bold border cursor-pointer transition-colors ${
                      logoId === item.id
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                        : 'border-[var(--line)] bg-[var(--bg-elevated)] text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {hasActiveLogo && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--muted)]">Logo Size ({logoSizePct}%)</span>
                    <button
                      type="button"
                      onClick={() =>
                        setLogoShape((s) => (s === 'circle' ? 'rounded' : 'circle'))
                      }
                      className="text-[var(--accent2)] font-bold cursor-pointer"
                    >
                      Shape: {logoShape === 'circle' ? 'Circle' : 'Rounded'}
                    </button>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={28}
                    value={logoSizePct}
                    onChange={(e) => setLogoSizePct(Number(e.target.value))}
                    className="w-full accent-[#149e99] cursor-pointer"
                  />
                </div>
              )}
            </div>

            <div className="snap-card-inner p-4 space-y-3">
              <div className="text-xs font-extrabold text-[var(--text)]">
                Scan Frame &amp; Technical
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'none', label: 'No Frame' },
                    { id: 'badge-bottom', label: 'Pill Badge' },
                    { id: 'card-poster', label: 'Poster' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFrameStyle(f.id)}
                    className={`rounded-lg py-1.5 text-[11px] font-bold border cursor-pointer transition-colors ${
                      frameStyle === f.id
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                        : 'border-[var(--line)] bg-[var(--bg-elevated)] text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {frameStyle !== 'none' && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={24}
                    value={frameLabel}
                    onChange={(e) => setFrameLabel(e.target.value)}
                    placeholder="SCAN ME"
                    className="snap-input flex-1 px-2.5 py-1.5 text-xs font-bold uppercase"
                  />
                  <input
                    type="color"
                    title="Frame color"
                    value={frameColor}
                    onChange={(e) => setFrameColor(e.target.value)}
                    className="h-8 w-8 cursor-pointer rounded border border-[var(--line)] bg-transparent p-0.5"
                  />
                  <input
                    type="color"
                    title="Frame text color"
                    value={frameTextColor}
                    onChange={(e) => setFrameTextColor(e.target.value)}
                    className="h-8 w-8 cursor-pointer rounded border border-[var(--line)] bg-transparent p-0.5"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <span className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                    ECC {hasActiveLogo ? '(Auto H)' : ''}
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {(['L', 'M', 'Q', 'H'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setEcc(lvl)}
                        className={`rounded py-1 text-[11px] font-mono font-bold border cursor-pointer ${
                          effectiveEcc === lvl
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                            : 'border-[var(--line)] text-[var(--muted)]'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="block text-[11px] font-bold text-[var(--muted)] mb-1">
                    Quiet Margin
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {[1, 2, 4].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMargin(m)}
                        className={`rounded py-1 text-[11px] font-mono font-bold border cursor-pointer ${
                          margin === m
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                            : 'border-[var(--line)] text-[var(--muted)]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Right: Live High-Res Preview & Multi-Format Export */}
        <div className="xl:col-span-5 snap-card-inner p-5 flex flex-col items-center justify-between gap-4 h-fit">
          <div className="w-full flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-[var(--text)]">
              <ShieldCheck className="h-4 w-4 text-[var(--accent2)]" />
              Live Preview
            </span>
            {scanContrast !== null ? (
              <span
                className={`inline-flex items-center gap-1 font-mono text-[11px] font-bold ${
                  scanContrast >= 3.2 ? 'text-[var(--green)]' : 'text-amber-500'
                }`}
              >
                {scanContrast >= 3.2 ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5" />
                )}
                {scanContrast >= 3.2
                  ? `Scannable (${scanContrast.toFixed(1)}:1)`
                  : `Low contrast (${scanContrast.toFixed(1)}:1)`}
              </span>
            ) : (
              <span className="font-mono text-[11px] text-[var(--muted)]">Transparent Alpha</span>
            )}
          </div>

          <div
            className={`w-full min-h-[270px] rounded-2xl border border-[var(--line)] p-5 flex items-center justify-center ${
              transparentBg
                ? 'bg-[radial-gradient(#94a3b8_1px,transparent_1px)] [background-size:14px_14px] bg-slate-100 dark:bg-slate-800/60'
                : 'bg-[var(--bg-elevated)]'
            }`}
          >
            {previewPngUrl ? (
              <img
                src={previewPngUrl}
                alt="Designer QR code live preview"
                className="max-h-[260px] max-w-full object-contain drop-shadow-md"
              />
            ) : (
              <div className="text-xs font-bold text-[var(--muted)] text-center px-4">
                Enter your link, Wi-Fi details, contact card, or text to preview
              </div>
            )}
          </div>

          {/* Export Resolution & Buttons */}
          <div className="w-full space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[var(--muted)]">PNG Resolution:</span>
              <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--bg-elevated)] p-0.5">
                {([512, 1024, 2048] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setExportSize(sz)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-mono font-bold cursor-pointer ${
                      exportSize === sz
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {sz}px
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!previewPngUrl}
                onClick={() => void handleDownloadPng()}
                className="snap-primary-btn px-3.5 py-2.5 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[40px]"
              >
                <Download className="h-3.5 w-3.5" />
                PNG ({exportSize}px)
              </button>
              <button
                type="button"
                disabled={!svgMarkup}
                onClick={handleDownloadSvg}
                className="snap-secondary-btn px-3.5 py-2.5 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[40px]"
              >
                <Download className="h-3.5 w-3.5 text-[var(--accent2)]" />
                Vector .SVG
              </button>
              <button
                type="button"
                disabled={!previewPngUrl}
                onClick={() => void handleDownloadPdfSheet()}
                className="snap-secondary-btn px-3.5 py-2.5 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[40px]"
              >
                <FileText className="h-3.5 w-3.5 text-[var(--accent2)]" />
                Print PDF Sheet
              </button>
              <button
                type="button"
                disabled={!previewPngUrl}
                onClick={() => void handleCopyImage()}
                className="snap-secondary-btn px-3.5 py-2.5 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[40px]"
              >
                {copiedKey ? (
                  <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === 'img'
                  ? 'QR Copied!'
                  : copiedKey === 'text'
                    ? 'Payload Copied'
                    : 'Copy QR Image'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

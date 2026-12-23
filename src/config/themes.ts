export type AppearanceMode = 'dark' | 'light';

export type ColorThemeId =
  | 'teal'
  | 'crimson'
  | 'indigo'
  | 'emerald'
  | 'amber'
  | 'ocean';

export interface ColorThemeOption {
  id: ColorThemeId;
  name: string;
  tagline: string;
  accentHex: string;
  accent2Hex: string;
  darkBgHex: string;
  lightBgHex: string;
}

export const COLOR_THEMES: ColorThemeOption[] = [
  {
    id: 'teal',
    name: 'Teal Cyber',
    tagline: 'Signature studio cyan',
    accentHex: '#149e99',
    accent2Hex: '#2dd4bf',
    darkBgHex: '#0a0e13',
    lightBgHex: '#f6f8fa',
  },
  {
    id: 'crimson',
    name: 'Crimson Creator',
    tagline: 'YouTube-inspired red',
    accentHex: '#e11d48',
    accent2Hex: '#fb7185',
    darkBgHex: '#110a0d',
    lightBgHex: '#fdf6f7',
  },
  {
    id: 'indigo',
    name: 'Royal Indigo',
    tagline: 'Electric violet slate',
    accentHex: '#6366f1',
    accent2Hex: '#818cf8',
    darkBgHex: '#090b15',
    lightBgHex: '#f6f7fd',
  },
  {
    id: 'emerald',
    name: 'Emerald Mint',
    tagline: 'Sharp gaming green',
    accentHex: '#059669',
    accent2Hex: '#34d399',
    darkBgHex: '#08110e',
    lightBgHex: '#f3fbf7',
  },
  {
    id: 'amber',
    name: 'Amber Gold',
    tagline: 'Warm obsidian gold',
    accentHex: '#d97706',
    accent2Hex: '#fbbf24',
    darkBgHex: '#110d08',
    lightBgHex: '#fdf9f2',
  },
  {
    id: 'ocean',
    name: 'Ocean Blue',
    tagline: 'Deep cobalt sky',
    accentHex: '#2563eb',
    accent2Hex: '#60a5fa',
    darkBgHex: '#080e18',
    lightBgHex: '#f4f8ff',
  },
];

const VALID_COLORS = new Set<string>(COLOR_THEMES.map((t) => t.id));

export function isValidColorTheme(value: unknown): value is ColorThemeId {
  return typeof value === 'string' && VALID_COLORS.has(value);
}

export function parseThemePref(raw: unknown): {
  mode: AppearanceMode;
  color: ColorThemeId;
} {
  if (typeof raw !== 'string') {
    return { mode: 'dark', color: 'teal' };
  }
  const [m, c] = raw.trim().toLowerCase().split(':');
  return {
    mode: m === 'light' ? 'light' : 'dark',
    color: isValidColorTheme(c) ? c : 'teal',
  };
}

export function serializeThemePref(mode: AppearanceMode, color: ColorThemeId): string {
  return `${mode}:${color}`;
}

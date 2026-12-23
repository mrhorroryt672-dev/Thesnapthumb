import { useMemo, useState } from 'react';
import { Check, Globe, Search, X } from 'lucide-react';
import { SITE_LANGUAGES, type SiteLanguage } from '../config/i18n';

interface LanguageSelectorProps {
  value: SiteLanguage;
  onChange: (lang: string) => void;
  compact?: boolean;
}

export function LanguageSelector({ value, onChange, compact = false }: LanguageSelectorProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SITE_LANGUAGES;
    return SITE_LANGUAGES.filter(
      (lang) =>
        lang.name.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.badge.toLowerCase().includes(q) ||
        lang.id.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search 59 languages (e.g., Hindi, Spanish, Arabic, Japanese)..."
          className="snap-input w-full pl-9 pr-9 py-2.5 text-xs"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear language search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div
        className={`grid gap-2 overflow-y-auto pr-1 ${
          compact
            ? 'grid-cols-1 sm:grid-cols-2 max-h-[280px]'
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-h-[340px]'
        }`}
      >
        {filtered.length === 0 ? (
          <div className="col-span-full rounded-xl border border-[var(--line)] bg-[var(--panel2)] p-6 text-center text-xs font-bold text-[var(--muted)]">
            No matching language found.
          </div>
        ) : (
          filtered.map((opt) => {
            const active = value === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange(opt.id)}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                  active
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent2)]/50'
                    : 'border-[var(--line)] bg-[var(--panel2)] hover:border-[var(--line-strong)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--text)] truncate" data-no-translate="true">
                    {opt.nativeName}
                  </div>
                  <div className="text-[11px] font-bold text-[var(--muted)] truncate" data-no-translate="true">
                    {opt.name} · {opt.badge}
                  </div>
                </div>
                {active && <Check className="h-4 w-4 text-[var(--accent2)] shrink-0" />}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

interface LanguageModalProps {
  open: boolean;
  value: SiteLanguage;
  translating?: boolean;
  onSelect: (lang: string) => void;
  onClose: () => void;
}

export function LanguageModal({
  open,
  value,
  translating = false,
  onSelect,
  onClose,
}: LanguageModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm snap-backdrop-enter"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Select website language"
        onClick={(e) => e.stopPropagation()}
        className="snap-card snap-modal-enter w-full max-w-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)] shrink-0">
              <Globe className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">
                Choose Language (59 Languages)
              </h2>
              <div className="text-xs font-bold text-[var(--muted)]">
                {translating
                  ? 'Translating app interface...'
                  : 'Translates the full interface instantly while keeping SnapThumb name & logo.'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close language picker"
            className="snap-secondary-btn grid h-9 w-9 place-items-center cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <LanguageSelector
          value={value}
          onChange={(next) => {
            onSelect(next);
            onClose();
          }}
        />
      </div>
    </div>
  );
}

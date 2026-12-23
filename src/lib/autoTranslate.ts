import { getLanguageOption } from '../config/i18n';

const CACHE_PREFIX = 'st_i18n_v1_';

interface NodeTrackState {
  source: string;
  appliedLang: string;
  translated: string;
}

const textNodeState = new WeakMap<Text, NodeTrackState>();
const attrState = new WeakMap<Element, Map<string, NodeTrackState>>();
const memoryCaches = new Map<string, Record<string, string>>();
const inFlightTranslations = new Map<string, Promise<void>>();
let activeLangEpoch = 0;
let activeTargetLang = 'en';

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'SVG',
  'CODE',
  'PRE',
  'TEXTAREA',
  'OPTION',
]);

const TRANSLATABLE_ATTRS = ['placeholder', 'aria-label', 'title'] as const;

function getCache(langId: string): Record<string, string> {
  let cache = memoryCaches.get(langId);
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${langId}`);
    cache = raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    cache = {};
  }
  memoryCaches.set(langId, cache);
  return cache;
}

function saveCache(langId: string, cache: Record<string, string>) {
  memoryCaches.set(langId, cache);
  try {
    const keys = Object.keys(cache);
    if (keys.length > 2500) {
      const trimmed: Record<string, string> = {};
      for (const k of keys.slice(-2000)) {
        trimmed[k] = cache[k];
      }
      memoryCaches.set(langId, trimmed);
      localStorage.setItem(`${CACHE_PREFIX}${langId}`, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(`${CACHE_PREFIX}${langId}`, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

function shouldSkipText(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 420) return true;
  if (/^[\d\s.,:%+\-–—/×·•=()[\]{}|@#!?$€₹£¥°]+$/.test(trimmed)) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^@[a-zA-Z0-9._-]+$/.test(trimmed)) return true;
  if (/^snapthumb$/i.test(trimmed)) return true;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return true;
  return false;
}

function isExcludedElement(el: Element | null): boolean {
  if (!el) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (
    el.closest(
      '[data-no-translate="true"], [translate="no"], code, pre, .font-mono',
    )
  ) {
    return true;
  }
  return false;
}

function preserveWhitespace(original: string, translatedCore: string): string {
  const lead = original.match(/^\s*/)?.[0] ?? '';
  const trail = original.match(/\s*$/)?.[0] ?? '';
  return `${lead}${translatedCore}${trail}`;
}

export function restoreDomToEnglish(root: HTMLElement = document.body): void {
  if (activeTargetLang !== 'en') {
    activeTargetLang = 'en';
    activeLangEpoch++;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  while (node) {
    const tracked = textNodeState.get(node);
    if (tracked && node.nodeValue === tracked.translated) {
      node.nodeValue = tracked.source;
      tracked.appliedLang = 'en';
      tracked.translated = tracked.source;
    }
    node = walker.nextNode() as Text | null;
  }

  const allEls = root.querySelectorAll('*');
  allEls.forEach((el) => {
    const attrMap = attrState.get(el);
    if (!attrMap) return;
    for (const [attrName, tracked] of attrMap.entries()) {
      if (el.getAttribute(attrName) === tracked.translated) {
        el.setAttribute(attrName, tracked.source);
        tracked.appliedLang = 'en';
        tracked.translated = tracked.source;
      }
    }
  });
}

async function fetchMissingTranslations(
  targetLang: string,
  missingStrings: string[],
): Promise<void> {
  if (missingStrings.length === 0) return;
  const cache = getCache(targetLang);
  const unique = Array.from(new Set(missingStrings)).filter((s) => !(s in cache));
  if (unique.length === 0) return;

  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 65) {
    chunks.push(unique.slice(i, i + 65));
  }

  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const res = await fetch('/api/i18n/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetLang, texts: chunk }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { translations?: Record<string, string> };
        if (data.translations) {
          Object.assign(cache, data.translations);
        }
      } catch {
        // Non-blocking fallback to source text
      }
    }),
  );

  saveCache(targetLang, cache);
}

export async function translateDomTree(
  langId: string,
  root: HTMLElement = document.body,
): Promise<void> {
  const langMeta = getLanguageOption(langId);
  if (langMeta.id === 'en' || langMeta.id === 'hinglish' || langMeta.translateCode === 'en') {
    restoreDomToEnglish(root);
    return;
  }

  const targetLang = langMeta.id;
  if (activeTargetLang !== targetLang) {
    activeTargetLang = targetLang;
    activeLangEpoch++;
  }
  const myEpoch = activeLangEpoch;
  const cache = getCache(targetLang);
  const missing: string[] = [];

  const textTargets: { node: Text; source: string; core: string }[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let cur = walker.nextNode() as Text | null;

  while (cur) {
    const parentEl = cur.parentElement;
    if (parentEl && !isExcludedElement(parentEl)) {
      const val = cur.nodeValue ?? '';
      let tracked = textNodeState.get(cur);

      if (!tracked) {
        if (!shouldSkipText(val)) {
          tracked = { source: val, appliedLang: 'en', translated: val };
          textNodeState.set(cur, tracked);
        }
      } else if (val !== tracked.translated && val !== tracked.source) {
        // React updated this text node dynamically
        tracked.source = val;
        tracked.appliedLang = 'en';
        tracked.translated = val;
      }

      if (tracked && !shouldSkipText(tracked.source)) {
        const core = tracked.source.trim();
        if (tracked.appliedLang !== targetLang || cur.nodeValue !== tracked.translated) {
          textTargets.push({ node: cur, source: tracked.source, core });
          if (!(core in cache)) {
            missing.push(core);
          }
        }
      }
    }
    cur = walker.nextNode() as Text | null;
  }

  const attrTargets: { el: Element; attr: string; source: string; core: string }[] = [];
  const els = root.querySelectorAll('input[placeholder], textarea[placeholder], [aria-label], [title]');
  els.forEach((el) => {
    if (el.closest('[data-no-translate="true"], [translate="no"]')) return;
    let map = attrState.get(el);
    if (!map) {
      map = new Map();
      attrState.set(el, map);
    }
    for (const attr of TRANSLATABLE_ATTRS) {
      const val = el.getAttribute(attr);
      if (!val) continue;
      let tracked = map.get(attr);
      if (!tracked) {
        if (!shouldSkipText(val)) {
          tracked = { source: val, appliedLang: 'en', translated: val };
          map.set(attr, tracked);
        }
      } else if (val !== tracked.translated && val !== tracked.source) {
        tracked.source = val;
        tracked.appliedLang = 'en';
        tracked.translated = val;
      }
      if (tracked && !shouldSkipText(tracked.source)) {
        const core = tracked.source.trim();
        if (tracked.appliedLang !== targetLang || el.getAttribute(attr) !== tracked.translated) {
          attrTargets.push({ el, attr, source: tracked.source, core });
          if (!(core in cache)) {
            missing.push(core);
          }
        }
      }
    }
  });

  if (missing.length > 0) {
    const key = `${targetLang}:${missing.slice(0, 5).join('|')}`;
    const existing = inFlightTranslations.get(key);
    if (existing) {
      await existing;
    } else {
      const req = fetchMissingTranslations(targetLang, missing).finally(() => {
        inFlightTranslations.delete(key);
      });
      inFlightTranslations.set(key, req);
      await req;
    }
  }

  if (myEpoch !== activeLangEpoch) return;

  const latestCache = getCache(targetLang);

  for (const item of textTargets) {
    const trCore = latestCache[item.core];
    if (!trCore) continue;
    const tracked = textNodeState.get(item.node);
    if (!tracked) continue;
    // Skip if node changed again while awaiting network
    if (item.node.nodeValue !== tracked.source && item.node.nodeValue !== tracked.translated) {
      continue;
    }
    const nextValue = preserveWhitespace(item.source, trCore);
    if (item.node.nodeValue !== nextValue) {
      item.node.nodeValue = nextValue;
    }
    tracked.appliedLang = targetLang;
    tracked.translated = nextValue;
  }

  for (const item of attrTargets) {
    const trCore = latestCache[item.core];
    if (!trCore) continue;
    const map = attrState.get(item.el);
    const tracked = map?.get(item.attr);
    if (!tracked) continue;
    const curVal = item.el.getAttribute(item.attr);
    if (curVal !== tracked.source && curVal !== tracked.translated) continue;
    if (curVal !== trCore) {
      item.el.setAttribute(item.attr, trCore);
    }
    tracked.appliedLang = targetLang;
    tracked.translated = trCore;
  }
}

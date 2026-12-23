import type { LiveFeedVideo } from '../types';

interface FeedCacheEntry {
  items: LiveFeedVideo[];
  fetchedAt: number;
}

const MEMORY_CACHE = new Map<string, FeedCacheEntry>();
const TTL_MS = 3 * 60 * 1000;

export function getCachedFeed(category: string): LiveFeedVideo[] | null {
  const entry = MEMORY_CACHE.get(category);
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > TTL_MS) {
    MEMORY_CACHE.delete(category);
    return null;
  }
  return entry.items;
}

export function setCachedFeed(category: string, items: LiveFeedVideo[]): void {
  MEMORY_CACHE.set(category, { items, fetchedAt: Date.now() });
}

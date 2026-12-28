import { normalizeName } from '../util.js';

export const DEFAULT_SUGGESTION_LIMIT = 12;
export const DEFAULT_SUGGESTION_TTL_MS = 5 * 60 * 1000;
export const DEFAULT_SUGGESTION_CACHE_LIMIT = 100;
export const MAX_SUGGESTION_QUERY_LENGTH = 140;

const HAN_PATTERN = /\p{Script=Han}/u;

export function cleanSearchQuery(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function containsHan(value) {
  return HAN_PATTERN.test(String(value ?? ''));
}

/** Single ASCII characters are rejected by mtgch; single Chinese characters work. */
export function isSearchableQuery(value) {
  const text = cleanSearchQuery(value);
  if (!text || text.length > MAX_SUGGESTION_QUERY_LENGTH) return false;
  return containsHan(text) || text.length >= 2;
}

function exactFaceMatch(value, key) {
  return String(value ?? '')
    .split(' // ')
    .some((face) => normalizeName(face) === key);
}

function rankSuggestion(suggestion, key) {
  if (normalizeName(suggestion.chinese) === key) return 0;
  if (normalizeName(suggestion.english) === key) return 1;
  if (exactFaceMatch(suggestion.chinese, key)) return 2;
  if (exactFaceMatch(suggestion.english, key)) return 3;
  return 4;
}

/**
 * Converts a raw name fragment into ranked, display-ready suggestions.
 * Aliases, old translations and pinyin are resolved by mtgch itself; this
 * module never stores or guesses any card names.
 */
export class NameSearch {
  constructor({
    client,
    now = () => Date.now(),
    limit = DEFAULT_SUGGESTION_LIMIT,
    cacheTtlMs = DEFAULT_SUGGESTION_TTL_MS,
    cacheLimit = DEFAULT_SUGGESTION_CACHE_LIMIT,
  } = {}) {
    if (!client) throw new TypeError('NameSearch 需要 client');
    this.client = client;
    this.now = now;
    this.limit = limit;
    this.cacheTtlMs = cacheTtlMs;
    this.cacheLimit = cacheLimit;
    this.cache = new Map();
    this.inFlight = new Map();
  }

  async suggest(query) {
    const text = cleanSearchQuery(query);
    if (!isSearchableQuery(text)) return { count: 0, items: [] };
    const key = normalizeName(text);
    const cached = this.#cacheGet(key);
    if (cached) return cloneResult(cached);

    let pending = this.inFlight.get(key);
    if (!pending) {
      pending = this.#request(text, key).finally(() => {
        this.inFlight.delete(key);
      });
      this.inFlight.set(key, pending);
    }
    return cloneResult(await pending);
  }

  async #request(text, key) {
    const response = await this.client.autocomplete(text, { limit: this.limit });
    const suggestions = [];
    const seen = new Set();
    for (const item of response.items ?? []) {
      const english = cleanSearchQuery(item?.name);
      if (!english) continue;
      const dedupeKey = normalizeName(english);
      if (!dedupeKey || seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const chinese = cleanSearchQuery(item?.translatedName);
      const display = chinese || english;
      const secondary = chinese && normalizeName(chinese) !== dedupeKey ? english : '';
      suggestions.push({ english, chinese, display, secondary });
    }
    suggestions.sort((a, b) => rankSuggestion(a, key) - rankSuggestion(b, key));
    const result = {
      count: Number.isFinite(response.count) ? response.count : suggestions.length,
      items: suggestions,
    };
    this.#cacheSet(key, result);
    return result;
  }

  clearCache() {
    this.cache.clear();
  }

  get cacheSize() {
    return this.cache.size;
  }

  #cacheGet(key) {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.cache.delete(key);
      return null;
    }
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }

  #cacheSet(key, value) {
    this.cache.delete(key);
    this.cache.set(key, {
      value,
      expiresAt: this.now() + this.cacheTtlMs,
    });
    while (this.cache.size > this.cacheLimit) {
      const oldest = this.cache.keys().next().value;
      this.cache.delete(oldest);
    }
  }
}

function cloneResult(result) {
  return {
    count: result.count,
    items: result.items.map((item) => ({ ...item })),
  };
}

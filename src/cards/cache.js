import { normalizeName } from '../util.js';

export const CACHE_KEY = 'endstep-zh:cards:v1';
export const CACHE_VERSION = 1;
export const HIT_TTL_MS = 24 * 60 * 60 * 1000;
export const MISS_TTL_MS = 30 * 60 * 1000;
export const UNTRANSLATED_TTL_MS = 30 * 60 * 1000;
export const NEGATIVE_TTL_MS = 30 * 60 * 1000;
export const DEFAULT_CACHE_LIMIT = 1000;

function isRecord(value) {
  return Boolean(value) && typeof value === 'object';
}

/**
 * A small, versioned LRU cache for card lookups. A cache entry is keyed by the
 * requested English name and stores the resolved value plus its expiry.
 */
export class CardCache {
  constructor({
    store,
    now = () => Date.now(),
    limit = DEFAULT_CACHE_LIMIT,
    saveDelayMs = 250,
    onError = () => {},
  }) {
    this.store = store;
    this.now = now;
    this.limit = limit;
    this.saveDelayMs = saveDelayMs;
    this.onError = onError;
    this.entries = new Map();
    this.dirty = false;
    this.saveTimer = null;
    this.savePromise = null;
  }

  async load() {
    if (!this.store) return;
    let raw;
    try {
      raw = await this.store.get(CACHE_KEY, null);
    } catch (error) {
      this.onError(error);
      return;
    }
    if (typeof raw !== 'string' || !raw) return;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (!isRecord(parsed) || parsed.version !== CACHE_VERSION || !isRecord(parsed.entries)) {
      return;
    }
    const now = this.now();
    for (const [key, entry] of Object.entries(parsed.entries)) {
      if (
        !isRecord(entry) ||
        typeof entry.expiresAt !== 'number' ||
        entry.expiresAt <= now ||
        !isRecord(entry.value)
      ) {
        continue;
      }
      this.entries.set(key, {
        value: entry.value,
        expiresAt: entry.expiresAt,
        lastUsed: Number(entry.lastUsed) || now,
      });
    }
    this.enforceLimit();
  }

  get(name) {
    const key = normalizeName(name);
    if (!key) return null;
    const entry = this.entries.get(key);
    if (!entry) return null;
    const now = this.now();
    if (entry.expiresAt <= now) {
      this.entries.delete(key);
      this.markDirty();
      return null;
    }
    entry.lastUsed = now;
    return entry.value;
  }

  set(name, value) {
    const key = normalizeName(name);
    if (!key || !isRecord(value)) return;
    const now = this.now();
    this.entries.set(key, {
      value,
      expiresAt: now + ttlFor(value),
      lastUsed: now,
    });
    this.enforceLimit();
    this.markDirty();
  }

  delete(name) {
    const key = normalizeName(name);
    if (this.entries.delete(key)) this.markDirty();
  }

  clear() {
    this.entries.clear();
    this.markDirty();
    return this.flush();
  }

  get size() {
    return this.entries.size;
  }

  enforceLimit() {
    if (this.entries.size <= this.limit) return;
    const sorted = [...this.entries].sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (let index = 0; index < sorted.length - this.limit; index += 1) {
      this.entries.delete(sorted[index][0]);
    }
  }

  markDirty() {
    if (!this.store) return;
    this.dirty = true;
    if (this.saveTimer !== null) return;
    const schedule = typeof setTimeout === 'function' ? setTimeout : null;
    if (!schedule) return;
    this.saveTimer = schedule(() => {
      this.saveTimer = null;
      this.flush().catch((error) => this.onError(error));
    }, this.saveDelayMs);
  }

  serialize() {
    const entries = {};
    for (const [key, entry] of this.entries) {
      entries[key] = {
        value: entry.value,
        expiresAt: entry.expiresAt,
        lastUsed: entry.lastUsed,
      };
    }
    return JSON.stringify({ version: CACHE_VERSION, entries });
  }

  async flush() {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.store) {
      this.dirty = false;
      return;
    }
    if (this.savePromise) {
      await this.savePromise;
      if (this.dirty) return this.flush();
      return;
    }
    this.dirty = false;
    const payload = this.serialize();
    this.savePromise = Promise.resolve()
      .then(() => this.store.set(CACHE_KEY, payload))
      .catch((error) => {
        this.dirty = true;
        this.onError(error);
      })
      .finally(() => {
        this.savePromise = null;
      });
    await this.savePromise;
  }
}

function ttlFor(value) {
  switch (value.status) {
    case 'ok':
      return HIT_TTL_MS;
    case 'untranslated':
      return UNTRANSLATED_TTL_MS;
    case 'missing':
    case 'ambiguous':
      return NEGATIVE_TTL_MS;
    default:
      return MISS_TTL_MS;
  }
}

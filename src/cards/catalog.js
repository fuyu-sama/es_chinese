import { normalizeName, safeError } from '../util.js';
import {
  buildRecords,
  resolutionToValue,
  resolveName,
} from './records.js';
import { buildSearchUrl } from './mtgch.js';

export const DEFAULT_BATCH_SIZE = 20;
export const DEFAULT_MAX_URL_LENGTH = 6000;

/**
 * Deduplicates misses, batches lookups, and applies exact-name resolution.
 * Error results are never cached so a later interaction can retry them.
 */
export class CardCatalog {
  constructor({
    client,
    cache,
    now = () => Date.now(),
    batchSize = DEFAULT_BATCH_SIZE,
    maxUrlLength = DEFAULT_MAX_URL_LENGTH,
    onChange = () => {},
  }) {
    if (!client) throw new TypeError('CardCatalog 需要 client');
    if (!cache) throw new TypeError('CardCatalog 需要 cache');
    this.client = client;
    this.cache = cache;
    this.now = now;
    this.batchSize = batchSize;
    this.maxUrlLength = maxUrlLength;
    this.onChange = onChange;
    this.queue = [];
    this.queued = new Set();
    this.waiters = new Map();
    this.running = false;
    this.scheduled = false;
    this.stats = {
      requests: 0,
      lookups: 0,
      cacheHits: 0,
      failures: 0,
      lastError: null,
      lastSuccessAt: 0,
    };
  }

  async lookup(name) {
    const displayName = String(name ?? '').replace(/\s+/g, ' ').trim();
    const key = normalizeName(displayName);
    if (!key) return { status: 'missing' };
    this.stats.lookups += 1;

    const cached = this.cache.get(key);
    if (cached) {
      this.stats.cacheHits += 1;
      this.#notify();
      return cached;
    }

    return new Promise((resolve) => {
      let waiter = this.waiters.get(key);
      if (!waiter) {
        waiter = { key, name: displayName, resolvers: [] };
        this.waiters.set(key, waiter);
        this.queue.push(key);
        this.queued.add(key);
      }
      waiter.resolvers.push(resolve);
      this.#schedule();
    });
  }

  async clearCache() {
    await this.cache.clear();
    this.#notify();
  }

  /** Surface a manager/environment problem before any card name is looked up. */
  noteError(code, message) {
    this.stats.lastError = { code, message, at: this.now() };
    this.#notify();
  }

  #schedule() {
    if (this.running || this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      this.#drain().catch((error) => {
        console.warn('[Endstep 中文汉化] 卡牌查询队列异常:', error);
        this.running = false;
      });
    });
  }

  async #drain() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length > 0) {
        const batch = this.#takeBatch();
        if (batch.length === 0) break;
        await this.#processBatch(batch);
      }
    } finally {
      this.running = false;
      if (this.queue.length > 0) this.#schedule();
    }
  }

  #takeBatch() {
    const batch = [];
    while (this.queue.length > 0) {
      const key = this.queue[0];
      const waiter = this.waiters.get(key);
      if (!waiter) {
        this.queue.shift();
        this.queued.delete(key);
        continue;
      }
      if (batch.length > 0) {
        const candidate = [...batch, waiter.name];
        let url;
        try {
          url = buildSearchUrl(candidate, { baseUrl: this.client.baseUrl });
        } catch {
          break;
        }
        if (batch.length >= this.batchSize || url.length > this.maxUrlLength) break;
      }
      batch.push(waiter.name);
      this.queue.shift();
      this.queued.delete(key);
    }
    return batch;
  }

  async #processBatch(names) {
    const keys = names.map((name) => normalizeName(name));
    const waiters = keys.map((key) => this.waiters.get(key)).filter(Boolean);
    if (waiters.length === 0) return;
    const requestedNames = waiters.map((waiter) => waiter.name);

    let items;
    try {
      items = await this.client.search(requestedNames);
      this.stats.requests += 1;
      this.stats.lastSuccessAt = this.now();
    } catch (error) {
      const status = Number(error?.status) || 0;
      const splitOnHttpError = status === 400 || status === 414 || status === 422;
      if (splitOnHttpError && requestedNames.length > 1) {
        const middle = Math.ceil(keys.length / 2);
        // Process the halves directly. Re-queuing them would let the next
        // #takeBatch call combine them again and loop on the same 400.
        await this.#processBatch(requestedNames.slice(0, middle));
        await this.#processBatch(requestedNames.slice(middle));
        return;
      }
      this.stats.failures += waiters.length;
      this.stats.lastError = {
        code: error?.code ?? 'unknown',
        message: safeError(error),
        at: this.now(),
      };
      for (const waiter of waiters) {
        this.waiters.delete(waiter.key);
        const value = {
          status: 'error',
          error: {
            code: error?.code ?? 'unknown',
            retryable: Boolean(error?.retryable),
          },
        };
        for (const resolve of waiter.resolvers) resolve(value);
      }
      this.#notify();
      return;
    }

    const records = buildRecords(items);
    for (const waiter of waiters) {
      const value = resolutionToValue(resolveName(records, waiter.name));
      this.cache.set(waiter.key, value);
      this.waiters.delete(waiter.key);
      if (value.status === 'error') this.stats.failures += 1;
      for (const resolve of waiter.resolvers) resolve(value);
    }
    this.#notify();
  }

  #notify() {
    try {
      this.onChange(this.status());
    } catch {
      // A presentation callback must never stop card lookups.
    }
  }

  status() {
    return {
      ...this.stats,
      cacheEntries: this.cache.size,
      queued: this.waiters.size,
      pausedUntil: this.client.status?.pauseUntil ?? 0,
    };
  }
}

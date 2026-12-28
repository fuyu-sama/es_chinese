import { sleep } from '../util.js';

export const MTGCH_API_BASE = 'https://mtgch.com/api/v2';
export const DEFAULT_MIN_INTERVAL_MS = 1100;
export const DEFAULT_MAX_ATTEMPTS = 3;
export const DEFAULT_RETRY_AFTER_MS = 30_000;
export const DEFAULT_MAX_RETRY_AFTER_MS = 5_000;
export const DEFAULT_AUTOCOMPLETE_LIMIT = 12;
export const MAX_AUTOCOMPLETE_LIMIT = 50;

export class MtgchError extends Error {
  constructor(message, {
    code = 'mtgch_error',
    status = 0,
    retryable = false,
    retryAfterMs = 0,
    cause,
  } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'MtgchError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
  }
}

/**
 * Card names are sent as quoted exact-match terms. Quotes and backslashes are
 * escaped for the search parser; a name the parser still rejects is handled by
 * the catalog's single-name fallback.
 */
export function escapeQueryName(name) {
  return String(name ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
}

export function buildSearchQuery(names) {
  return names.map((name) => `!"${escapeQueryName(name)}"`).join(' OR ');
}

export function buildSearchUrl(names, { baseUrl = MTGCH_API_BASE } = {}) {
  if (!Array.isArray(names) || names.length === 0) {
    throw new TypeError('至少需要一个牌名');
  }
  const query = buildSearchQuery(names);
  const parameters = new URLSearchParams({
    q: query,
    view: '0',
    unique: 'oracle_id',
    page_size: '100',
  });
  return `${baseUrl}/result?${parameters.toString()}`;
}

/**
 * The name-only autocomplete view returns compact canonical English and
 * translated names. It accepts a raw fragment, including Chinese names,
 * recorded aliases, pinyin and pinyin initials.
 */
export function buildAutocompleteUrl(query, {
  baseUrl = MTGCH_API_BASE,
  limit = DEFAULT_AUTOCOMPLETE_LIMIT,
} = {}) {
  const text = String(query ?? '').replace(/\s+/g, ' ').trim();
  if (!text) throw new TypeError('至少需要一个牌名或别称片段');
  const requestedLimit = Number(limit);
  const pageSize = Number.isFinite(requestedLimit)
    ? Math.min(MAX_AUTOCOMPLETE_LIMIT, Math.max(1, Math.trunc(requestedLimit)))
    : DEFAULT_AUTOCOMPLETE_LIMIT;
  const parameters = new URLSearchParams({
    q: text,
    view: 'name',
    page_size: String(pageSize),
  });
  return `${baseUrl}/autocomplete?${parameters.toString()}`;
}

export function parseRetryAfter(value, now = Date.now()) {
  if (value === undefined || value === null || value === '') return 0;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric >= 0) return Math.round(numeric * 1000);
  const timestamp = Date.parse(String(value));
  if (Number.isFinite(timestamp)) return Math.max(0, timestamp - now);
  return 0;
}

function headerValue(headers, name) {
  if (!headers) return undefined;
  if (typeof headers.get === 'function') {
    const direct = headers.get(name);
    if (direct !== undefined) return direct;
    const wanted = name.toLowerCase();
    for (const [key, value] of headers.entries()) {
      if (String(key).toLowerCase() === wanted) return value;
    }
    return undefined;
  }
  if (typeof headers === 'object') {
    const wanted = name.toLowerCase();
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === wanted) return value;
    }
  }
  return undefined;
}

export class MtgchClient {
  constructor({
    transport,
    now = () => Date.now(),
    wait = sleep,
    minIntervalMs = DEFAULT_MIN_INTERVAL_MS,
    maxAttempts = DEFAULT_MAX_ATTEMPTS,
    timeoutMs = 15_000,
    backoffMs = 700,
    cooldownMs = 10_000,
    maxRetryAfterMs = DEFAULT_MAX_RETRY_AFTER_MS,
    baseUrl = MTGCH_API_BASE,
  } = {}) {
    if (typeof transport !== 'function') {
      throw new TypeError('MtgchClient 需要 transport');
    }
    this.transport = transport;
    this.now = now;
    this.wait = wait;
    this.minIntervalMs = minIntervalMs;
    this.maxAttempts = Math.max(1, maxAttempts);
    this.timeoutMs = timeoutMs;
    this.backoffMs = backoffMs;
    this.cooldownMs = cooldownMs;
    this.maxRetryAfterMs = maxRetryAfterMs;
    this.baseUrl = baseUrl;
    this.lastAttemptAt = -Infinity;
    this.pauseUntil = 0;
    this.highPriorityQueue = [];
    this.normalPriorityQueue = [];
    this.pumping = false;
  }

  get status() {
    return {
      pauseUntil: this.pauseUntil,
      paused: this.pauseUntil > this.now(),
    };
  }

  async search(names, { priority = 'normal' } = {}) {
    if (!Array.isArray(names) || names.length === 0) return [];
    const url = buildSearchUrl(names, { baseUrl: this.baseUrl });
    return this.#request(url, {
      priority,
      parse: (response) => this.#parseSearchResponse(response),
    });
  }

  async autocomplete(query, { limit = DEFAULT_AUTOCOMPLETE_LIMIT } = {}) {
    const url = buildAutocompleteUrl(query, { baseUrl: this.baseUrl, limit });
    return this.#request(url, {
      priority: 'high',
      parse: (response) => this.#parseAutocompleteResponse(response),
    });
  }

  async #request(url, { priority, parse }) {
    let attempt = 1;
    let lastError;

    while (attempt <= this.maxAttempts) {
      let response;
      try {
        response = await this.#enqueue(url, priority);
      } catch (error) {
        lastError = new MtgchError('无法连接 mtgch', {
          code: 'network',
          retryable: true,
          cause: error,
        });
        if (attempt < this.maxAttempts) {
          this.#backoff(attempt, this.backoffMs);
          attempt += 1;
          continue;
        }
        this.#backoff(0, this.cooldownMs);
        throw lastError;
      }

      const status = Number(response?.status) || 0;
      if (status === 200) return parse(response);

      if (status === 429) {
        const header = headerValue(response.headers, 'retry-after');
        const retryAfterMs = parseRetryAfter(header, this.now()) || DEFAULT_RETRY_AFTER_MS;
        this.pauseUntil = Math.max(this.pauseUntil, this.now() + retryAfterMs);
        lastError = new MtgchError('mtgch 请求过于频繁', {
          code: 'rate_limited',
          status,
          retryable: true,
          retryAfterMs,
        });
        if (attempt < this.maxAttempts && retryAfterMs <= this.maxRetryAfterMs) {
          attempt += 1;
          continue;
        }
        throw lastError;
      }

      if (status >= 500) {
        lastError = new MtgchError(`mtgch 暂时不可用（HTTP ${status}）`, {
          code: 'server',
          status,
          retryable: true,
        });
        if (attempt < this.maxAttempts) {
          this.#backoff(attempt, this.backoffMs);
          attempt += 1;
          continue;
        }
        this.#backoff(0, this.cooldownMs);
        throw lastError;
      }

      throw new MtgchError(`mtgch 拒绝了请求（HTTP ${status}）`, {
        code: 'http',
        status,
        retryable: false,
      });
    }

    throw lastError ?? new MtgchError('mtgch 请求失败', { code: 'network', retryable: true });
  }

  #parseJson(response) {
    let parsed;
    try {
      parsed = JSON.parse(String(response.text ?? ''));
    } catch (error) {
      throw new MtgchError('mtgch 返回了无法解析的内容', {
        code: 'invalid_response',
        retryable: false,
        cause: error,
      });
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new MtgchError('mtgch 返回了无法解析的内容', {
        code: 'invalid_response',
        retryable: false,
      });
    }
    return parsed;
  }

  #parseSearchResponse(response) {
    const parsed = this.#parseJson(response);
    if (!parsed || !Array.isArray(parsed.items)) {
      throw new MtgchError('mtgch 响应缺少 items', {
        code: 'invalid_response',
        retryable: false,
      });
    }
    return parsed.items;
  }

  #parseAutocompleteResponse(response) {
    const parsed = this.#parseJson(response);
    if (!parsed || !Array.isArray(parsed.items)) {
      throw new MtgchError('mtgch 响应缺少 items', {
        code: 'invalid_response',
        retryable: false,
      });
    }
    const items = [];
    for (const item of parsed.items) {
      if (!item || typeof item !== 'object') continue;
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      if (!name) continue;
      const translatedName = typeof item.translated_name === 'string'
        ? item.translated_name.trim()
        : '';
      items.push({ name, translatedName });
    }
    return {
      count: Number.isFinite(parsed.count) ? parsed.count : items.length,
      items,
    };
  }

  #enqueue(url, priority = 'normal') {
    return new Promise((resolve, reject) => {
      const queue = priority === 'high' ? this.highPriorityQueue : this.normalPriorityQueue;
      queue.push({ url, resolve, reject });
      this.#pump();
    });
  }

  async #pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.highPriorityQueue.length > 0 || this.normalPriorityQueue.length > 0) {
        const now = this.now();
        const slot = Math.max(this.pauseUntil, this.lastAttemptAt + this.minIntervalMs);
        if (slot > now) {
          await this.wait(slot - now);
          continue;
        }
        const queue = this.highPriorityQueue.length > 0
          ? this.highPriorityQueue
          : this.normalPriorityQueue;
        const job = queue.shift();
        this.lastAttemptAt = this.now();
        try {
          const response = await this.transport({
            method: 'GET',
            url: job.url,
            headers: { Accept: 'application/json' },
            timeout: this.timeoutMs,
          });
          job.resolve(response);
        } catch (error) {
          job.reject(error);
        }
      }
    } finally {
      this.pumping = false;
      if (this.highPriorityQueue.length > 0 || this.normalPriorityQueue.length > 0) this.#pump();
    }
  }

  #backoff(attempt, base) {
    if (!base) return;
    const delay = Math.round(base * 2 ** Math.max(0, attempt - 1));
    this.pauseUntil = Math.max(this.pauseUntil, this.now() + delay);
  }
}

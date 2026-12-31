// ==UserScript==
// @name         Endstep 中文汉化
// @name:en      Endstep Chinese Localization
// @namespace    https://endstep.cc/
// @version      1.2.18
// @description  将 endstep.cc 的主要界面与卡牌名称译为简体中文，卡牌规则文本实时取自 mtgch。
// @author       Endstep 中文汉化
// @match        https://endstep.cc/*
// @run-at       document-start
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM.xmlHttpRequest
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.registerMenuCommand
// @connect      mtgch.com
// ==/UserScript==

(() => {
  // src/util.js
  function normalizeName(value) {
    return String(value ?? "").normalize("NFKC").replace(/[\u2018\u2019\u02bc]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function phraseKey(value) {
    return String(value ?? "").replace(/\s+/g, " ").trim();
  }
  function replacePreservingWhitespace(original, replacement) {
    const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(original);
    if (!match) return replacement;
    return `${match[1]}${replacement}${match[3]}`;
  }
  function isPlausibleCardName(value) {
    const text = String(value ?? "").replace(/\s+/g, " ").trim();
    return text.length > 0 && text.length <= 140 && !/[\r\n]/.test(text);
  }
  function clamp(value, minimum, maximum) {
    return Math.min(Math.max(value, minimum), maximum);
  }
  function parseHeaders(rawHeaders) {
    const headers = /* @__PURE__ */ new Map();
    for (const line of String(rawHeaders ?? "").split(/\r?\n/)) {
      const separator = line.indexOf(":");
      if (separator <= 0) continue;
      headers.set(
        line.slice(0, separator).trim().toLowerCase(),
        line.slice(separator + 1).trim()
      );
    }
    return headers;
  }
  function sleep(milliseconds, signal) {
    const delay = Math.max(0, Number(milliseconds) || 0);
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, delay);
      if (signal?.aborted) {
        clearTimeout(timer);
        resolve();
        return;
      }
      signal?.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
    });
  }
  function safeError(error) {
    if (error instanceof Error) return error.message;
    return String(error ?? "Unknown error");
  }

  // src/gm.js
  var MODERN_METHODS = {
    GM_xmlhttpRequest: "xmlHttpRequest",
    GM_getValue: "getValue",
    GM_setValue: "setValue",
    GM_registerMenuCommand: "registerMenuCommand"
  };
  function legacyFunction(name) {
    switch (name) {
      case "GM_xmlhttpRequest":
        return typeof GM_xmlhttpRequest === "function" ? GM_xmlhttpRequest : null;
      case "GM_getValue":
        return typeof GM_getValue === "function" ? GM_getValue : null;
      case "GM_setValue":
        return typeof GM_setValue === "function" ? GM_setValue : null;
      case "GM_registerMenuCommand":
        return typeof GM_registerMenuCommand === "function" ? GM_registerMenuCommand : null;
      default:
        return null;
    }
  }
  function modernFunction(name) {
    const method = MODERN_METHODS[name];
    if (!method) return null;
    let gm = null;
    try {
      gm = typeof GM !== "undefined" ? GM : globalThis.GM;
    } catch {
      gm = globalThis.GM;
    }
    const candidate = gm?.[method];
    return typeof candidate === "function" ? candidate.bind(gm) : null;
  }
  function managerFunction(name) {
    const legacy = legacyFunction(name);
    if (legacy) return legacy;
    const globalCandidate = globalThis[name];
    if (typeof globalCandidate === "function") return globalCandidate;
    return modernFunction(name);
  }
  function hasGmXhr() {
    return Boolean(managerFunction("GM_xmlhttpRequest"));
  }
  function gmGetValue(key, fallback) {
    const fn = managerFunction("GM_getValue");
    if (!fn) return fallback;
    try {
      return fn(key, fallback);
    } catch {
      return fallback;
    }
  }
  function gmSetValue(key, value) {
    const fn = managerFunction("GM_setValue");
    if (!fn) return false;
    try {
      const result = fn(key, value);
      if (result && typeof result.catch === "function") {
        result.catch((error) => reportManagerFailure("保存设置失败", error));
      }
      return true;
    } catch (error) {
      reportManagerFailure("保存设置失败", error);
      return false;
    }
  }
  function gmRegisterMenuCommand(label, callback) {
    const fn = managerFunction("GM_registerMenuCommand");
    if (!fn) return false;
    try {
      fn(label, callback);
      return true;
    } catch (error) {
      reportManagerFailure("注册菜单失败", error);
      return false;
    }
  }
  function reportManagerFailure(message, error) {
    console.warn(`[Endstep 中文汉化] ${message}:`, error);
  }
  function gmXhrTransport(options) {
    return new Promise((resolve, reject) => {
      const fn = managerFunction("GM_xmlhttpRequest");
      if (!fn) {
        reject(new Error("GM_xmlhttpRequest 不可用"));
        return;
      }
      try {
        fn({
          method: options.method ?? "GET",
          url: options.url,
          headers: options.headers ?? {},
          timeout: options.timeout ?? 15e3,
          onload(response) {
            resolve({
              status: response.status,
              headers: parseHeaders(response.responseHeaders),
              text: response.responseText ?? ""
            });
          },
          onerror(response) {
            reject(new Error(response?.error || "网络请求失败"));
          },
          ontimeout() {
            reject(new Error("网络请求超时"));
          },
          onabort() {
            reject(new Error("网络请求已取消"));
          }
        });
      } catch (error) {
        reject(error);
      }
    });
  }
  function gmStore() {
    return {
      get(key, fallback) {
        return gmGetValue(key, fallback);
      },
      set(key, value) {
        return gmSetValue(key, value);
      }
    };
  }

  // src/settings.js
  var SETTINGS_KEY = "endstep-zh:settings:v1";
  var DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    ui: true,
    cardNames: true,
    cardText: true,
    cardSearch: true
  });
  function asBoolean(value, fallback) {
    return typeof value === "boolean" ? value : fallback;
  }
  function normalizeSettings(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    return {
      enabled: asBoolean(source.enabled, DEFAULT_SETTINGS.enabled),
      ui: asBoolean(source.ui, DEFAULT_SETTINGS.ui),
      cardNames: asBoolean(source.cardNames, DEFAULT_SETTINGS.cardNames),
      cardText: asBoolean(source.cardText, DEFAULT_SETTINGS.cardText),
      cardSearch: asBoolean(source.cardSearch, DEFAULT_SETTINGS.cardSearch)
    };
  }
  function parseStoredSettings(raw) {
    if (typeof raw !== "string" || raw.trim() === "") return { ...DEFAULT_SETTINGS };
    try {
      return normalizeSettings(JSON.parse(raw));
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }
  function serializeSettings(settings) {
    return JSON.stringify(normalizeSettings(settings));
  }

  // src/cards/cache.js
  var CACHE_KEY = "endstep-zh:cards:v1";
  var CACHE_VERSION = 1;
  var HIT_TTL_MS = 24 * 60 * 60 * 1e3;
  var MISS_TTL_MS = 30 * 60 * 1e3;
  var UNTRANSLATED_TTL_MS = 30 * 60 * 1e3;
  var NEGATIVE_TTL_MS = 30 * 60 * 1e3;
  var DEFAULT_CACHE_LIMIT = 1e3;
  function isRecord(value) {
    return Boolean(value) && typeof value === "object";
  }
  var CardCache = class {
    constructor({
      store,
      now = () => Date.now(),
      limit = DEFAULT_CACHE_LIMIT,
      saveDelayMs = 250,
      onError = () => {
      }
    }) {
      this.store = store;
      this.now = now;
      this.limit = limit;
      this.saveDelayMs = saveDelayMs;
      this.onError = onError;
      this.entries = /* @__PURE__ */ new Map();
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
      if (typeof raw !== "string" || !raw) return;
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
        if (!isRecord(entry) || typeof entry.expiresAt !== "number" || entry.expiresAt <= now || !isRecord(entry.value)) {
          continue;
        }
        this.entries.set(key, {
          value: entry.value,
          expiresAt: entry.expiresAt,
          lastUsed: Number(entry.lastUsed) || now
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
        lastUsed: now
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
      const schedule = typeof setTimeout === "function" ? setTimeout : null;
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
          lastUsed: entry.lastUsed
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
      this.savePromise = Promise.resolve().then(() => this.store.set(CACHE_KEY, payload)).catch((error) => {
        this.dirty = true;
        this.onError(error);
      }).finally(() => {
        this.savePromise = null;
      });
      await this.savePromise;
    }
  };
  function ttlFor(value) {
    switch (value.status) {
      case "ok":
        return HIT_TTL_MS;
      case "untranslated":
        return UNTRANSLATED_TTL_MS;
      case "missing":
      case "ambiguous":
        return NEGATIVE_TTL_MS;
      default:
        return MISS_TTL_MS;
    }
  }

  // src/cards/records.js
  function isObject(value) {
    return Boolean(value) && typeof value === "object";
  }
  function normalizePrintedText(text) {
    if (typeof text !== "string") return null;
    return text.replace(/\\r\\n|\\n|\\r/g, "\n");
  }
  function firstText(...values) {
    for (const value of values) {
      if (typeof value === "string" && value.trim() !== "") return value;
    }
    return null;
  }
  function buildFace(raw, index, isMulti, fullEnglishName) {
    const oracle = isObject(raw.zhs_oracle) ? raw.zhs_oracle : null;
    const card = isObject(raw.zhs_card) ? raw.zhs_card : null;
    const fallbackEnglishName = isMulti ? firstText(
      raw.face_name,
      String(fullEnglishName ?? "").split(" // ")[index],
      raw.name
    ) : firstText(raw.face_name, raw.name, fullEnglishName);
    const enName = fallbackEnglishName ?? "";
    const enType = firstText(raw.type_line) ?? "";
    const enText = normalizePrintedText(firstText(raw.oracle_text, raw.printed_text)) ?? "";
    const oracleName = firstText(
      oracle?.face_name,
      isMulti ? null : oracle?.name
    );
    const cardName = firstText(
      card?.face_name,
      isMulti ? null : card?.name
    );
    const nameSource = oracleName ? "oracle" : cardName ? "printed" : "english";
    const oracleType = firstText(oracle?.type_line);
    const cardType = firstText(card?.type_line);
    const typeSource = oracleType ? "oracle" : cardType ? "printed" : "english";
    const oracleText = normalizePrintedText(firstText(oracle?.oracle_text));
    const cardText = normalizePrintedText(firstText(card?.printed_text));
    const textSource = oracleText ? "oracle" : cardText ? "printed" : "english";
    const flavorText = normalizePrintedText(firstText(
      isObject(raw.zhs_flavor) ? raw.zhs_flavor.flavor_text : null,
      card?.flavor_text
    ));
    return {
      enName,
      enType,
      enText,
      zhName: firstText(oracleName, cardName, enName) ?? enName,
      zhType: firstText(oracleType, cardType, enType) ?? enType,
      zhText: firstText(oracleText, cardText, enText) ?? enText,
      zhFlavor: flavorText,
      sources: {
        name: nameSource,
        type: typeSource,
        text: textSource
      },
      hasZh: Boolean(oracleName || cardName || oracleType || cardType || oracleText || cardText)
    };
  }
  function buildRecord(raw) {
    if (!isObject(raw) || typeof raw.name !== "string" || raw.name.trim() === "") return null;
    const rawFaces = [raw, ...Array.isArray(raw.other_faces) ? raw.other_faces : []].filter((face) => isObject(face) && typeof face.name === "string");
    if (rawFaces.length === 0) return null;
    const isMulti = rawFaces.length > 1 || raw.name.includes(" // ");
    const faces = rawFaces.map((face, index) => buildFace(face, index, isMulti, raw.name));
    const oracle = isObject(raw.zhs_oracle) ? raw.zhs_oracle : null;
    const card = isObject(raw.zhs_card) ? raw.zhs_card : null;
    const translatedFullName = firstText(oracle?.name, card?.name);
    const hasZh = Boolean(translatedFullName) || faces.some((face) => face.hasZh);
    const usedPrinted = faces.some(
      (face) => face.sources.name === "printed" || face.sources.type === "printed" || face.sources.text === "printed"
    );
    const usedOracle = faces.some(
      (face) => face.sources.name === "oracle" || face.sources.type === "oracle" || face.sources.text === "oracle"
    );
    return {
      en: raw.name,
      zh: translatedFullName ?? raw.name,
      oracleId: typeof raw.oracle_id === "string" ? raw.oracle_id : null,
      scryfallId: typeof raw.scryfall_id === "string" ? raw.scryfall_id : null,
      faces,
      hasZh,
      zhSource: usedOracle && usedPrinted ? "mixed" : usedPrinted ? "printed" : usedOracle ? "oracle" : "none"
    };
  }
  function buildRecords(items) {
    if (!Array.isArray(items)) return [];
    const unique = /* @__PURE__ */ new Map();
    for (const item of items) {
      const record = buildRecord(item);
      if (!record) continue;
      const key = `${record.oracleId ?? record.scryfallId ?? record.en}|${normalizeName(record.en)}`;
      const previous = unique.get(key);
      if (!previous || !previous.hasZh && record.hasZh) unique.set(key, record);
    }
    return [...unique.values()];
  }
  function resolveName(records, requestedName) {
    const key = normalizeName(requestedName);
    if (!key) return null;
    const fullMatches = records.filter((record) => normalizeName(record.en) === key);
    if (fullMatches.length === 1) {
      return { record: fullMatches[0], faceIndex: null, match: "full" };
    }
    if (fullMatches.length > 1) return { ambiguous: true, reason: "full-name" };
    const aliases = [];
    for (const record of records) {
      record.faces.forEach((face, faceIndex) => {
        if (normalizeName(face.enName) === key) aliases.push({ record, faceIndex });
      });
    }
    if (aliases.length === 1) {
      const alias = aliases[0];
      return { ...alias, match: "face" };
    }
    if (aliases.length > 1) return { ambiguous: true, reason: "face-name" };
    return null;
  }
  function resolutionToValue(resolution) {
    if (!resolution) return { status: "missing" };
    if (resolution.ambiguous) return { status: "ambiguous", reason: resolution.reason ?? null };
    if (!resolution.record.hasZh) {
      return {
        status: "untranslated",
        record: resolution.record,
        faceIndex: resolution.faceIndex
      };
    }
    return {
      status: "ok",
      record: resolution.record,
      faceIndex: resolution.faceIndex
    };
  }
  function translatedLabel(value) {
    if (!value || value.status !== "ok" || !value.record) return null;
    const { record, faceIndex } = value;
    if (faceIndex === null || faceIndex === void 0) return record.zh;
    const face = record.faces[faceIndex];
    return face?.zhName ?? null;
  }
  function displayFaces(value) {
    if (!value?.record) return [];
    const { record, faceIndex } = value;
    if (faceIndex === null || faceIndex === void 0) {
      return record.faces.map((face2, index) => ({ ...face2, index }));
    }
    const face = record.faces[faceIndex];
    return face ? [{ ...face, index: faceIndex }] : [];
  }
  function untranslatedFields(face) {
    if (!face) return [];
    const fields = [];
    if (face.sources.name === "english") fields.push("牌名");
    if (face.sources.type === "english" && face.enType) fields.push("类别");
    if (face.sources.text === "english" && face.enText) fields.push("规则文本");
    return fields;
  }

  // src/cards/mtgch.js
  var MTGCH_API_BASE = "https://mtgch.com/api/v2";
  var DEFAULT_MIN_INTERVAL_MS = 1100;
  var DEFAULT_MAX_ATTEMPTS = 3;
  var DEFAULT_RETRY_AFTER_MS = 3e4;
  var DEFAULT_MAX_RETRY_AFTER_MS = 5e3;
  var DEFAULT_AUTOCOMPLETE_LIMIT = 12;
  var MAX_AUTOCOMPLETE_LIMIT = 50;
  var MtgchError = class extends Error {
    constructor(message, {
      code = "mtgch_error",
      status = 0,
      retryable = false,
      retryAfterMs = 0,
      cause
    } = {}) {
      super(message, cause === void 0 ? void 0 : { cause });
      this.name = "MtgchError";
      this.code = code;
      this.status = status;
      this.retryable = retryable;
      this.retryAfterMs = retryAfterMs;
    }
  };
  function escapeQueryName(name) {
    return String(name ?? "").replace(/\s+/g, " ").trim().replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  }
  function buildSearchQuery(names) {
    return names.map((name) => `!"${escapeQueryName(name)}"`).join(" OR ");
  }
  function buildSearchUrl(names, { baseUrl = MTGCH_API_BASE } = {}) {
    if (!Array.isArray(names) || names.length === 0) {
      throw new TypeError("至少需要一个牌名");
    }
    const query = buildSearchQuery(names);
    const parameters = new URLSearchParams({
      q: query,
      view: "0",
      unique: "oracle_id",
      page_size: "100"
    });
    return `${baseUrl}/result?${parameters.toString()}`;
  }
  function buildAutocompleteUrl(query, {
    baseUrl = MTGCH_API_BASE,
    limit = DEFAULT_AUTOCOMPLETE_LIMIT
  } = {}) {
    const text = String(query ?? "").replace(/\s+/g, " ").trim();
    if (!text) throw new TypeError("至少需要一个牌名或别称片段");
    const requestedLimit = Number(limit);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(MAX_AUTOCOMPLETE_LIMIT, Math.max(1, Math.trunc(requestedLimit))) : DEFAULT_AUTOCOMPLETE_LIMIT;
    const parameters = new URLSearchParams({
      q: text,
      view: "name",
      page_size: String(pageSize)
    });
    return `${baseUrl}/autocomplete?${parameters.toString()}`;
  }
  function parseRetryAfter(value, now = Date.now()) {
    if (value === void 0 || value === null || value === "") return 0;
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric >= 0) return Math.round(numeric * 1e3);
    const timestamp = Date.parse(String(value));
    if (Number.isFinite(timestamp)) return Math.max(0, timestamp - now);
    return 0;
  }
  function headerValue(headers, name) {
    if (!headers) return void 0;
    if (typeof headers.get === "function") {
      const direct = headers.get(name);
      if (direct !== void 0) return direct;
      const wanted = name.toLowerCase();
      for (const [key, value] of headers.entries()) {
        if (String(key).toLowerCase() === wanted) return value;
      }
      return void 0;
    }
    if (typeof headers === "object") {
      const wanted = name.toLowerCase();
      for (const [key, value] of Object.entries(headers)) {
        if (key.toLowerCase() === wanted) return value;
      }
    }
    return void 0;
  }
  var MtgchClient = class {
    constructor({
      transport,
      now = () => Date.now(),
      wait = sleep,
      minIntervalMs = DEFAULT_MIN_INTERVAL_MS,
      maxAttempts = DEFAULT_MAX_ATTEMPTS,
      timeoutMs = 15e3,
      backoffMs = 700,
      cooldownMs = 1e4,
      maxRetryAfterMs = DEFAULT_MAX_RETRY_AFTER_MS,
      baseUrl = MTGCH_API_BASE
    } = {}) {
      if (typeof transport !== "function") {
        throw new TypeError("MtgchClient 需要 transport");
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
        paused: this.pauseUntil > this.now()
      };
    }
    async search(names, { priority = "normal" } = {}) {
      if (!Array.isArray(names) || names.length === 0) return [];
      const url = buildSearchUrl(names, { baseUrl: this.baseUrl });
      return this.#request(url, {
        priority,
        parse: (response) => this.#parseSearchResponse(response)
      });
    }
    async autocomplete(query, { limit = DEFAULT_AUTOCOMPLETE_LIMIT } = {}) {
      const url = buildAutocompleteUrl(query, { baseUrl: this.baseUrl, limit });
      return this.#request(url, {
        priority: "high",
        parse: (response) => this.#parseAutocompleteResponse(response)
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
          lastError = new MtgchError("无法连接 mtgch", {
            code: "network",
            retryable: true,
            cause: error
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
          const header = headerValue(response.headers, "retry-after");
          const retryAfterMs = parseRetryAfter(header, this.now()) || DEFAULT_RETRY_AFTER_MS;
          this.pauseUntil = Math.max(this.pauseUntil, this.now() + retryAfterMs);
          lastError = new MtgchError("mtgch 请求过于频繁", {
            code: "rate_limited",
            status,
            retryable: true,
            retryAfterMs
          });
          if (attempt < this.maxAttempts && retryAfterMs <= this.maxRetryAfterMs) {
            attempt += 1;
            continue;
          }
          throw lastError;
        }
        if (status >= 500) {
          lastError = new MtgchError(`mtgch 暂时不可用（HTTP ${status}）`, {
            code: "server",
            status,
            retryable: true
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
          code: "http",
          status,
          retryable: false
        });
      }
      throw lastError ?? new MtgchError("mtgch 请求失败", { code: "network", retryable: true });
    }
    #parseJson(response) {
      let parsed;
      try {
        parsed = JSON.parse(String(response.text ?? ""));
      } catch (error) {
        throw new MtgchError("mtgch 返回了无法解析的内容", {
          code: "invalid_response",
          retryable: false,
          cause: error
        });
      }
      if (!parsed || typeof parsed !== "object") {
        throw new MtgchError("mtgch 返回了无法解析的内容", {
          code: "invalid_response",
          retryable: false
        });
      }
      return parsed;
    }
    #parseSearchResponse(response) {
      const parsed = this.#parseJson(response);
      if (!parsed || !Array.isArray(parsed.items)) {
        throw new MtgchError("mtgch 响应缺少 items", {
          code: "invalid_response",
          retryable: false
        });
      }
      return parsed.items;
    }
    #parseAutocompleteResponse(response) {
      const parsed = this.#parseJson(response);
      if (!parsed || !Array.isArray(parsed.items)) {
        throw new MtgchError("mtgch 响应缺少 items", {
          code: "invalid_response",
          retryable: false
        });
      }
      const items = [];
      for (const item of parsed.items) {
        if (!item || typeof item !== "object") continue;
        const name = typeof item.name === "string" ? item.name.trim() : "";
        if (!name) continue;
        const translatedName = typeof item.translated_name === "string" ? item.translated_name.trim() : "";
        items.push({ name, translatedName });
      }
      return {
        count: Number.isFinite(parsed.count) ? parsed.count : items.length,
        items
      };
    }
    #enqueue(url, priority = "normal") {
      return new Promise((resolve, reject) => {
        const queue = priority === "high" ? this.highPriorityQueue : this.normalPriorityQueue;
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
          const queue = this.highPriorityQueue.length > 0 ? this.highPriorityQueue : this.normalPriorityQueue;
          const job = queue.shift();
          this.lastAttemptAt = this.now();
          try {
            const response = await this.transport({
              method: "GET",
              url: job.url,
              headers: { Accept: "application/json" },
              timeout: this.timeoutMs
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
  };

  // src/cards/catalog.js
  var DEFAULT_BATCH_SIZE = 20;
  var DEFAULT_MAX_URL_LENGTH = 6e3;
  var CardCatalog = class {
    constructor({
      client,
      cache,
      now = () => Date.now(),
      batchSize = DEFAULT_BATCH_SIZE,
      maxUrlLength = DEFAULT_MAX_URL_LENGTH,
      onChange = () => {
      }
    }) {
      if (!client) throw new TypeError("CardCatalog 需要 client");
      if (!cache) throw new TypeError("CardCatalog 需要 cache");
      this.client = client;
      this.cache = cache;
      this.now = now;
      this.batchSize = batchSize;
      this.maxUrlLength = maxUrlLength;
      this.onChange = onChange;
      this.queue = [];
      this.queued = /* @__PURE__ */ new Set();
      this.waiters = /* @__PURE__ */ new Map();
      this.running = false;
      this.scheduled = false;
      this.stats = {
        requests: 0,
        lookups: 0,
        cacheHits: 0,
        failures: 0,
        lastError: null,
        lastSuccessAt: 0
      };
    }
    async lookup(name) {
      const displayName = String(name ?? "").replace(/\s+/g, " ").trim();
      const key = normalizeName(displayName);
      if (!key) return { status: "missing" };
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
          console.warn("[Endstep 中文汉化] 卡牌查询队列异常:", error);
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
          await this.#processBatch(requestedNames.slice(0, middle));
          await this.#processBatch(requestedNames.slice(middle));
          return;
        }
        this.stats.failures += waiters.length;
        this.stats.lastError = {
          code: error?.code ?? "unknown",
          message: safeError(error),
          at: this.now()
        };
        for (const waiter of waiters) {
          this.waiters.delete(waiter.key);
          const value = {
            status: "error",
            error: {
              code: error?.code ?? "unknown",
              retryable: Boolean(error?.retryable)
            }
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
        if (value.status === "error") this.stats.failures += 1;
        for (const resolve of waiter.resolvers) resolve(value);
      }
      this.#notify();
    }
    #notify() {
      try {
        this.onChange(this.status());
      } catch {
      }
    }
    status() {
      return {
        ...this.stats,
        cacheEntries: this.cache.size,
        queued: this.waiters.size,
        pausedUntil: this.client.status?.pauseUntil ?? 0
      };
    }
  };

  // src/cards/name-search.js
  var DEFAULT_SUGGESTION_LIMIT = 12;
  var DEFAULT_SUGGESTION_TTL_MS = 5 * 60 * 1e3;
  var DEFAULT_SUGGESTION_CACHE_LIMIT = 100;
  var MAX_SUGGESTION_QUERY_LENGTH = 140;
  var HAN_PATTERN = new RegExp("\\p{Script=Han}", "u");
  function cleanSearchQuery(value) {
    return String(value ?? "").replace(/\s+/g, " ").trim();
  }
  function containsHan(value) {
    return HAN_PATTERN.test(String(value ?? ""));
  }
  function isSearchableQuery(value) {
    const text = cleanSearchQuery(value);
    if (!text || text.length > MAX_SUGGESTION_QUERY_LENGTH) return false;
    return containsHan(text) || text.length >= 2;
  }
  function exactFaceMatch(value, key) {
    return String(value ?? "").split(" // ").some((face) => normalizeName(face) === key);
  }
  function rankSuggestion(suggestion, key) {
    if (normalizeName(suggestion.chinese) === key) return 0;
    if (normalizeName(suggestion.english) === key) return 1;
    if (exactFaceMatch(suggestion.chinese, key)) return 2;
    if (exactFaceMatch(suggestion.english, key)) return 3;
    return 4;
  }
  var NameSearch = class {
    constructor({
      client,
      now = () => Date.now(),
      limit = DEFAULT_SUGGESTION_LIMIT,
      cacheTtlMs = DEFAULT_SUGGESTION_TTL_MS,
      cacheLimit = DEFAULT_SUGGESTION_CACHE_LIMIT
    } = {}) {
      if (!client) throw new TypeError("NameSearch 需要 client");
      this.client = client;
      this.now = now;
      this.limit = limit;
      this.cacheTtlMs = cacheTtlMs;
      this.cacheLimit = cacheLimit;
      this.cache = /* @__PURE__ */ new Map();
      this.inFlight = /* @__PURE__ */ new Map();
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
      const seen = /* @__PURE__ */ new Set();
      for (const item of response.items ?? []) {
        const english = cleanSearchQuery(item?.name);
        if (!english) continue;
        const dedupeKey = normalizeName(english);
        if (!dedupeKey || seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        const chinese = cleanSearchQuery(item?.translatedName);
        const display = chinese || english;
        const secondary = chinese && normalizeName(chinese) !== dedupeKey ? english : "";
        suggestions.push({ english, chinese, display, secondary });
      }
      suggestions.sort((a, b) => rankSuggestion(a, key) - rankSuggestion(b, key));
      const result = {
        count: Number.isFinite(response.count) ? response.count : suggestions.length,
        items: suggestions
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
        expiresAt: this.now() + this.cacheTtlMs
      });
      while (this.cache.size > this.cacheLimit) {
        const oldest = this.cache.keys().next().value;
        this.cache.delete(oldest);
      }
    }
  };
  function cloneResult(result) {
    return {
      count: result.count,
      items: result.items.map((item) => ({ ...item }))
    };
  }

  // src/cards/selectors.js
  var CARD_IMAGE_SELECTOR = 'img[data-testid="card-img"]';
  var CARD_NAME_SELECTORS = [
    ".gl-card-name",
    ".gl-card-name-static",
    ".es-dl-name",
    '[data-testid="card-load-frame"] > div',
    // The settings page reuses this test id for a radio group; only the
    // card-face label itself is a card-name surface.
    '[data-testid="card-name-overlay"]:not([role="radiogroup"])',
    // The newer prompt renderer turns card references into buttons.
    ".wr-surface-card-name"
  ];
  var CARD_NAME_SELECTOR = CARD_NAME_SELECTORS.join(", ");
  var CARD_SURFACE_SELECTORS = [
    CARD_IMAGE_SELECTOR,
    CARD_NAME_SELECTOR,
    "[data-card-id]",
    "[data-hand-card-id]",
    "[data-reveal-card]",
    "[data-stack-item-id]",
    "[data-held-card]",
    "[data-es-card]",
    '[data-testid="card-text-fallback"]'
  ];
  var CARD_SURFACE_SELECTOR = CARD_SURFACE_SELECTORS.join(", ");
  var STACK_ABILITY_ROOT_SELECTOR = '[data-stack-item-kind="ability"], [data-ability-preview]';
  var STACK_ABILITY_BODY_SELECTOR = '[data-testid="ability-body"], [data-testid="ability-preview-body"]';
  var STACK_SPELL_DESCRIPTION_SELECTOR = '[data-testid="spell-description"]';
  var QUESTION_PANEL_SELECTOR = '[data-testid="at-card-live-panel"][data-mode="question"]';
  var QUESTION_TITLE_SELECTOR = ".at-card-title";
  var QUESTION_BODY_SELECTOR = ".at-card-question";
  var QUESTION_SURFACE_SELECTOR = '[data-zone="decision-surface"]';
  var QUESTION_SURFACE_TITLE_SELECTOR = ".pk-title";
  var QUESTION_SURFACE_BODY_SELECTOR = ".pk-question";
  var QUESTION_SURFACE_NAME_SELECTOR = ".wr-surface-card-name";
  var PROMPT_SHELL_SELECTOR = "[data-prompt-shell]";
  var PROMPT_SHELL_TITLE_SELECTOR = ".pk-title";
  var PROMPT_SHELL_BODY_SELECTOR = ".pk-question";
  var QUESTION_SOURCE_SELECTOR = ".pk-source";
  var DAMAGE_PANEL_SELECTOR = '[data-testid="damage-panel"]';
  var DAMAGE_ROW_SELECTOR = ".bp-dmg-row";
  var DAMAGE_ROW_KEYS_SELECTOR = ".bp-dmg-row-keys";
  var DOCK_CAPTION_SELECTOR = '[data-testid="dock-caption"]';
  var DOCK_CAPTION_SOURCE_SELECTOR = '[data-testid="dock-caption-source"]';
  var DOCK_CAPTION_TEXT_SELECTOR = '[data-testid="dock-caption-text"]';
  var ABILITY_MENU_SELECTOR = '[role="menu"][aria-label^="Abilities for "]';
  var ABILITY_MENU_ROW_SELECTOR = ".at-card-row";
  var ABILITY_MENU_DESCRIPTION_SELECTOR = ".at-card-clamp";
  var ABILITY_TOOLTIP_SELECTOR = '[role="tooltip"]';
  var CARD_NAME_SKIP_SELECTOR = [
    `${QUESTION_SURFACE_SELECTOR} ${QUESTION_SURFACE_TITLE_SELECTOR} > button`,
    `${QUESTION_SURFACE_SELECTOR} ${QUESTION_SURFACE_TITLE_SELECTOR} > [role="button"]`,
    `${QUESTION_SURFACE_SELECTOR} ${QUESTION_SURFACE_BODY_SELECTOR} ${QUESTION_SURFACE_NAME_SELECTOR}`
  ].join(", ");
  var STACK_INLINE_SELECTOR = `${STACK_ABILITY_ROOT_SELECTOR}, ${STACK_SPELL_DESCRIPTION_SELECTOR}, ${QUESTION_PANEL_SELECTOR}, ${QUESTION_SURFACE_SELECTOR}, ${PROMPT_SHELL_SELECTOR}, ${ABILITY_MENU_SELECTOR}, ${ABILITY_TOOLTIP_SELECTOR}, ${DAMAGE_PANEL_SELECTOR}, ${DOCK_CAPTION_SELECTOR}`;
  var CARD_SEARCH_INPUT_SELECTOR = ".es-cn-input, #commander-search-input";
  var CARD_SEARCH_SELECTORS = {
    combo: ".es-cn",
    comboAddButton: ".es-cn-add",
    comboCountContext: ".es-ed-add",
    comboList: ".es-cn-list",
    comboOption: ".es-cn-opt",
    comboNote: ".es-cn-note",
    commanderInput: "#commander-search-input",
    commanderRoot: ".flex-1",
    commanderList: "#commander-search-listbox",
    commanderOption: "li button"
  };
  var UI_SKIP_SELECTORS = [
    CARD_NAME_SELECTOR,
    '[data-stack-item-kind="ability"] > div:first-child > span:first-child',
    "[data-ability-preview] > div:first-child > span:first-child",
    STACK_ABILITY_BODY_SELECTOR,
    STACK_SPELL_DESCRIPTION_SELECTOR,
    QUESTION_TITLE_SELECTOR,
    "script, style, noscript, template, code, pre, textarea, svg, math",
    '[contenteditable="true"]',
    "[data-es-zh-owned]",
    "[data-es-zh-skip]",
    // Chat transcripts are user content, but the button that opens the chat is
    // part of the interface and keeps its own test id.
    '[data-testid^="chat"]:not([data-testid="chat-toggle"])',
    '[class*="chat-panel"]',
    '[class*="chat-body"]',
    '[class*="chat-log"]',
    // The horizontal phase-selection strip keeps endstep's original phase
    // abbreviations and current-phase label, including its accessible text.
    ".wr-mstrip",
    '[data-testid="card-text-fallback"]',
    ".es-pname",
    ".es-play-rowbtn"
  ];
  var UI_SKIP_SELECTOR = UI_SKIP_SELECTORS.join(", ");
  var UI_ATTRIBUTE_ONLY_SELECTORS = [".es-play-rowbtn"];
  var UI_ATTRIBUTE_ONLY_SELECTOR = UI_ATTRIBUTE_ONLY_SELECTORS.join(", ");
  var UI_ATTRIBUTE_NAMES = ["title", "aria-label", "placeholder"];
  function isInsideOwnUi(node) {
    const element3 = node?.nodeType === 1 ? node : node?.parentElement;
    return Boolean(element3?.closest?.("[data-es-zh-owned]"));
  }
  function isUiSkipElement(element3) {
    return Boolean(element3?.closest?.(UI_SKIP_SELECTOR));
  }
  function isUiAttributeOnlyElement(element3) {
    if (!element3?.matches?.(UI_ATTRIBUTE_ONLY_SELECTOR)) return false;
    const parent = element3.parentElement;
    return !parent || !parent.closest(UI_SKIP_SELECTOR);
  }
  function isCardNameSkipped(element3) {
    return Boolean(element3?.closest?.(CARD_NAME_SKIP_SELECTOR));
  }

  // src/cards/extract.js
  function cleanName(value) {
    const text = String(value ?? "").replace(/\s+/g, " ").trim();
    return isPlausibleCardName(text) ? text : null;
  }
  function extractImageName(image, baseUrl = "https://endstep.cc/") {
    if (!image) return null;
    if (image.hasAttribute("alt")) {
      return cleanName(image.getAttribute("alt"));
    }
    const source = image.getAttribute("src");
    if (!source) return null;
    try {
      const url = new URL(source, baseUrl);
      if (!/\/cards\/image\/?$/.test(url.pathname)) return null;
      return cleanName(url.searchParams.get("name"));
    } catch {
      return null;
    }
  }
  function extractVisibleName(element3) {
    if (!element3) return null;
    return cleanName(element3.textContent);
  }
  function directNameTextNode(element3) {
    if (!element3) return null;
    let found = null;
    for (const node of element3.childNodes) {
      if (node.nodeType === 3) {
        if ((node.nodeValue ?? "").trim() === "") continue;
        if (found) return null;
        found = node;
      } else if (node.nodeType === 1) {
        if ((node.textContent ?? "").trim() !== "") return null;
      }
    }
    if (!found) return null;
    const text = cleanName(found.nodeValue);
    return text ? found : null;
  }
  function knownNameInLabel(label, knownNames) {
    const text = String(label ?? "").replace(/\s+/g, " ").trim();
    if (!text) return null;
    const normalized = normalizeName(text);
    let best = null;
    for (const name of knownNames) {
      const key = normalizeName(name);
      if (!key || !normalized.startsWith(key)) continue;
      const next = normalized.charAt(key.length);
      if (next && /[a-z0-9]/i.test(next)) continue;
      if (!best || key.length > normalizeName(best).length) best = name;
    }
    return best;
  }
  function surfaceForNode(node) {
    const element3 = node?.nodeType === 1 ? node : node?.parentElement;
    return element3?.closest?.(CARD_SURFACE_SELECTOR) ?? null;
  }
  function nameSurfaceForNode(node) {
    const element3 = node?.nodeType === 1 ? node : node?.parentElement;
    return element3?.closest?.(CARD_NAME_SELECTOR) ?? null;
  }

  // src/cards/overlay.js
  var OVERLAY_CSS = `
:host {
  all: initial;
  color-scheme: light;
}
:host([data-es-theme="dark"]) { color-scheme: dark; }
.panel {
  --background: #fffdf8;
  --foreground: #241d14;
  --muted: #6e6254;
  --quiet: #8d8070;
  --border: #d8cbb5;
  --accent: #8b5a12;
  --accent-soft: #f6e8cb;
  --shadow: 0 18px 50px rgba(20, 14, 5, 0.28);
  position: relative;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  max-height: none;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  pointer-events: none;
  background: var(--background);
  color: var(--foreground);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow);
  font-family: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.6;
  text-align: left;
  z-index: 1;
}
:host([data-es-theme="dark"]) .panel {
  --background: #1b1814;
  --foreground: #f1e7d5;
  --muted: #c4b6a0;
  --quiet: #9d8f7d;
  --border: #4a4034;
  --accent: #e4b25b;
  --accent-soft: #32281b;
  --shadow: 0 18px 55px rgba(0, 0, 0, 0.55);
}
[hidden] { display: none !important; }
.top {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex-shrink: 0;
  padding: 14px 14px 8px 16px;
  border-bottom: 1px solid var(--border);
}
.top-copy { min-width: 0; flex: 1; }
.kicker {
  color: var(--accent);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  line-height: 1.4;
}
h2 {
  margin: 2px 0 0;
  font-size: 18px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.original-name {
  margin-top: 2px;
  color: var(--quiet);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.actions { display: flex; flex-shrink: 0; gap: 4px; }
button {
  box-sizing: border-box;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  padding: 4px 8px;
  cursor: pointer;
}
button:hover, button:focus-visible {
  border-color: var(--accent);
  color: var(--foreground);
  outline: none;
}
button[aria-pressed="true"] {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--foreground);
}
.body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 10px 16px 14px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}
.status {
  margin: 0;
  color: var(--muted);
}
.status strong { color: var(--foreground); }
.hint {
  margin: 6px 0 0;
  color: var(--quiet);
  font-size: 12px;
}
.face + .face {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--border);
}
h3 {
  margin: 0 0 2px;
  font-size: 15px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.type {
  margin: 0 0 6px;
  color: var(--muted);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.text {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 14px;
}
.fallback {
  margin: 8px 0 0;
  padding: 6px 8px;
  border-left: 2px solid var(--accent);
  background: var(--accent-soft);
  color: var(--muted);
  font-size: 12px;
}
.source-note {
  margin: 10px 0 0;
  color: var(--quiet);
  font-size: 12px;
}
.retry-row { margin-top: 10px; }
.retry {
  border-color: var(--accent);
  color: var(--foreground);
  padding: 6px 12px;
  font-size: 13px;
}
.original {
  margin-top: 12px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
  color: var(--quiet);
  font-size: 12px;
}
.original summary {
  cursor: pointer;
  color: var(--muted);
}
.original-face { margin-top: 8px; }
.original-face h4 {
  margin: 0 0 2px;
  color: var(--muted);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.original-face .type { font-size: 12px; }
.original-face .text { color: var(--muted); font-size: 12px; }
.footer {
  margin-top: 12px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
  color: var(--quiet);
  font-size: 11px;
}
.panel.docked {
  box-shadow: none;
  font-size: 14px;
}
.panel.docked h2 { font-size: 1.38em; line-height: 1.3; }
.panel.docked .original-name { font-size: 0.79em; line-height: 1.4; }
.panel.docked h3 { font-size: 1.07em; line-height: 1.35; }
.panel.docked .type { font-size: 0.93em; }
.panel.docked .text { font-size: 1em; line-height: 1.55; }
.panel.docked .status { font-size: 1em; }
.panel.docked .fallback,
.panel.docked .hint,
.panel.docked .source-note,
.panel.docked .footer { font-size: 0.82em; line-height: 1.45; }
.panel.docked .body {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  overscroll-behavior: auto;
  scrollbar-gutter: auto;
}
.panel.docked .face { flex: 0 0 auto; }
.panel.docked .footer {
  margin-top: auto;
  padding-top: 8px;
}
`;
  function element(document2, tag, className, text) {
    const node = document2.createElement(tag);
    if (className) node.className = className;
    if (text !== void 0) node.textContent = text;
    return node;
  }
  var CardOverlay = class {
    constructor({
      document: document2,
      window: window2,
      onHide = () => {
      },
      resolveNativePreview = null
    }) {
      this.document = document2;
      this.window = window2;
      this.onHide = onHide;
      this.resolveNativePreview = resolveNativePreview;
      this.host = document2.createElement("div");
      this.host.setAttribute("data-es-zh-owned", "");
      this.host.setAttribute("data-es-zh-overlay", "");
      this.shadow = this.host.attachShadow({ mode: "open" });
      const style = document2.createElement("style");
      style.textContent = OVERLAY_CSS;
      this.shadow.append(style);
      this.panel = element(document2, "section", "panel docked");
      this.panel.hidden = true;
      this.panel.setAttribute("role", "region");
      this.panel.setAttribute("aria-label", "卡牌中文译文");
      this.panel.setAttribute("aria-live", "polite");
      this.shadow.append(this.panel);
      this.current = null;
      this.nativeMatch = null;
      this.dockedContainer = null;
      this.dockedMeta = null;
      this.repositionScheduled = false;
      this.viewportHandler = () => this.scheduleReposition();
      window2.addEventListener?.("resize", this.viewportHandler, { passive: true });
      window2.addEventListener?.("scroll", this.viewportHandler, true);
    }
    isOpen() {
      return Boolean(this.current) && !this.panel.hidden;
    }
    setTheme(theme) {
      this.host.setAttribute("data-es-theme", theme === "dark" ? "dark" : "light");
    }
    containsEvent(event) {
      return Boolean(event.composedPath?.().includes(this.host));
    }
    openLoading(name) {
      this.#releaseDocked();
      this.panel.hidden = true;
      this.current = { name, token: Symbol(name) };
      this.nativeMatch = null;
      this.#clearPanelSize();
      if (!this.#refreshNativePreview()) {
        this.current = null;
        this.onHide();
        return;
      }
      this.panel.hidden = false;
      this.#renderHeader(name);
      const body = element(this.document, "div", "body");
      const status = element(this.document, "p", "status", "正在向 mtgch 获取中文译文…");
      status.setAttribute("role", "status");
      body.append(status);
      this.#renderFooter(body);
      this.#replaceBody(body);
      this.reposition();
    }
    setValue(name, value) {
      if (!this.current || this.current.name !== name) return;
      this.panel.hidden = false;
      this.#renderHeader(name, value);
      const body = element(this.document, "div", "body");
      this.#renderValue(body, name, value);
      this.#renderFooter(body);
      this.#replaceBody(body);
      this.reposition();
    }
    setLoading(name) {
      if (!this.current || this.current.name !== name) return;
      this.#renderHeader(name);
      const body = element(this.document, "div", "body");
      const status = element(this.document, "p", "status", "正在向 mtgch 获取中文译文…");
      status.setAttribute("role", "status");
      body.append(status);
      this.#renderFooter(body);
      this.#replaceBody(body);
      this.reposition();
    }
    hide() {
      if (!this.current) return;
      this.current = null;
      this.nativeMatch = null;
      this.panel.hidden = true;
      this.panel.replaceChildren();
      this.#clearPanelSize();
      this.#releaseDocked();
      this.onHide();
    }
    /**
     * Re-check endstep's own large card preview. It is mounted in a portal after
     * the hover starts, so the localizer calls this while a preview is opening.
     */
    refreshPreviewAnchor() {
      if (!this.current || this.panel.hidden) return false;
      if (!this.#refreshNativePreview()) {
        this.hide();
        return false;
      }
      this.#placeCard();
      return true;
    }
    scheduleReposition() {
      if (this.repositionScheduled) return;
      this.repositionScheduled = true;
      const run = () => {
        this.repositionScheduled = false;
        this.reposition();
      };
      if (typeof this.window?.requestAnimationFrame === "function") {
        this.window.requestAnimationFrame(run);
      } else {
        setTimeout(run, 0);
      }
    }
    reposition() {
      if (!this.current || this.panel.hidden) return;
      if (!this.#refreshNativePreview()) {
        this.hide();
        return;
      }
      this.#placeCard();
    }
    #refreshNativePreview() {
      if (!this.current || typeof this.resolveNativePreview !== "function") {
        this.nativeMatch = null;
        return false;
      }
      const match = this.resolveNativePreview(this.current.name);
      if (!match?.cardElement?.isConnected || !match.cardRect) {
        this.nativeMatch = null;
        return false;
      }
      this.nativeMatch = match;
      return true;
    }
    #placeCard() {
      const container = this.nativeMatch?.container;
      const cardRect = this.nativeMatch?.cardRect;
      if (!container || !cardRect) return;
      if (this.dockedContainer !== container) {
        this.#releaseDocked();
        this.dockedContainer = container;
        this.dockedMeta = {
          baseWidth: container.getBoundingClientRect().width || cardRect.width,
          originalMinWidth: container.style.minWidth,
          originalMarginLeft: container.style.marginLeft,
          appliedShift: 0
        };
      }
      const meta = this.dockedMeta;
      if (this.host.parentElement !== container) container.append(this.host);
      let gap = 4;
      try {
        const style = this.window.getComputedStyle?.(container);
        const measured = Number.parseFloat(style?.columnGap || style?.gap || "");
        if (Number.isFinite(measured)) gap = Math.max(0, measured);
      } catch {
      }
      const inlineWidth = Number.parseFloat(container.style.width);
      const baseWidth = Number.isFinite(inlineWidth) && inlineWidth > 0 ? inlineWidth : meta.baseWidth;
      const viewportWidth = Number(this.window.innerWidth) || 0;
      const margin = 12;
      const available = viewportWidth > 0 ? viewportWidth - baseWidth - gap - margin * 2 : 380;
      const panelWidth = Math.max(220, Math.min(380, available));
      this.host.style.cssText = [
        "display:block",
        "position:relative",
        "flex:0 0 auto",
        `width:${panelWidth}px`,
        `height:${cardRect.height}px`,
        "min-width:0",
        "pointer-events:none"
      ].join(";");
      const totalWidth = baseWidth + gap + panelWidth;
      container.style.minWidth = `${totalWidth}px`;
      if (viewportWidth > 0) {
        const rect = container.getBoundingClientRect();
        const baseLeft = rect.left - meta.appliedShift;
        const maximumLeft = Math.max(margin, viewportWidth - margin - totalWidth);
        const desiredLeft = Math.min(Math.max(baseLeft, margin), maximumLeft);
        const shift = desiredLeft - baseLeft;
        meta.appliedShift = shift;
        const originalMargin = Number.parseFloat(meta.originalMarginLeft) || 0;
        container.style.marginLeft = Math.abs(shift) > 0.5 ? `${originalMargin + shift}px` : meta.originalMarginLeft;
      }
      const baseSize = Math.min(16, Math.max(10, panelWidth * (14 / 380)));
      this.panel.style.fontSize = `${baseSize}px`;
      this.#fitCardText(baseSize);
    }
    #fitCardText(baseSize) {
      const body = this.panel.querySelector(":scope > .body");
      if (!body) return;
      let size = baseSize;
      while (size > 6.5 && body.clientHeight > 0 && body.scrollHeight > body.clientHeight + 1) {
        size = Math.max(6.5, size - 0.25);
        this.panel.style.fontSize = `${size}px`;
      }
    }
    #clearPanelSize() {
      this.panel.style.fontSize = "";
    }
    #releaseDocked() {
      if (this.dockedContainer && this.dockedMeta) {
        this.dockedContainer.style.minWidth = this.dockedMeta.originalMinWidth;
        this.dockedContainer.style.marginLeft = this.dockedMeta.originalMarginLeft;
      }
      this.host.remove();
      this.dockedContainer = null;
      this.dockedMeta = null;
    }
    #renderHeader(name, value) {
      const top = element(this.document, "div", "top");
      const copy = element(this.document, "div", "top-copy");
      let title = name;
      let original = name;
      if (value?.status === "ok" && value.record) {
        title = this.#panelTitle(value) ?? name;
        original = value.record.en;
      }
      copy.append(element(this.document, "h2", "", title));
      if (original && original !== title) {
        copy.append(element(this.document, "div", "original-name", `原文：${original}`));
      }
      top.append(copy);
      this.panel.replaceChildren(top);
    }
    #panelTitle(value) {
      if (!value?.record) return null;
      if (value.faceIndex === null || value.faceIndex === void 0) return value.record.zh;
      return value.record.faces[value.faceIndex]?.zhName ?? value.record.zh;
    }
    #replaceBody(body) {
      const existing = this.panel.querySelector(":scope > .body");
      if (existing) existing.replaceWith(body);
      else this.panel.append(body);
    }
    #renderValue(body, name, value) {
      if (!value || value.status === "error") {
        const error = value?.error;
        let hint = "请稍后再试。";
        if (error?.code === "rate_limited") hint = "mtgch 请求已达频率限制，稍后会自动恢复。";
        else if (error?.code === "server") hint = "mtgch 服务暂时不可用，请稍后再试。";
        else if (error?.code === "network") hint = "无法连接 mtgch，请检查网络后重试。";
        else if (error?.code === "invalid_response") hint = "mtgch 返回了无法识别的数据格式。";
        else if (error?.code === "gm_unavailable") {
          hint = "当前油猴管理器没有向脚本提供跨域请求 API。请改用 Tampermonkey 或 Violentmonkey，并重新安装脚本。";
        }
        body.append(element(
          this.document,
          "p",
          "status",
          `译文暂时获取失败。${hint}`
        ));
        body.append(element(
          this.document,
          "p",
          "hint",
          "移开后再悬停可自动重试。"
        ));
        return;
      }
      if (value.status === "missing") {
        body.append(element(
          this.document,
          "p",
          "status",
          "mtgch 中没有找到与这张牌名称完全一致的条目。为避免误译，这里保留英文原文。"
        ));
        body.append(element(this.document, "p", "hint", "自定义牌、未收录的新牌或名称有差异的牌可能出现这种情况。"));
        return;
      }
      if (value.status === "ambiguous") {
        body.append(element(
          this.document,
          "p",
          "status",
          "mtgch 中有多张同名卡牌，无法确定当前是哪一张。为避免套用错误的效果，这里保留英文原文。"
        ));
        return;
      }
      if (value.status === "untranslated") {
        body.append(element(
          this.document,
          "p",
          "status",
          "mtgch 已收录这张牌，但暂未提供中文译文。以下为英文原文。"
        ));
      } else if (value.status !== "ok") {
        body.append(element(this.document, "p", "status", "目前没有可显示的译文。"));
        return;
      }
      if (!value.record) return;
      const faces = displayFaces(value);
      for (const face of faces) {
        const section = element(this.document, "section", "face");
        if (faces.length > 1) {
          section.append(element(this.document, "h3", "", face.zhName));
        }
        if (face.zhType) {
          section.append(element(this.document, "p", "type", face.zhType));
        }
        if (face.zhText) {
          section.append(element(this.document, "p", "text", face.zhText));
        }
        const fields = untranslatedFields(face);
        if (fields.length > 0 && value.status === "ok") {
          section.append(element(
            this.document,
            "p",
            "fallback",
            `以下字段暂无中文译文，显示英文原文：${fields.join("、")}。`
          ));
        }
        body.append(section);
      }
      if (value.status === "ok" && (value.record.zhSource === "printed" || value.record.zhSource === "mixed")) {
        body.append(element(
          this.document,
          "p",
          "source-note",
          "部分或全部文本取自中文印刷版；规范 Oracle 译文缺失时以此补充。"
        ));
      }
    }
    #renderFooter(body) {
      body.append(element(
        this.document,
        "div",
        "footer",
        "译文来源：mtgch.com"
      ));
    }
  };

  // src/cards/native-preview.js
  function toRect(rect) {
    if (!rect || !rect.width && !rect.height) return null;
    return {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height
    };
  }
  function visibleRect(element3, window2) {
    if (!element3) return null;
    try {
      const style = window2?.getComputedStyle?.(element3);
      if (style && (style.display === "none" || style.visibility === "hidden")) return null;
      return toRect(element3.getBoundingClientRect());
    } catch {
      return null;
    }
  }
  function uniformScale(element3, window2) {
    let transform;
    try {
      transform = window2?.getComputedStyle?.(element3)?.transform;
    } catch {
      return null;
    }
    if (!transform || transform === "none") return null;
    const match = /^matrix\(\s*([^)]+)\)$/.exec(transform);
    if (!match) return null;
    const [a, b, c, d] = match[1].split(",").map((value) => Number(value.trim()));
    if (![a, b, c, d].every(Number.isFinite)) return null;
    if (Math.abs(b) > 1e-4 || Math.abs(c) > 1e-4 || Math.abs(a - d) > 1e-4) return null;
    if (a <= 0 || Math.abs(a - 1) < 1e-6) return null;
    return a;
  }
  function unscaleRect(rect, centerX, centerY, scale) {
    const left = centerX + (rect.left - centerX) / scale;
    const top = centerY + (rect.top - centerY) / scale;
    const width = rect.width / scale;
    const height = rect.height / scale;
    return {
      left,
      top,
      right: left + width,
      bottom: top + height,
      width,
      height
    };
  }
  function normalizedSet(names) {
    const values = Array.isArray(names) ? names : [names];
    return new Set(values.map(normalizeName).filter(Boolean));
  }
  function labelMatches(label, aliases) {
    const normalized = normalizeName(label).replace(/ details$/, "");
    if (!normalized) return false;
    if (aliases.has(normalized)) return true;
    for (const alias of aliases) {
      if (normalized.startsWith(`${alias} `)) return true;
    }
    return false;
  }
  function textMatches(text, aliases) {
    const normalized = normalizeName(text);
    if (!normalized) return false;
    for (const alias of aliases) {
      if (normalized.includes(alias)) return true;
    }
    return false;
  }
  function containerTextWithoutOwnUi(container) {
    return [...container.children].filter((child) => !child.hasAttribute?.("data-es-zh-owned")).map((child) => child.textContent ?? "").join(" ");
  }
  function findNativeCardPreview(document2, names) {
    const aliases = normalizedSet(names);
    if (aliases.size === 0) return null;
    const window2 = document2.defaultView;
    const candidates = [];
    let order = 0;
    for (const container of document2.querySelectorAll('[data-variant="anchored"]')) {
      let containerRect = visibleRect(container, window2);
      if (!containerRect) continue;
      const images = [...container.querySelectorAll(CARD_IMAGE_SELECTOR)].map((element3) => ({
        element: element3,
        rect: visibleRect(element3, window2),
        alt: element3.getAttribute("alt") ?? ""
      })).filter((image) => image.rect);
      const altMatches = images.filter((image) => aliases.has(normalizeName(image.alt)));
      const ariaLabel = container.getAttribute("aria-label") ?? "";
      const labelMatched = labelMatches(ariaLabel, aliases);
      const textMatched = images.length === 0 && textMatches(containerTextWithoutOwnUi(container), aliases);
      if (altMatches.length === 0 && !labelMatched && !textMatched) continue;
      let cardElement = null;
      let cardRect = null;
      if (altMatches.length > 0) {
        const best = altMatches.reduce((current, image) => {
          if (!current) return image;
          return image.rect.width * image.rect.height > current.rect.width * current.rect.height ? image : current;
        }, null);
        cardElement = best.element;
        cardRect = best.rect;
      } else if (images.length > 0) {
        const best = images.reduce((current, image) => {
          if (!current) return image;
          return image.rect.width * image.rect.height > current.rect.width * current.rect.height ? image : current;
        }, null);
        cardElement = best.element;
        cardRect = best.rect;
      } else {
        const children = [...container.children].map((element3) => ({ element: element3, rect: visibleRect(element3, window2) })).filter((child) => child.rect);
        const cardLike = children.find(({ rect }) => {
          const ratio = rect.width / rect.height;
          return rect.width >= 120 && rect.height >= 160 && ratio > 0.45 && ratio < 1.05;
        });
        const chosen = cardLike ?? children[0];
        if (!chosen) continue;
        cardElement = chosen.element;
        cardRect = chosen.rect;
      }
      if (!cardElement || !cardRect) continue;
      const scale = uniformScale(container, window2);
      if (scale) {
        const centerX = containerRect.left + containerRect.width / 2;
        const centerY = containerRect.top + containerRect.height / 2;
        cardRect = unscaleRect(cardRect, centerX, centerY, scale);
        containerRect = unscaleRect(containerRect, centerX, centerY, scale);
      }
      const cardRatio = cardRect.width / cardRect.height;
      if (cardRect.width < 120 || cardRect.height < 160 || cardRatio <= 0.45 || cardRatio >= 1.05) {
        continue;
      }
      const extendsRight = containerRect.right > cardRect.right + 1 && containerRect.width > cardRect.width + 1;
      const placementRect = extendsRight ? containerRect : cardRect;
      candidates.push({
        container,
        cardElement,
        cardRect,
        placementRect,
        isTooltip: container.getAttribute("role") === "tooltip",
        isDialog: container.getAttribute("role") === "dialog",
        order
      });
      order += 1;
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      if (a.isTooltip !== b.isTooltip) return a.isTooltip ? -1 : 1;
      const areaDifference = b.cardRect.width * b.cardRect.height - a.cardRect.width * a.cardRect.height;
      if (areaDifference !== 0) return areaDifference;
      return b.order - a.order;
    });
    return candidates[0];
  }

  // src/cards/card-localizer.js
  var OPEN_DELAY_MS = 0;
  var HIDE_DELAY_MS = 220;
  var NATIVE_PREVIEW_POLL_MS = 60;
  var NATIVE_PREVIEW_WATCH_MS = 100;
  function cleanDisplayName(value) {
    const name = String(value ?? "").replace(/\s+/g, " ").trim();
    return isPlausibleCardName(name) ? name : null;
  }
  function isOwnNode(node) {
    if (!node) return false;
    if (node.nodeType === 1) return Boolean(node.closest?.("[data-es-zh-owned]"));
    return isInsideOwnUi(node);
  }
  var CardLocalizer = class {
    constructor({
      catalog,
      document: document2,
      window: window2,
      translateNames = true,
      showText = true,
      openDelayMs = OPEN_DELAY_MS,
      hideDelayMs = HIDE_DELAY_MS
    }) {
      this.catalog = catalog;
      this.document = document2;
      this.window = window2;
      this.translateNames = Boolean(translateNames);
      this.showText = Boolean(showText);
      this.openDelayMs = openDelayMs;
      this.hideDelayMs = hideDelayMs;
      this.started = false;
      this.epoch = 0;
      this.observer = null;
      this.intersection = null;
      this.imageNames = /* @__PURE__ */ new WeakMap();
      this.bindings = /* @__PURE__ */ new Map();
      this.resolved = /* @__PURE__ */ new Map();
      this.inflight = /* @__PURE__ */ new Map();
      this.requestVersions = /* @__PURE__ */ new Map();
      this.knownNames = /* @__PURE__ */ new Map();
      this.pendingRoots = /* @__PURE__ */ new Set();
      this.scheduled = false;
      this.timer = null;
      this.timerKind = null;
      this.active = null;
      this.pendingOpen = null;
      this.openTimer = null;
      this.hideTimer = null;
      this.previewAnchorTimer = null;
      this.overlay = new CardOverlay({
        document: document2,
        window: window2,
        onHide: () => this.#onOverlayHidden(),
        resolveNativePreview: (name) => this.#resolveNativePreview(name)
      });
      this.handlePointerOver = (event) => {
        if (!this.started || !this.showText) return;
        if (event.pointerType === "touch") return;
        if (this.overlay.containsEvent(event)) {
          this.#cancelHide();
          return;
        }
        const target = this.#targetElement(event.target);
        const surface = target ? surfaceForNode(target) : null;
        if (!surface) {
          this.#scheduleHide();
          return;
        }
        if (isOwnNode(surface)) return;
        const name = this.#nameForSurface(surface);
        if (!name) {
          this.#scheduleHide();
          return;
        }
        this.#scheduleOpen(name, surface);
      };
      this.handleFocusIn = (event) => {
        if (!this.started || !this.showText) return;
        if (this.overlay.containsEvent(event)) {
          this.#cancelHide();
          return;
        }
        const target = this.#targetElement(event.target);
        const surface = target ? surfaceForNode(target) : null;
        if (!surface || isOwnNode(surface)) {
          this.#scheduleHide();
          return;
        }
        const name = this.#nameForSurface(surface);
        if (!name) {
          this.#scheduleHide();
          return;
        }
        this.#scheduleOpen(name, surface, Math.min(80, this.openDelayMs));
      };
      this.handlePointerLeave = () => this.#scheduleHide();
      this.handleWindowBlur = () => this.#scheduleHide();
    }
    start() {
      if (this.started) return;
      const root = this.document.body;
      if (!root) return;
      this.started = true;
      this.epoch += 1;
      this.resolved.clear();
      this.inflight.clear();
      this.imageNames = /* @__PURE__ */ new WeakMap();
      this.observer = new this.window.MutationObserver((records) => this.#observe(records));
      this.observer.observe(root, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["alt", "src"]
      });
      const Intersection = this.window.IntersectionObserver ?? globalThis.IntersectionObserver;
      if (typeof Intersection === "function") {
        this.intersection = new Intersection(
          (entries) => this.#onIntersect(entries),
          { rootMargin: "200px" }
        );
      } else {
        this.intersection = null;
      }
      const doc = this.document;
      doc.addEventListener("pointerover", this.handlePointerOver, true);
      doc.addEventListener("focusin", this.handleFocusIn, true);
      doc.addEventListener("pointerleave", this.handlePointerLeave, true);
      this.window.addEventListener?.("blur", this.handleWindowBlur);
      this.scan(root);
    }
    stop() {
      if (!this.started) return;
      this.started = false;
      this.epoch += 1;
      this.observer?.disconnect();
      this.observer = null;
      this.#cancelScheduled();
      this.pendingRoots.clear();
      this.#cancelOpen();
      this.#cancelHide();
      this.#stopPreviewAnchorWatch();
      this.#clearOverlay();
      this.resolved.clear();
      this.inflight.clear();
      this.restoreNames();
      this.bindings.clear();
      this.intersection?.disconnect?.();
      this.intersection = null;
      this.imageNames = /* @__PURE__ */ new WeakMap();
      const doc = this.document;
      doc.removeEventListener("pointerover", this.handlePointerOver, true);
      doc.removeEventListener("focusin", this.handleFocusIn, true);
      doc.removeEventListener("pointerleave", this.handlePointerLeave, true);
      this.window.removeEventListener?.("blur", this.handleWindowBlur);
    }
    destroy() {
      this.stop();
      this.overlay.host.remove();
    }
    setTheme(theme) {
      this.overlay.setTheme(theme);
    }
    setTranslateNames(value) {
      const enabled = Boolean(value);
      if (this.translateNames === enabled) return;
      this.translateNames = enabled;
      if (!enabled) {
        this.restoreNames();
        return;
      }
      if (!this.started) return;
      for (const binding of this.bindings.values()) {
        if (!binding.element.isConnected) continue;
        const value2 = this.resolved.get(binding.key);
        if (value2) this.#applyBinding(binding, value2);
        else this.#request(binding.originalName);
      }
    }
    setShowText(value) {
      this.showText = Boolean(value);
      if (!this.showText) {
        this.#cancelOpen();
        this.#cancelHide();
        this.#clearOverlay();
      }
    }
    scan(root = this.document.body) {
      if (!this.started || !root) return;
      this.#queueRoot(root);
      this.#scheduleFlush();
    }
    flush() {
      this.#cancelScheduled();
      const roots = [...this.pendingRoots];
      this.pendingRoots.clear();
      for (const root of roots) {
        if (root.isConnected) this.#scanRoot(root);
      }
      for (const [element3, binding] of this.bindings) {
        if (!element3.isConnected || !binding.node.isConnected) this.bindings.delete(element3);
      }
      if (this.active?.anchorElement && !this.active.anchorElement.isConnected) {
        this.#hideNow();
      }
    }
    /** Re-fetch current names after the caller has cleared the catalog cache. */
    async refresh() {
      this.epoch += 1;
      this.resolved.clear();
      this.inflight.clear();
      if (!this.started) return;
      const names = /* @__PURE__ */ new Map();
      for (const binding of this.bindings.values()) {
        if (binding.element.isConnected) {
          names.set(binding.key, binding.originalName);
        }
      }
      if (this.active) names.set(this.active.key, this.active.name);
      this.pendingRoots.clear();
      const tasks = [];
      for (const name of names.values()) {
        tasks.push(this.#request(name, { force: true }).then((value) => {
          if (this.active?.key === normalizeName(name) && value.status !== "error") {
            this.overlay.setValue(this.active.name, value);
          }
        }));
      }
      await Promise.all(tasks);
      this.scan(this.document.body);
    }
    restoreNames() {
      for (const binding of this.bindings.values()) {
        const { node, appliedText, originalText } = binding;
        if (node.isConnected && appliedText !== null && node.nodeValue === appliedText) {
          node.nodeValue = originalText;
        }
        binding.appliedText = null;
      }
    }
    #targetElement(target) {
      if (!target) return null;
      if (target.nodeType === 1) return target;
      return target.parentElement ?? null;
    }
    #rememberName(name) {
      const clean = cleanDisplayName(name);
      if (!clean) return null;
      const key = normalizeName(clean);
      if (!this.knownNames.has(key)) this.knownNames.set(key, clean);
      return clean;
    }
    #knownNameList() {
      return [...this.knownNames.values()];
    }
    #nameForSurface(surface) {
      if (!surface) return null;
      if (isCardNameSkipped(surface)) {
        const label = String(surface.getAttribute("aria-label") ?? "").trim();
        const match = /^(?:Preview|预览)\s+(.+)$/i.exec(label);
        if (match) return this.#rememberName(match[1]);
      }
      if (surface.matches(CARD_NAME_SELECTOR)) {
        const binding = this.bindings.get(surface);
        if (binding?.node?.isConnected) {
          const current = binding.node.nodeValue;
          if (current === binding.originalText || current === binding.appliedText) {
            return binding.originalName;
          }
        }
        const visible = extractVisibleName(surface);
        if (visible) return this.#rememberName(visible);
        return knownNameInLabel(surface.getAttribute("aria-label"), this.#knownNameList());
      }
      if (surface.matches(CARD_IMAGE_SELECTOR)) {
        const name = extractImageName(surface, this.document.baseURI);
        return name ? this.#rememberName(name) : null;
      }
      const image = surface.querySelector(CARD_IMAGE_SELECTOR);
      if (image) {
        const name = extractImageName(image, this.document.baseURI);
        if (name) return this.#rememberName(name);
      }
      const nameElement = surface.querySelector(CARD_NAME_SELECTOR);
      if (nameElement) {
        const binding = this.bindings.get(nameElement);
        if (binding?.node?.isConnected) {
          const current = binding.node.nodeValue;
          if (current === binding.originalText || current === binding.appliedText) {
            return binding.originalName;
          }
        }
        const visible = extractVisibleName(nameElement);
        if (visible) return this.#rememberName(visible);
      }
      for (const attribute of ["aria-label", "title"]) {
        const name = knownNameInLabel(surface.getAttribute(attribute), this.#knownNameList());
        if (name) return name;
      }
      return null;
    }
    #scheduleOpen(name, anchorElement, delay = this.openDelayMs) {
      if (!this.showText || !this.started) return;
      this.#cancelHide();
      if (this.active?.name === name && this.overlay.isOpen()) {
        this.overlay.refreshPreviewAnchor();
        return;
      }
      if (this.pendingOpen?.name === name) {
        this.pendingOpen.anchorElement = anchorElement;
        return;
      }
      this.#cancelOpen();
      const pending = { name, anchorElement };
      this.pendingOpen = pending;
      this.openTimer = setTimeout(() => {
        this.openTimer = null;
        if (this.pendingOpen !== pending) return;
        this.#tryOpenPending();
      }, delay);
    }
    #tryOpenPending() {
      const pending = this.pendingOpen;
      if (!pending) return;
      if (!this.started || !this.showText) {
        this.#cancelOpen();
        return;
      }
      if (this.#resolveNativePreview(pending.name)) {
        this.#openNow(pending.name, pending.anchorElement);
        return;
      }
      this.openTimer = setTimeout(() => {
        this.openTimer = null;
        if (this.pendingOpen !== pending) return;
        this.#tryOpenPending();
      }, NATIVE_PREVIEW_POLL_MS);
    }
    #openNow(name, anchorElement) {
      const clean = cleanDisplayName(name);
      if (!clean) return;
      this.#cancelOpen();
      const key = normalizeName(clean);
      const token = Symbol(clean);
      this.active = { name: clean, key, token, anchorElement };
      this.overlay.openLoading(clean);
      this.#startPreviewAnchorWatch(token);
      const known = this.resolved.get(key);
      if (known && known.status !== "error") {
        this.overlay.setValue(clean, known);
      }
      this.#request(clean, { useResolved: false, retryError: true }).then((value) => {
        if (!this.active || this.active.token !== token || !this.showText) return;
        if (value.status === "error" && known && known.status !== "error") return;
        this.overlay.setValue(clean, value);
      });
    }
    #scheduleHide(delay = this.hideDelayMs) {
      if (!this.active) {
        this.#cancelOpen();
        return;
      }
      this.#cancelOpen();
      if (this.hideTimer !== null) return;
      const token = this.active.token;
      this.hideTimer = setTimeout(() => {
        this.hideTimer = null;
        if (!this.active || this.active.token !== token) return;
        this.overlay.hide();
      }, delay);
    }
    #cancelOpen() {
      if (this.openTimer !== null) {
        clearTimeout(this.openTimer);
        this.openTimer = null;
      }
      this.pendingOpen = null;
    }
    #cancelHide() {
      if (this.hideTimer !== null) {
        clearTimeout(this.hideTimer);
        this.hideTimer = null;
      }
    }
    #resolveNativePreview(name) {
      const aliases = [name];
      const value = this.resolved.get(normalizeName(name));
      if (value?.record) {
        if (value.record.en) aliases.push(value.record.en);
        for (const face of value.record.faces ?? []) {
          if (face.enName) aliases.push(face.enName);
        }
      }
      return findNativeCardPreview(this.document, aliases);
    }
    #startPreviewAnchorWatch(token) {
      this.#stopPreviewAnchorWatch();
      const tick = () => {
        this.previewAnchorTimer = null;
        if (!this.active || this.active.token !== token || !this.overlay.isOpen() || !this.showText) {
          return;
        }
        const found = this.overlay.refreshPreviewAnchor();
        if (!found) return;
        this.previewAnchorTimer = setTimeout(tick, NATIVE_PREVIEW_WATCH_MS);
      };
      this.previewAnchorTimer = setTimeout(tick, NATIVE_PREVIEW_WATCH_MS);
    }
    #stopPreviewAnchorWatch() {
      if (this.previewAnchorTimer !== null) {
        clearTimeout(this.previewAnchorTimer);
        this.previewAnchorTimer = null;
      }
    }
    #hideNow() {
      this.#cancelOpen();
      this.#cancelHide();
      if (this.overlay.isOpen()) this.overlay.hide();
      else this.#onOverlayHidden();
    }
    #clearOverlay() {
      this.#cancelOpen();
      this.#cancelHide();
      if (this.overlay.isOpen()) this.overlay.hide();
      else this.#onOverlayHidden();
    }
    #onOverlayHidden() {
      this.#cancelOpen();
      this.#cancelHide();
      this.#stopPreviewAnchorWatch();
      this.active = null;
    }
    async #request(name, { useResolved = true, retryError = false, force = false } = {}) {
      const clean = cleanDisplayName(name);
      if (!clean) return { status: "missing" };
      this.#rememberName(clean);
      const key = normalizeName(clean);
      if (!force && useResolved) {
        const existing = this.resolved.get(key);
        if (existing && !(retryError && existing.status === "error")) return existing;
      }
      if (!force && this.inflight.has(key)) return this.inflight.get(key);
      const epoch = this.epoch;
      const version = (this.requestVersions.get(key) ?? 0) + 1;
      this.requestVersions.set(key, version);
      const promise = Promise.resolve().then(() => this.catalog.lookup(clean)).catch((error) => ({
        status: "error",
        error: { code: "internal", retryable: false, message: safeError(error) }
      })).then((value) => {
        if (epoch !== this.epoch || version !== this.requestVersions.get(key)) return value;
        if (this.inflight.get(key) === promise) this.inflight.delete(key);
        this.resolved.set(key, value);
        this.#applyForKey(key, value);
        return value;
      });
      this.inflight.set(key, promise);
      return promise;
    }
    #applyForKey(key, value) {
      for (const binding of this.bindings.values()) {
        if (binding.key === key) this.#applyBinding(binding, value);
      }
    }
    #applyBinding(binding, value) {
      if (!this.translateNames) return;
      const { node, originalText } = binding;
      if (!node.isConnected) return;
      const current = node.nodeValue ?? "";
      if (current !== originalText && current !== binding.appliedText) return;
      if (value.status === "error") return;
      if (value.status === "ok") {
        const translated = translatedLabel(value);
        if (!translated) return;
        const applied = replacePreservingWhitespace(originalText, translated);
        if (applied !== current) node.nodeValue = applied;
        binding.appliedText = applied;
        binding.value = value;
        return;
      }
      if (binding.appliedText !== null) {
        if (current === binding.appliedText) node.nodeValue = originalText;
        binding.appliedText = null;
      }
      binding.value = value;
    }
    #bindNameElement(element3) {
      const node = directNameTextNode(element3);
      if (!node) return;
      const current = node.nodeValue ?? "";
      const existing = this.bindings.get(element3);
      if (existing && existing.node === node) {
        if (existing.appliedText !== null && current === existing.appliedText) return;
        if (current === existing.originalText) {
          const value2 = this.resolved.get(existing.key);
          if (value2) this.#applyBinding(existing, value2);
          else this.#request(existing.originalName);
          return;
        }
      }
      const name = cleanDisplayName(current);
      if (!name) return;
      const key = normalizeName(name);
      const binding = {
        element: element3,
        node,
        originalName: name,
        originalText: current,
        key,
        appliedText: null,
        value: null
      };
      this.bindings.set(element3, binding);
      this.#rememberName(name);
      const value = this.resolved.get(key);
      if (value) this.#applyBinding(binding, value);
      this.#request(name);
    }
    #considerImage(image) {
      const name = extractImageName(image, this.document.baseURI);
      if (!name) return;
      this.#rememberName(name);
      const key = normalizeName(name);
      if (this.resolved.has(key) || this.inflight.has(key)) return;
      if (!this.intersection) {
        this.#request(name);
        return;
      }
      const previous = this.imageNames.get(image);
      if (previous === name) return;
      this.imageNames.set(image, name);
      this.intersection.observe(image);
    }
    #onIntersect(entries) {
      if (!this.started) return;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const name = this.imageNames.get(entry.target);
        this.intersection?.unobserve?.(entry.target);
        if (name) this.#request(name);
      }
    }
    #scanRoot(root) {
      if (isOwnNode(root)) return;
      if (root.nodeType === 3) {
        const nameElement = nameSurfaceForNode(root);
        if (nameElement) this.#bindNameElement(nameElement);
        return;
      }
      if (root.nodeType !== 1) return;
      const surfaces = [];
      if (root.matches(CARD_SURFACE_SELECTOR)) surfaces.push(root);
      for (const element3 of root.querySelectorAll(CARD_SURFACE_SELECTOR)) surfaces.push(element3);
      for (const surface of surfaces) {
        if (isOwnNode(surface)) continue;
        if (isCardNameSkipped(surface)) continue;
        if (surface.matches(CARD_NAME_SELECTOR)) {
          this.#bindNameElement(surface);
        } else if (surface.matches(CARD_IMAGE_SELECTOR)) {
          this.#considerImage(surface);
        } else {
          const image = surface.querySelector(CARD_IMAGE_SELECTOR);
          if (image) this.#considerImage(image);
          const ariaName = this.#nameForSurface(surface);
          if (ariaName) this.#rememberName(ariaName);
        }
      }
    }
    #queueRoot(root) {
      if (!root || isOwnNode(root)) return;
      if (root.nodeType === 3) {
        if (nameSurfaceForNode(root)) this.pendingRoots.add(root);
        return;
      }
      if (root.nodeType !== 1) return;
      if (root.matches(CARD_SURFACE_SELECTOR) || root.querySelector(CARD_SURFACE_SELECTOR)) {
        this.pendingRoots.add(root);
      }
    }
    #observe(records) {
      if (!this.started) return;
      const overlayOpen = this.overlay.isOpen();
      let sitePreviewChanged = false;
      for (const record of records) {
        if (record.type === "characterData") {
          if (record.target.nodeType === 3 && nameSurfaceForNode(record.target)) {
            this.pendingRoots.add(record.target);
          }
        } else if (record.type === "attributes") {
          if (record.target.nodeType === 1 && record.target.matches(CARD_IMAGE_SELECTOR)) {
            this.pendingRoots.add(record.target);
          }
        } else if (record.type === "childList") {
          for (const node of record.addedNodes) {
            if (node.nodeType === 3) {
              if (nameSurfaceForNode(node)) this.pendingRoots.add(node);
            } else if (node.nodeType === 1) {
              this.#queueRoot(node);
              if (overlayOpen && !isOwnNode(node) && (node.matches('[data-variant="anchored"]') || node.querySelector('[data-variant="anchored"]'))) {
                sitePreviewChanged = true;
              }
            }
          }
        }
      }
      if (this.pendingOpen) this.#tryOpenPending();
      if (sitePreviewChanged) this.overlay.refreshPreviewAnchor();
      if (this.active?.anchorElement && !this.active.anchorElement.isConnected) {
        this.#scheduleFlush();
      }
      this.#scheduleFlush();
    }
    #scheduleFlush() {
      if (this.scheduled || !this.started) return;
      this.scheduled = true;
      const run = () => {
        this.scheduled = false;
        this.timer = null;
        this.flush();
      };
      if (typeof this.window.requestAnimationFrame === "function") {
        this.timerKind = "raf";
        this.timer = this.window.requestAnimationFrame(run);
      } else {
        this.timerKind = "timeout";
        this.timer = setTimeout(run, 0);
      }
    }
    #cancelScheduled() {
      if (!this.scheduled) return;
      this.scheduled = false;
      if (this.timer !== null) {
        if (this.timerKind === "raf" && typeof this.window.cancelAnimationFrame === "function") {
          this.window.cancelAnimationFrame(this.timer);
        } else if (this.timerKind === "timeout") {
          clearTimeout(this.timer);
        }
        this.timer = null;
        this.timerKind = null;
      }
    }
  };

  // src/cards/ability-text.js
  var SELF = "";
  var TARGET = "";
  var MAGIC_SYMBOL = /\{[^{}()\s]+\}/g;
  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  function splitLines(text) {
    if (typeof text !== "string") return [];
    return text.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim().replace(/^[•·]\s*/, "")).filter(Boolean);
  }
  function normalizeEnglish(text, names, targets = []) {
    if (typeof text !== "string") return "";
    let value = text.normalize("NFKC").replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014\u2212]/g, "-").replace(/^[\s•·]+/, "").toLowerCase();
    const sortedTargets = [...new Set(targets.filter(Boolean))].map((target) => target.normalize("NFKC").toLowerCase()).filter(Boolean).sort((left, right) => right.length - left.length);
    for (const target of sortedTargets) {
      const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(target)}(?![a-z0-9])`, "g");
      value = value.replace(pattern, TARGET);
    }
    const sortedNames = [...new Set(names.filter(Boolean))].map((name) => name.normalize("NFKC").toLowerCase()).filter(Boolean).sort((left, right) => right.length - left.length);
    for (const name of sortedNames) {
      const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(name)}(?![a-z0-9])`, "g");
      value = value.replace(pattern, SELF);
    }
    return value.replace(/\b(?:this|that)\s+(?:creature|permanent|card|land|artifact|enchantment|planeswalker|spell|object)\b/g, SELF).replace(/\bof their choice\b/g, "").replace(/\bcardname\b/g, SELF).replace(/\bit\b/g, SELF).replace(/~/g, SELF).replace(/\bany target\b/g, TARGET).replace(/\benters the battlefield\b/g, "enters").replace(/\bleaves the battlefield\b/g, "leaves").replace(/[.\s]+$/g, "").replace(/\s+/g, " ").trim();
  }
  function splitAtColon(text) {
    const match = /[:：]/.exec(text);
    if (!match) return null;
    return {
      before: text.slice(0, match.index).trim(),
      after: text.slice(match.index + 1).trim()
    };
  }
  function linePairs(face) {
    const english = splitLines(face.enText);
    const chinese = splitLines(face.zhText);
    if (english.length === 0 || chinese.length === 0) return [];
    if (english.length !== chinese.length) {
      return [{ en: face.enText, zh: face.zhText }];
    }
    return english.map((line, index) => ({ en: line, zh: chinese[index] }));
  }
  function abilityVariants(pair) {
    const variants = [{ en: pair.en, zh: pair.zh }];
    const englishColon = splitAtColon(pair.en);
    const chineseColon = splitAtColon(pair.zh);
    if (englishColon?.after && chineseColon?.after) {
      variants.push({ en: englishColon.after, zh: chineseColon.after });
    }
    return variants;
  }
  function extractDynamicSuffix(description) {
    let core = description.trim();
    const suffixes = [];
    while (true) {
      const match = /\s*\((X|Y|Z)\s*(?:=|is)\s*([^)]+)\)\s*$/i.exec(core);
      if (!match) break;
      suffixes.unshift(`（${match[1].toUpperCase()}=${match[2].trim()}）`);
      core = core.slice(0, match.index).trimEnd();
    }
    return { core, suffix: suffixes.join("") };
  }
  function nameCandidates(record, faces) {
    const candidates = [];
    const seen = /* @__PURE__ */ new Set();
    const add = (name, zh, face, fullRecord = false) => {
      if (!name || !zh) return;
      const key = `${name}\0${zh}\0${face?.enName ?? ""}\0${fullRecord}`;
      if (seen.has(key)) return;
      seen.add(key);
      candidates.push({ name, zh, face, fullRecord });
    };
    for (const face of faces) add(face.enName, face.zhName, face);
    add(record.en, record.zh, null, true);
    return candidates.sort((left, right) => right.name.length - left.name.length);
  }
  function stripCardPrefix(description, record, faces, sourceName) {
    const candidates = nameCandidates(record, faces);
    if (sourceName) {
      const matchingFace = faces.find((face) => face.enName.toLowerCase() === sourceName.toLowerCase());
      candidates.push({
        name: sourceName,
        zh: matchingFace?.zhName ?? (faces.length === 1 ? faces[0].zhName : record.zh),
        face: matchingFace ?? null,
        fullRecord: false
      });
      candidates.sort((left, right) => right.name.length - left.name.length);
    }
    for (const candidate of candidates) {
      const pattern = new RegExp(`^${escapeRegExp(candidate.name)}\\s*[-–—]\\s*`, "i");
      const match = pattern.exec(description);
      if (!match) continue;
      return {
        core: description.slice(match[0].length),
        zhPrefix: candidate.zh,
        face: candidate.face
      };
    }
    return { core: description, zhPrefix: null, face: null };
  }
  function tokensMatchWithTarget(description, candidate) {
    if (!description.includes(TARGET) || !candidate.includes("target")) return false;
    const literalParts = description.split(TARGET).map((part) => part.trim());
    if (literalParts.length < 2) return false;
    const matchFrom = (index, remaining) => {
      const literal = literalParts[index];
      if (!remaining.startsWith(literal)) return false;
      remaining = remaining.slice(literal.length);
      if (index === literalParts.length - 1) return remaining.trim() === "";
      for (let end = remaining.length; end >= 0; end -= 1) {
        const gap = remaining.slice(0, end);
        if (!/\btarget\b/.test(gap)) continue;
        if (gap.trim().split(/\s+/).length > 12) continue;
        if (matchFrom(index + 1, remaining.slice(end))) return true;
      }
      return false;
    };
    return matchFrom(0, candidate);
  }
  function targetForFace(face, description, names, targetNames) {
    if (!face?.enText || !face.zhText || face.sources?.text === "english") return null;
    const normalizedDescription = normalizeEnglish(description, names, targetNames);
    if (!normalizedDescription) return null;
    const matches = /* @__PURE__ */ new Set();
    for (const pair of linePairs(face)) {
      for (const variant of abilityVariants(pair)) {
        const normalizedCandidate = normalizeEnglish(variant.en, names, targetNames);
        if (variant.zh && (normalizedCandidate === normalizedDescription || tokensMatchWithTarget(normalizedDescription, normalizedCandidate))) {
          matches.add(variant.zh.trim());
        }
      }
    }
    if (matches.size !== 1) return null;
    return [...matches][0];
  }
  function matchAbilityText(value, description, {
    sourceName = "",
    targets: targetNames = []
  } = {}) {
    if (!value || value.status !== "ok" || !value.record) return null;
    const record = value.record;
    if (!record.hasZh || !description) return null;
    const faces = value.faceIndex === null || value.faceIndex === void 0 ? record.faces : [record.faces[value.faceIndex]].filter(Boolean);
    if (faces.length === 0) return null;
    const text = String(description).replace(/\r\n?/g, "\n").trim();
    if (!text) return null;
    const { core: withoutSuffix, suffix } = extractDynamicSuffix(text);
    const { core, zhPrefix, face: prefixFace } = stripCardPrefix(withoutSuffix, record, faces, sourceName);
    if (!core) return null;
    const allowedFaces = prefixFace ? [prefixFace] : faces;
    const names = [];
    for (const face of allowedFaces) {
      if (face.enName) names.push(face.enName);
      if (record.en) names.push(record.en);
      if (sourceName) names.push(sourceName);
    }
    const matches = /* @__PURE__ */ new Set();
    for (const face of allowedFaces) {
      const target = targetForFace(face, core, names, targetNames);
      if (target) matches.add(target);
    }
    if (matches.size !== 1) return null;
    return {
      core,
      translated: [...matches][0],
      zhPrefix,
      suffix,
      faces: allowedFaces,
      record
    };
  }
  function translateAbilityText(value, description, options = {}) {
    const match = matchAbilityText(value, description, options);
    if (!match) return null;
    return `${match.zhPrefix ? `${match.zhPrefix} - ` : ""}${match.translated}${match.suffix}`;
  }
  function labelKey(value) {
    return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function addSelfMatches(matches, text, pattern, kind) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      matches.push({
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        kind
      });
    }
  }
  function orderedNonOverlapping(matches) {
    const sorted = [...matches].sort((left, right) => left.start - right.start || right.end - right.start - (left.end - left.start));
    const selected = [];
    for (const match of sorted) {
      if (selected.some((item) => match.start < item.end && match.end > item.start)) continue;
      selected.push(match);
    }
    return selected;
  }
  function englishSelfReferences(text, names) {
    const matches = [];
    const sortedNames = [...new Set(names.filter(Boolean))].sort((left, right) => right.length - left.length);
    for (const name of sortedNames) {
      const pattern = new RegExp(
        `(?<![a-z0-9])${escapeRegExp(name)}(?![a-z0-9])`,
        "gi"
      );
      addSelfMatches(matches, text, pattern, "name");
    }
    addSelfMatches(
      matches,
      text,
      /\b(?:this|that)\s+(?:creature|permanent|card|land|artifact|enchantment|planeswalker|spell|object)\b/gi,
      "self"
    );
    addSelfMatches(matches, text, /\bcardname\b/gi, "self");
    addSelfMatches(matches, text, /\bit\b/gi, "self");
    addSelfMatches(matches, text, /~/g, "self");
    return orderedNonOverlapping(matches);
  }
  var CHINESE_SELF_TERMS = [
    "此生物",
    "该生物",
    "此永久物",
    "该永久物",
    "此咒语",
    "该咒语",
    "此神器",
    "该神器",
    "此结界",
    "该结界",
    "此鹏洛客",
    "该鹏洛客",
    "此物件",
    "该物件",
    "此牌",
    "该牌",
    "它"
  ];
  function chineseSelfReferences(text, names) {
    const matches = [];
    const sortedNames = [...new Set(names.filter(Boolean))].sort((left, right) => right.length - left.length);
    for (const name of sortedNames) {
      addSelfMatches(matches, text, new RegExp(escapeRegExp(name), "g"), "name");
    }
    for (const term of [...CHINESE_SELF_TERMS].sort((left, right) => right.length - left.length)) {
      const suffix = term === "它" ? "(?<!其)" : term.endsWith("牌") ? "(?![手库名])" : "";
      addSelfMatches(matches, text, new RegExp(`${term === "它" ? suffix : ""}${escapeRegExp(term)}`, "g"), "self");
    }
    return orderedNonOverlapping(matches);
  }
  function translateAbilitySegments(value, description, {
    sourceName = "",
    targets: targetNames = [],
    nameLinks = []
  } = {}) {
    const match = matchAbilityText(value, description, { sourceName, targets: targetNames });
    if (!match) return null;
    const prefix = match.zhPrefix ? `${match.zhPrefix} - ` : "";
    const fullText = `${prefix}${match.translated}${match.suffix}`;
    const rawLinks = (nameLinks ?? []).map(labelKey).filter(Boolean);
    const links = [...new Set(rawLinks)];
    if (rawLinks.length === 0) return [{ type: "text", text: fullText }];
    const englishNames = [
      ...match.faces.map((face) => face.enName),
      match.record.en,
      sourceName,
      ...nameLinks
    ];
    const chineseNames = [
      ...match.faces.map((face) => face.zhName),
      match.record.zh
    ];
    const englishRefs = englishSelfReferences(match.core, englishNames);
    const chineseRefs = chineseSelfReferences(match.translated, chineseNames);
    if (englishRefs.length === 0 || englishRefs.length !== chineseRefs.length) return null;
    const linked = new Set(links);
    const linkedRefs = englishRefs.filter((reference) => reference.kind === "name" && linked.has(labelKey(reference.text))).length;
    if (linkedRefs !== rawLinks.length) return null;
    const segments = [];
    if (prefix) segments.push({ type: "text", text: prefix });
    let cursor = 0;
    for (let index = 0; index < englishRefs.length; index += 1) {
      const english = englishRefs[index];
      const chinese = chineseRefs[index];
      if (chinese.start < cursor) return null;
      if (chinese.start > cursor) {
        segments.push({ type: "text", text: match.translated.slice(cursor, chinese.start) });
      }
      const isLinked = english.kind === "name" && linked.has(labelKey(english.text));
      if (isLinked) segments.push({ type: "name" });
      else segments.push({ type: "text", text: match.translated.slice(chinese.start, chinese.end) });
      cursor = chinese.end;
    }
    if (cursor < match.translated.length) {
      segments.push({ type: "text", text: match.translated.slice(cursor) });
    }
    if (match.suffix) segments.push({ type: "text", text: match.suffix });
    return segments;
  }
  var FORGE_PROMPT_ZH = /* @__PURE__ */ new Map([
    [
      "if a commander is in a graveyard or in exile and that card was put into that zone since the last time state-based actions were checked, its owner may put it into the command zone.",
      "如果指挥官在坟墓场或放逐区中，且该牌自上次检查状态动作以来被置入该区域，其拥有者可以将其置入统帅区。"
    ],
    [
      "if a commander is in a graveyard or in exile and that object was put into that zone since the last time state-based actions were checked, its owner may put it into the command zone.",
      "如果指挥官在坟墓场或放逐区中，且该物件自上次检查状态动作以来被置入该区域，其拥有者可以将其置入统帅区。"
    ],
    [
      "if a commander would be put into its owner's hand or library from anywhere, its owner may put it into the command zone instead.",
      "如果指挥官将从任何区域被置入其拥有者的手牌或牌库，其拥有者可以改为将其置入统帅区。"
    ],
    [
      "if a commander would be put into its owner's graveyard or exile from anywhere, that player may put it into the command zone instead.",
      "如果指挥官将从任何区域被置入其拥有者的坟墓场或放逐区，该牌手可以改为将其置入统帅区。"
    ],
    [
      "if a commander would be exiled or put into hand, graveyard, or library from anywhere, that player may put it into the command zone instead.",
      "如果指挥官将从任何区域被放逐，或被置入手牌、坟墓场或牌库，该牌手可以改为将其置入统帅区。"
    ],
    [
      "if a signature spell would be put into another zone from the stack, put it into the command zone instead.",
      "如果符印咒语将从堆叠被置入另一个区域，改为将其置入统帅区。"
    ]
  ]);
  function normalizePrompt(text) {
    return String(text ?? "").replace(/\r\n?/g, " ").replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim();
  }
  function promptCardName(value, faces, sourceName) {
    const source = String(sourceName ?? "").trim();
    if (!source) return null;
    const face = faces.find((item) => item.enName?.toLowerCase() === source.toLowerCase());
    const zh = face?.zhName ?? (value.record.en?.toLowerCase() === source.toLowerCase() ? value.record.zh : null) ?? translatedLabel(value);
    if (!zh) return null;
    return { en: source, zh };
  }
  function translatePromptCardName(value, sourceName) {
    if (!value || value.status !== "ok" || !value.record || !value.record.hasZh) return null;
    const record = value.record;
    const faces = value.faceIndex === null || value.faceIndex === void 0 ? record.faces ?? [] : [record.faces[value.faceIndex]].filter(Boolean);
    return promptCardName(value, faces, sourceName)?.zh ?? null;
  }
  function translatePromptText(value, prompt, {
    sourceName = ""
  } = {}) {
    if (!value || value.status !== "ok" || !value.record || !value.record.hasZh) return null;
    const text = normalizePrompt(prompt);
    if (!text) return null;
    const record = value.record;
    const faces = value.faceIndex === null || value.faceIndex === void 0 ? record.faces ?? [] : [record.faces[value.faceIndex]].filter(Boolean);
    const name = promptCardName(value, faces, sourceName);
    let core = text;
    let prefix = "";
    if (name) {
      const pattern = new RegExp(`^${escapeRegExp(name.en)}\\s*[:：]\\s*`, "i");
      const match = pattern.exec(core);
      if (match) {
        prefix = `${name.zh}：`;
        core = core.slice(match[0].length).trim();
      }
    }
    const translated = FORGE_PROMPT_ZH.get(core.toLowerCase());
    if (!translated) return null;
    return `${prefix}${translated}`;
  }
  function translatePromptTemplate(value, prompt, {
    sourceName = ""
  } = {}) {
    if (!value || value.status !== "ok" || !value.record || !value.record.hasZh) return null;
    const text = normalizePrompt(prompt);
    if (!text) return null;
    const record = value.record;
    const faces = value.faceIndex === null || value.faceIndex === void 0 ? record.faces ?? [] : [record.faces[value.faceIndex]].filter(Boolean);
    const name = promptCardName(value, faces, sourceName);
    if (!name) return null;
    const drawFor = /^Draw (\d+) card\(s\) for (.+?)\?$/i.exec(text);
    if (drawFor && labelKey(drawFor[2]) === labelKey(name.en)) {
      return [
        { type: "name" },
        { type: "text", text: `：抓 ${drawFor[1]} 张牌？` }
      ];
    }
    if (/^Do you want to draw a card\?$/i.test(text)) {
      return [{ type: "text", text: "你想抓一张牌吗？" }];
    }
    const drawQuestion = /^Do you want to draw (\d+) cards?\?$/i.exec(text);
    if (drawQuestion) {
      return [{ type: "text", text: `你想抓 ${drawQuestion[1]} 张牌吗？` }];
    }
    const payLife = /^Pay (\d+) life\?$/i.exec(text);
    if (payLife) {
      return [{ type: "text", text: `支付 ${payLife[1]} 点生命？` }];
    }
    if (/^Do you want to sacrifice\?$/i.test(text)) {
      return [{ type: "text", text: "要牺牲吗？" }];
    }
    return null;
  }
  var DAMAGE_ASSIGNMENT_CLAUSES_ZH = /* @__PURE__ */ new Map([
    ["divide it among the blockers", "在阻挡者之间分配伤害"],
    ["divide it among the blockers and the defending player", "在阻挡者与防御牌手之间分配伤害"],
    ["divide it among the blockers and the defending planeswalker", "在阻挡者与防御鹏洛客之间分配伤害"],
    [
      "assign lethal to each before it tramples over",
      "必须先为每个阻挡者分配致命伤害，才能将溢出伤害分配给防御牌手"
    ],
    [
      "assign lethal to each blocker before it tramples over",
      "必须先为每个阻挡者分配致命伤害，才能将溢出伤害分配给防御牌手"
    ],
    [
      "assign lethal to the blocker before it tramples over",
      "必须先为该阻挡者分配致命伤害，才能将溢出伤害分配给防御牌手"
    ],
    [
      "assign lethal to the blocker before it can trample over",
      "必须先为该阻挡者分配致命伤害，才能将溢出伤害分配给防御牌手"
    ],
    ["assign the excess to the defending player", "将溢出伤害分配给防御牌手"],
    ["assign the excess damage to the defending player", "将溢出伤害分配给防御牌手"],
    ["assign the remaining damage to the defending player", "将剩余伤害分配给防御牌手"],
    ["assign the rest of the damage to the defending player", "将剩余伤害分配给防御牌手"],
    ["assign the rest to the defending player", "将剩余伤害分配给防御牌手"]
  ]);
  function translateDamageDescription(value, message, {
    sourceName = ""
  } = {}) {
    if (!value || value.status !== "ok" || !value.record || !value.record.hasZh) return null;
    const text = normalizePrompt(message).replace(/[\u2013\u2014\u2212]/g, "-");
    if (!text) return null;
    const record = value.record;
    const faces = value.faceIndex === null || value.faceIndex === void 0 ? record.faces ?? [] : [record.faces[value.faceIndex]].filter(Boolean);
    const name = promptCardName(value, faces, sourceName);
    if (!name) return null;
    const match = /^(.+?) deals (\d+) damage - (.+)$/i.exec(text);
    if (!match || labelKey(match[1]) !== labelKey(name.en)) return null;
    const clauses = match[3].replace(/[.。]\s*$/, "").split(/\s*;\s*/).map((clause) => clause.replace(/\s+/g, " ").trim().toLowerCase());
    if (clauses.length === 0) return null;
    const translated = clauses.map((clause) => DAMAGE_ASSIGNMENT_CLAUSES_ZH.get(clause));
    if (translated.some((clause) => !clause)) return null;
    return `${name.zh}造成${match[2]}点伤害——${translated.join("；")}。`;
  }
  function splitAbilitySymbols(text) {
    const segments = [];
    const tokens = [];
    let last = 0;
    for (const match of String(text ?? "").matchAll(MAGIC_SYMBOL)) {
      segments.push(text.slice(last, match.index));
      tokens.push(match[0]);
      last = match.index + match[0].length;
    }
    segments.push(text.slice(last));
    return { segments, tokens };
  }

  // src/cards/stack-localizer.js
  function cleanDisplayName2(value) {
    const name = String(value ?? "").replace(/\s+/g, " ").trim();
    return isPlausibleCardName(name) ? name : null;
  }
  function abilityNameElement(root) {
    const header = root?.firstElementChild;
    const nameElement = header?.firstElementChild;
    return nameElement?.tagName === "SPAN" ? nameElement : null;
  }
  function promptNameElement(root) {
    const title = root.querySelector(QUESTION_SURFACE_TITLE_SELECTOR);
    if (!title) return null;
    for (const child of title.children) {
      if (child.tagName === "BUTTON" || child.getAttribute("role") === "button") return child;
    }
    return title;
  }
  function abilityMenuSourceName(root) {
    const label = String(root.getAttribute("aria-label") ?? "").trim();
    const match = /^Abilities for\s+(.+)$/i.exec(label);
    return match ? match[1].trim() : "";
  }
  function damagePanelTitleElement(root) {
    const ids = String(root.getAttribute("aria-labelledby") ?? "").trim().split(/\s+/).filter(Boolean);
    if (ids.length === 0) return null;
    for (const element3 of root.querySelectorAll("[id]")) {
      if (ids.includes(element3.id)) return element3;
    }
    return null;
  }
  function damagePanelMessageElement(root) {
    const title = damagePanelTitleElement(root);
    const sibling = title?.nextElementSibling;
    if (sibling?.tagName === "P") return sibling;
    return root.querySelector(".bp-dmg-head p");
  }
  function damageRowNameElement(row) {
    const controls = row.querySelector(DAMAGE_ROW_KEYS_SELECTOR);
    const label = controls?.previousElementSibling;
    const name = label?.firstElementChild;
    return name?.tagName === "SPAN" ? name : null;
  }
  function damageRowLabelTranslation(label, originalName, displayName) {
    const englishName = String(originalName ?? "").replace(/\s+/g, " ").trim();
    if (!englishName) return null;
    const statusPrefix = `${englishName}: `;
    if (label.startsWith(statusPrefix)) {
      const status = label.slice(statusPrefix.length);
      if (status === "locked until every blocker has lethal damage") {
        return `${displayName}：须先为所有阻挡者分配致命伤害`;
      }
      const lethal = /^(\d+) of (\d+) lethal$/.exec(status);
      if (lethal) return `${displayName}：已分配 ${lethal[1]} 点，致命伤害需 ${lethal[2]} 点`;
      const amount = /^(\d+)$/.exec(status);
      if (amount) return `${displayName}：已分配 ${amount[1]} 点`;
      return null;
    }
    const controls = /* @__PURE__ */ new Map([
      [`Remove 1 damage from ${englishName}`, `从${displayName}移除 1 点伤害`],
      [`Assign 1 damage to ${englishName}`, `向${displayName}分配 1 点伤害`],
      [`Damage to ${englishName}`, `分配给${displayName}的伤害`],
      [`Assign lethal to ${englishName}`, `向${displayName}分配致命伤害`],
      [`Assign all to ${englishName}`, `将剩余伤害全部分配给${displayName}`]
    ]);
    return controls.get(label) ?? null;
  }
  function dockCaptionSourceName(text) {
    const normalized = String(text ?? "").replace(/[\u2013\u2014\u2212]/g, "-");
    const match = /^(.+?) deals \d+ damage - /i.exec(normalized);
    return match ? cleanDisplayName2(match[1]) : null;
  }
  function dockCaptionSourceState(element3) {
    const nodes = [];
    for (const child of element3.childNodes) {
      if (child.nodeType === 3) {
        if ((child.nodeValue ?? "").trim() !== "") nodes.push(child);
        continue;
      }
      if (child.nodeType === 1 && (child.textContent ?? "").trim() !== "") return null;
    }
    const node = nodes[0];
    if (!node) return null;
    const originalText = node.nodeValue ?? "";
    const suffixMatch = /(\s*[·•]\s*)$/.exec(originalText);
    const inlineSuffix = suffixMatch ? suffixMatch[1] : "";
    return {
      node,
      originalText,
      rawName: originalText.slice(0, originalText.length - inlineSuffix.length),
      inlineSuffix,
      appliedText: null
    };
  }
  function abilityLineKey(value) {
    return String(value ?? "").replace(/[\u2013\u2014\u2212]/g, "-").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function collectTooltipText(body) {
    const entries = [];
    const visit = (parent) => {
      for (const child of parent.childNodes) {
        if (child.nodeType === 3) {
          entries.push({ kind: "text", node: child, original: child.nodeValue ?? "" });
          continue;
        }
        if (child.nodeType !== 1) continue;
        if (child.tagName === "SVG" || child.tagName === "SCRIPT" || child.tagName === "STYLE" || child.getAttribute("aria-hidden") === "true") continue;
        if (child.tagName === "IMG") {
          entries.push({ kind: "symbol", node: child, token: imageToken(child) });
          continue;
        }
        visit(child);
      }
    };
    visit(body);
    if (entries.length === 0) return null;
    if (!entries.some((entry) => entry.kind !== "text" || (entry.node.nodeValue ?? "").trim() !== "")) {
      return null;
    }
    return { entries, text: entriesText(entries, true) };
  }
  function imageToken(image) {
    return image.getAttribute("alt") || image.getAttribute("title") || "";
  }
  var PROMPT_INLINE_TAGS = /* @__PURE__ */ new Set([
    "SPAN",
    "BUTTON",
    "STRONG",
    "EM",
    "B",
    "I",
    "S",
    "MARK",
    "SMALL",
    "ABBR"
  ]);
  function collectPromptBody(body) {
    const entries = [];
    let valid = true;
    const visit = (parent, nameElement) => {
      for (const child of parent.childNodes) {
        if (child.nodeType === 3) {
          entries.push({
            kind: nameElement ? "name" : "text",
            node: child,
            original: child.nodeValue ?? "",
            nameElement
          });
          continue;
        }
        if (child.nodeType === 1 && child.tagName === "IMG") {
          entries.push({ kind: "symbol", node: child, token: imageToken(child) });
          continue;
        }
        if (child.nodeType !== 1) {
          valid = false;
          continue;
        }
        const isName = child.matches(`${QUESTION_SURFACE_NAME_SELECTOR}, .gl-card-name`);
        if (isName || PROMPT_INLINE_TAGS.has(child.tagName)) {
          if (!child.hasChildNodes()) {
            const slot = child.ownerDocument.createTextNode("");
            child.appendChild(slot);
            entries.push({
              kind: isName ? "name" : nameElement ? "name" : "text",
              node: slot,
              original: "",
              nameElement: isName ? child : nameElement
            });
            continue;
          }
          visit(child, isName ? child : nameElement);
          continue;
        }
        valid = false;
      }
    };
    visit(body, null);
    if (!valid || entries.length === 0) return null;
    return { entries, text: entriesText(entries, true) };
  }
  function splitPromptEntries(entries) {
    const groups = [];
    const gaps = [[]];
    for (const entry of entries) {
      if (entry.kind !== "name") {
        gaps[gaps.length - 1].push(entry);
        continue;
      }
      let group = groups[groups.length - 1];
      if (!group || group.element !== entry.nameElement) {
        group = { element: entry.nameElement, entries: [] };
        groups.push(group);
        gaps.push([]);
      }
      group.entries.push(entry);
    }
    return { groups, gaps };
  }
  function splitPromptSegments(segments) {
    const gaps = [""];
    let nameCount = 0;
    for (const segment of segments ?? []) {
      if (segment.type === "name") {
        nameCount += 1;
        gaps.push("");
      } else {
        gaps[gaps.length - 1] += segment.text ?? "";
      }
    }
    return { gaps, nameCount };
  }
  function planPromptSegments(entries, segments) {
    const { groups, gaps } = splitPromptEntries(entries);
    const split = splitPromptSegments(segments);
    if (split.nameCount !== groups.length || split.gaps.length !== gaps.length) return null;
    const updates = [];
    for (let index = 0; index < gaps.length; index += 1) {
      const plan = planBodyUpdate(gaps[index], split.gaps[index]);
      if (!plan) return null;
      updates.push(...plan);
    }
    return updates;
  }
  function collectBody(body) {
    const preview = body.getAttribute("data-testid") === "ability-preview-body";
    const entries = [];
    let text = "";
    for (const child of body.childNodes) {
      if (child.nodeType === 3) {
        entries.push({ kind: "text", node: child, original: child.nodeValue ?? "" });
        text += child.nodeValue ?? "";
        continue;
      }
      if (child.nodeType === 1 && child.tagName === "IMG") {
        const token = imageToken(child);
        entries.push({ kind: "symbol", node: child, token });
        text += token;
        continue;
      }
      if (preview && child.nodeType === 1 && child.tagName === "DIV") continue;
      return null;
    }
    return { entries, text };
  }
  function sameEntries(left, right) {
    if (!left || !right || left.length !== right.length) return false;
    for (let index = 0; index < left.length; index += 1) {
      if (left[index].kind !== right[index].kind || left[index].node !== right[index].node) {
        return false;
      }
    }
    return true;
  }
  function inlineText(entries) {
    let text = "";
    for (const entry of entries ?? []) {
      if (entry.kind === "symbol") text += entry.token;
      else text += entry.node.nodeValue ?? "";
    }
    return text;
  }
  function entriesText(entries, original = false) {
    let text = "";
    for (const entry of entries ?? []) {
      if (entry.kind === "symbol") text += entry.token;
      else text += original ? entry.original ?? "" : entry.node.nodeValue ?? "";
    }
    return text;
  }
  function entriesIntact(entries, applied) {
    for (const entry of entries ?? []) {
      if (entry.kind === "symbol") continue;
      const current = entry.node.nodeValue ?? "";
      if (current === (entry.original ?? "")) continue;
      if (applied?.has(entry.node) && current === applied.get(entry.node)) continue;
      return false;
    }
    return true;
  }
  function planBodyUpdate(entries, translated) {
    const { segments, tokens } = splitAbilitySymbols(translated);
    const originalTokens = entries.filter((entry) => entry.kind === "symbol").map((entry) => entry.token);
    if (tokens.length !== originalTokens.length || tokens.some((token, index) => token !== originalTokens[index])) {
      return null;
    }
    const groups = [[]];
    for (const entry of entries) {
      if (entry.kind === "symbol") groups.push([]);
      else groups[groups.length - 1].push(entry.node);
    }
    if (groups.length !== segments.length) return null;
    const plan = [];
    for (let index = 0; index < groups.length; index += 1) {
      const nodes = groups[index];
      const segment = segments[index];
      if (nodes.length === 0) {
        if (segment.trim() !== "") return null;
        continue;
      }
      plan.push({ node: nodes[0], value: segment });
      for (let rest = 1; rest < nodes.length; rest += 1) {
        plan.push({ node: nodes[rest], value: "" });
      }
    }
    return plan;
  }
  function promptSegmentsText(segments, name) {
    return segments.map((segment) => segment.type === "name" ? name : segment.text ?? "").join("");
  }
  function prefixNameSegments(count, rule) {
    const segments = [];
    for (let index = 0; index < count; index += 1) {
      if (index > 0) segments.push({ type: "text", text: "、" });
      segments.push({ type: "name" });
    }
    segments.push({ type: "text", text: `：${rule}` });
    return segments;
  }
  function cleanTargetText(value) {
    return String(value ?? "").replace(/^[\s→]+/g, "").replace(/\s+/g, " ").trim();
  }
  var StackLocalizer = class {
    constructor({
      catalog,
      document: document2,
      window: window2,
      translateNames = true,
      translateText = true
    }) {
      this.catalog = catalog;
      this.document = document2;
      this.window = window2;
      this.translateNames = Boolean(translateNames);
      this.translateText = Boolean(translateText);
      this.started = false;
      this.epoch = 0;
      this.observer = null;
      this.bindings = /* @__PURE__ */ new Map();
      this.resolved = /* @__PURE__ */ new Map();
      this.inflight = /* @__PURE__ */ new Map();
      this.pendingRoots = /* @__PURE__ */ new Set();
      this.scheduled = false;
      this.timer = null;
      this.timerKind = null;
    }
    start() {
      if (this.started) return;
      const root = this.document.body;
      if (!root) return;
      this.started = true;
      this.epoch += 1;
      this.observer = new this.window.MutationObserver((records) => this.#observe(records));
      this.observer.observe(root, {
        subtree: true,
        childList: true,
        characterData: true
      });
      this.scan(root);
    }
    stop() {
      if (!this.started) return;
      this.started = false;
      this.epoch += 1;
      this.observer?.disconnect();
      this.observer = null;
      this.#cancelScheduled();
      this.pendingRoots.clear();
      this.#restoreAll();
      this.bindings.clear();
      this.resolved.clear();
      this.inflight.clear();
    }
    scan(root = this.document.body) {
      if (!this.started || !root) return;
      this.#queueRoots(root);
      this.#scheduleFlush();
    }
    flush() {
      this.#cancelScheduled();
      const roots = [...this.pendingRoots];
      this.pendingRoots.clear();
      for (const root of roots) {
        if (root.isConnected) this.#processRoot(root);
        else this.bindings.delete(root);
      }
      for (const root of this.bindings.keys()) {
        if (!root.isConnected) this.bindings.delete(root);
      }
    }
    refresh() {
      if (!this.started) return;
      this.epoch += 1;
      this.resolved.clear();
      this.inflight.clear();
      this.#restoreAll();
      this.scan(this.document.body);
    }
    setTranslateNames(value) {
      const enabled = Boolean(value);
      if (this.translateNames === enabled) return;
      this.translateNames = enabled;
      if (!enabled) {
        for (const binding of this.bindings.values()) {
          this.#restoreName(binding);
          this.#restoreBodyNames(binding);
          this.#restoreDamageNames(binding);
          this.#restoreDamageRowLabels(binding);
          this.#restoreDockSource(binding);
        }
        return;
      }
      if (!this.started) return;
      for (const binding of this.bindings.values()) this.#ensureValue(binding);
    }
    setTranslateText(value) {
      const enabled = Boolean(value);
      if (this.translateText === enabled) return;
      this.translateText = enabled;
      if (!enabled) {
        for (const binding of this.bindings.values()) {
          this.#restoreDockMessages(binding);
          this.#restoreDamageRowLabels(binding);
          this.#restoreBodyText(binding);
        }
        return;
      }
      if (!this.started) return;
      for (const binding of this.bindings.values()) this.#ensureValue(binding);
    }
    #restoreAll() {
      for (const binding of this.bindings.values()) {
        this.#restoreName(binding);
        this.#restoreBody(binding);
        this.#restoreDamageNames(binding);
        this.#restoreDamageRowLabels(binding);
        this.#restoreDockCaption(binding);
      }
    }
    #restoreName(binding) {
      if (!binding.nameNode || binding.nameAppliedText === null) return;
      if (binding.nameNode.nodeValue === binding.nameAppliedText) {
        binding.nameNode.nodeValue = binding.nameOriginalText;
      }
      binding.nameAppliedText = null;
    }
    #restoreBody(binding) {
      this.#restoreBodyText(binding);
      this.#restoreBodyNames(binding);
    }
    #restoreBodyText(binding) {
      if (binding.abilityMenu) {
        for (const state of binding.rows?.values() ?? []) this.#restoreMenuRow(state);
        return;
      }
      for (const state of binding.sourceStates?.values() ?? []) this.#restoreSourceState(state);
      this.#restoreBodyEntries(binding, (entry) => entry.kind !== "name");
      if (binding.titleOriginal !== null && binding.body && binding.body.getAttribute("title") === binding.titleApplied) {
        binding.body.setAttribute("title", binding.titleOriginal);
      }
      binding.titleApplied = null;
    }
    #restoreBodyNames(binding) {
      this.#restoreBodyEntries(binding, (entry) => entry.kind === "name");
    }
    #restoreDamageRow(state) {
      if (!state?.node || state.appliedText === null) return;
      if (state.node.nodeValue === state.appliedText) {
        state.node.nodeValue = state.originalName;
      }
      state.appliedText = null;
    }
    #restoreDamageLabel(state) {
      if (!state?.element || state.applied === null) return;
      if (state.element.getAttribute("aria-label") === state.applied) {
        state.element.setAttribute("aria-label", state.original);
      }
      state.applied = null;
    }
    #restoreDamageNames(binding) {
      for (const state of binding.damageRows?.values() ?? []) {
        this.#restoreDamageRow(state);
      }
    }
    #restoreDamageRowLabels(binding) {
      for (const state of binding.damageRowLabels?.values() ?? []) {
        this.#restoreDamageLabel(state);
      }
    }
    #restoreDockSource(binding) {
      const state = binding.dockSource;
      if (!state || state.appliedText === null) return;
      if (state.node.isConnected && state.node.nodeValue === state.appliedText) {
        state.node.nodeValue = state.originalText;
      }
      state.appliedText = null;
    }
    #restoreDockMessage(state) {
      if (!state?.node || state.appliedText === null) return;
      if (state.node.isConnected && state.node.nodeValue === state.appliedText) {
        state.node.nodeValue = state.originalText;
      }
      state.appliedText = null;
    }
    #restoreDockMessages(binding) {
      for (const state of binding.dockMessages?.values() ?? []) {
        this.#restoreDockMessage(state);
      }
    }
    #restoreDockCaption(binding) {
      this.#restoreDockSource(binding);
      this.#restoreDockMessages(binding);
    }
    #restoreBodyEntries(binding, matches) {
      if (!binding.bodyEntries || !binding.bodyApplied) return;
      for (const entry of binding.bodyEntries) {
        if (entry.kind === "symbol" || !matches(entry)) continue;
        const applied = binding.bodyApplied.get(entry.node);
        if (applied !== void 0 && entry.node.nodeValue === applied) {
          entry.node.nodeValue = entry.original;
        }
        binding.bodyApplied.delete(entry.node);
      }
      binding.bodyAppliedRendered = inlineText(binding.bodyEntries);
    }
    #processRoot(root) {
      const spellDescription = root.matches(STACK_SPELL_DESCRIPTION_SELECTOR);
      const questionPanel = root.matches(QUESTION_PANEL_SELECTOR);
      const questionSurface = root.matches(QUESTION_SURFACE_SELECTOR);
      const promptShell = root.matches(PROMPT_SHELL_SELECTOR);
      const abilityMenu = root.matches(ABILITY_MENU_SELECTOR);
      const abilityTooltip = root.matches(ABILITY_TOOLTIP_SELECTOR);
      const damagePanel = root.matches(DAMAGE_PANEL_SELECTOR);
      const dockCaption = root.matches(DOCK_CAPTION_SELECTOR);
      let binding = this.bindings.get(root);
      if (!binding) {
        binding = {
          root,
          spellDescription,
          questionPanel,
          questionSurface,
          promptShell,
          abilityMenu,
          abilityTooltip,
          damagePanel,
          dockCaption
        };
        this.bindings.set(root, binding);
      }
      if (abilityTooltip) {
        this.#processAbilityTooltip(binding, root);
        return;
      }
      if (abilityMenu) {
        this.#processAbilityMenu(binding, root);
        return;
      }
      if (dockCaption) {
        this.#processDockCaption(binding, root);
        this.#ensureValue(binding);
        return;
      }
      if (spellDescription) this.#syncSpellName(binding, root);
      else this.#syncName(binding, root);
      this.#syncBody(binding, root);
      this.#syncSources(binding, root);
      if (damagePanel) this.#syncDamageRows(binding, root);
      this.#ensureValue(binding);
    }
    #processAbilityMenu(binding, root) {
      const sourceName = abilityMenuSourceName(root);
      if (binding.nameOriginalName !== sourceName) {
        for (const state of binding.rows?.values() ?? []) this.#restoreMenuRow(state);
        binding.nameOriginalName = sourceName;
        binding.key = sourceName ? normalizeName(sourceName) : null;
        binding.rows = /* @__PURE__ */ new Map();
      }
      const rows = binding.rows ?? /* @__PURE__ */ new Map();
      binding.rows = rows;
      const seen = /* @__PURE__ */ new Set();
      for (const row of root.querySelectorAll(ABILITY_MENU_ROW_SELECTOR)) {
        const body = row.querySelector(ABILITY_MENU_DESCRIPTION_SELECTOR);
        if (!body || seen.has(body)) continue;
        seen.add(body);
        let state = rows.get(body);
        if (!state) {
          const collected = collectBody(body);
          if (!collected) continue;
          state = {
            body,
            entries: collected.entries,
            originalText: collected.text,
            applied: null
          };
          rows.set(body, state);
          continue;
        }
        if (!entriesIntact(state.entries, state.applied)) {
          this.#restoreMenuRow(state);
          const refreshed = collectBody(body);
          if (!refreshed) continue;
          state.entries = refreshed.entries;
          state.originalText = refreshed.text;
        }
      }
      for (const body of rows.keys()) {
        if (!body.isConnected || !seen.has(body)) rows.delete(body);
      }
      this.#ensureValue(binding);
    }
    #restoreMenuRow(state) {
      if (!state?.applied) return;
      for (const entry of state.entries ?? []) {
        if (entry.kind === "symbol") continue;
        const applied = state.applied.get(entry.node);
        if (applied !== void 0 && entry.node.nodeValue === applied) {
          entry.node.nodeValue = entry.original;
        }
      }
      state.applied = null;
    }
    #processAbilityTooltip(binding, root) {
      const collected = collectTooltipText(root);
      if (!collected) {
        binding.body = null;
        binding.bodyEntries = null;
        binding.bodyApplied = null;
        binding.bodyAppliedRendered = null;
        return;
      }
      binding.body = root;
      binding.titleOriginal = null;
      binding.titleApplied = null;
      if (binding.body !== root || !sameEntries(binding.bodyEntries, collected.entries)) {
        binding.bodyEntries = collected.entries;
        binding.bodyApplied = null;
        binding.bodyAppliedRendered = null;
      } else if (!entriesIntact(binding.bodyEntries, binding.bodyApplied)) {
        this.#restoreBody(binding);
        const refreshed = collectTooltipText(root);
        binding.bodyEntries = refreshed?.entries ?? collected.entries;
        binding.bodyApplied = null;
        binding.bodyAppliedRendered = null;
      }
      this.#applyAbilityTooltip(binding);
    }
    #applyAbilityTooltip(binding) {
      if (!binding.body || !binding.bodyEntries) return;
      if (!this.translateText) {
        this.#restoreBody(binding);
        return;
      }
      if (!entriesIntact(binding.bodyEntries, binding.bodyApplied)) return;
      const original = entriesText(binding.bodyEntries, true);
      const translated = this.#abilityTooltipTranslation(original);
      const plan = translated ? planBodyUpdate(binding.bodyEntries, translated) : null;
      if (!plan) {
        this.#restoreBody(binding);
        return;
      }
      for (const { node, value: next } of plan) {
        if (node.nodeValue !== next) node.nodeValue = next;
      }
      binding.bodyApplied = new Map(plan.map(({ node, value: next }) => [node, next]));
      binding.bodyAppliedRendered = inlineText(binding.bodyEntries);
    }
    #abilityTooltipTranslation(original) {
      const wanted = abilityLineKey(original);
      if (!wanted) return null;
      const translations = /* @__PURE__ */ new Set();
      for (const binding of this.bindings.values()) {
        if (!binding.abilityMenu || !binding.rows) continue;
        const value = this.resolved.get(binding.key);
        if (!value || value.status !== "ok") continue;
        const faces = value.faceIndex === null || value.faceIndex === void 0 ? value.record.faces ?? [] : [value.record.faces[value.faceIndex]].filter(Boolean);
        const lines = /* @__PURE__ */ new Set();
        for (const state of binding.rows.values()) {
          const rowKey = abilityLineKey(state.originalText);
          if (!rowKey) continue;
          if (rowKey === wanted) lines.add(state.originalText);
          for (const face of faces) {
            for (const rawLine of String(face.enText ?? "").split(/\r?\n/)) {
              const line = rawLine.trim();
              if (!line) continue;
              const colon = line.search(/[:：]/);
              const detail = colon >= 0 ? line.slice(colon + 1) : line;
              if (abilityLineKey(detail) === rowKey) lines.add(line);
            }
          }
        }
        for (const line of lines) {
          if (abilityLineKey(line) !== wanted) continue;
          const translated = translateAbilityText(value, line, {
            sourceName: binding.nameOriginalName ?? ""
          });
          if (translated) translations.add(translated);
        }
      }
      return translations.size === 1 ? [...translations][0] : null;
    }
    #rescanAbilityTooltips() {
      for (const tooltip of this.document.querySelectorAll(ABILITY_TOOLTIP_SELECTOR)) {
        this.pendingRoots.add(tooltip);
      }
      if (this.pendingRoots.size > 0) this.#scheduleFlush();
    }
    #applyAbilityMenu(binding, value) {
      if (!binding.rows) return;
      if (!this.translateText) {
        for (const state of binding.rows.values()) this.#restoreMenuRow(state);
        return;
      }
      for (const state of binding.rows.values()) {
        if (!state.body.isConnected) continue;
        if (!entriesIntact(state.entries, state.applied)) continue;
        const translated = value?.status === "ok" ? translateAbilityText(value, state.originalText, {
          sourceName: binding.nameOriginalName ?? ""
        }) : null;
        if (!translated) {
          this.#restoreMenuRow(state);
          continue;
        }
        const plan = planBodyUpdate(state.entries, translated);
        if (!plan) {
          this.#restoreMenuRow(state);
          continue;
        }
        for (const { node, value: next } of plan) {
          if (node.nodeValue !== next) node.nodeValue = next;
        }
        state.applied = new Map(plan.map(({ node, value: next }) => [node, next]));
      }
      this.#rescanAbilityTooltips();
    }
    #syncSources(binding, root) {
      if (!binding.questionSurface && !binding.promptShell) return;
      const states = binding.sourceStates ?? /* @__PURE__ */ new Map();
      binding.sourceStates = states;
      const seen = /* @__PURE__ */ new Set();
      for (const element3 of root.querySelectorAll(QUESTION_SOURCE_SELECTOR)) {
        if (seen.has(element3)) continue;
        seen.add(element3);
        let state = states.get(element3);
        if (!state) {
          const collected = collectPromptBody(element3);
          if (!collected) continue;
          state = {
            body: element3,
            entries: collected.entries,
            originalText: collected.text,
            applied: null
          };
          states.set(element3, state);
          continue;
        }
        if (!entriesIntact(state.entries, state.applied)) {
          this.#restoreSourceState(state);
          const refreshed = collectPromptBody(element3);
          if (!refreshed) continue;
          state.entries = refreshed.entries;
          state.originalText = refreshed.text;
        }
      }
      for (const element3 of states.keys()) {
        if (!element3.isConnected || !seen.has(element3)) states.delete(element3);
      }
    }
    #restoreSourceState(state) {
      if (!state?.applied) return;
      for (const entry of state.entries ?? []) {
        if (entry.kind === "symbol") continue;
        const applied = state.applied.get(entry.node);
        if (applied !== void 0 && entry.node.nodeValue === applied) {
          entry.node.nodeValue = entry.original;
        }
      }
      state.applied = null;
    }
    #applySources(binding, value) {
      if (!binding.sourceStates) return;
      if (!this.translateText || value?.status !== "ok") {
        for (const state of binding.sourceStates.values()) this.#restoreSourceState(state);
        return;
      }
      const sourceName = binding.nameOriginalName ?? "";
      for (const state of binding.sourceStates.values()) {
        if (!state.body.isConnected) continue;
        if (!entriesIntact(state.entries, state.applied)) continue;
        const original = entriesText(state.entries, true) || state.originalText;
        const translated = translatePromptText(value, original, { sourceName }) ?? translateAbilityText(value, original, { sourceName });
        const plan = translated ? planBodyUpdate(state.entries, translated) : null;
        if (!plan) {
          this.#restoreSourceState(state);
          continue;
        }
        for (const { node, value: next } of plan) {
          if (node.nodeValue !== next) node.nodeValue = next;
        }
        state.applied = new Map(plan.map(({ node, value: next }) => [node, next]));
      }
    }
    #syncSpellName(binding, root) {
      const tile = root.closest("[data-stack-item-id]") ?? root;
      const image = tile.querySelector(CARD_IMAGE_SELECTOR);
      const sourceName = image ? extractImageName(image, this.document.baseURI) : null;
      if (binding.spellSourceName === sourceName) return;
      binding.spellSourceName = sourceName;
      binding.nameElement = null;
      binding.nameNode = null;
      binding.nameOriginalText = null;
      binding.nameAppliedText = null;
      binding.nameOriginalName = sourceName;
      binding.key = sourceName ? normalizeName(sourceName) : null;
    }
    #syncName(binding, root) {
      const nameElement = binding.questionPanel ? root.querySelector(QUESTION_TITLE_SELECTOR) : binding.questionSurface ? promptNameElement(root) : binding.promptShell ? root.querySelector(PROMPT_SHELL_TITLE_SELECTOR) : binding.damagePanel ? damagePanelTitleElement(root) : abilityNameElement(root);
      const nameNode = nameElement ? directNameTextNode(nameElement) : null;
      if (binding.nameElement !== nameElement || binding.nameNode !== nameNode) {
        binding.nameElement = nameElement;
        binding.nameNode = nameNode;
        binding.nameOriginalText = nameNode ? nameNode.nodeValue ?? "" : null;
        binding.nameOriginalName = nameNode ? cleanDisplayName2(binding.nameOriginalText) : null;
        binding.nameAppliedText = null;
        binding.key = binding.nameOriginalName ? normalizeName(binding.nameOriginalName) : null;
        return;
      }
      if (!nameNode) return;
      const current = nameNode.nodeValue ?? "";
      if (current === binding.nameAppliedText || current === binding.nameOriginalText) return;
      binding.nameOriginalText = current;
      binding.nameOriginalName = cleanDisplayName2(current);
      binding.nameAppliedText = null;
      binding.key = binding.nameOriginalName ? normalizeName(binding.nameOriginalName) : null;
    }
    #syncBody(binding, root) {
      const body = binding.questionPanel ? root.querySelector(QUESTION_BODY_SELECTOR) : binding.questionSurface ? root.querySelector(QUESTION_SURFACE_BODY_SELECTOR) : binding.promptShell ? root.querySelector(PROMPT_SHELL_BODY_SELECTOR) : binding.damagePanel ? damagePanelMessageElement(root) : binding.spellDescription ? root : root.querySelector(STACK_ABILITY_BODY_SELECTOR);
      const collected = body ? binding.questionSurface ? collectPromptBody(body) : collectBody(body) : null;
      if (!body || !collected) {
        binding.body = null;
        binding.bodyEntries = null;
        binding.bodyOriginalText = null;
        binding.bodyApplied = null;
        binding.bodyAppliedRendered = null;
        binding.titleOriginal = null;
        binding.titleApplied = null;
        return;
      }
      if (binding.body !== body || !sameEntries(binding.bodyEntries, collected.entries)) {
        binding.body = body;
        binding.bodyEntries = collected.entries;
        binding.bodyOriginalText = collected.text;
        binding.bodyApplied = null;
        binding.bodyAppliedRendered = null;
        binding.titleOriginal = body.hasAttribute("title") ? body.getAttribute("title") : null;
        binding.titleApplied = null;
        return;
      }
      if (entriesIntact(binding.bodyEntries, binding.bodyApplied)) return;
      this.#restoreBody(binding);
      const refreshed = binding.questionSurface ? collectPromptBody(body) : collectBody(body);
      binding.bodyEntries = refreshed?.entries ?? collected.entries;
      binding.bodyOriginalText = refreshed?.text ?? collected.text;
      binding.bodyApplied = null;
      binding.bodyAppliedRendered = null;
      binding.titleOriginal = body.hasAttribute("title") ? body.getAttribute("title") : null;
      binding.titleApplied = null;
    }
    #syncDamageRows(binding, root) {
      const rows = binding.damageRows ?? /* @__PURE__ */ new Map();
      binding.damageRows = rows;
      const seen = /* @__PURE__ */ new Set();
      for (const row of root.querySelectorAll(DAMAGE_ROW_SELECTOR)) {
        if (seen.has(row)) continue;
        seen.add(row);
        const nameElement = damageRowNameElement(row);
        const node = nameElement ? directNameTextNode(nameElement) : null;
        if (!node) continue;
        let state = rows.get(row);
        const current = node.nodeValue ?? "";
        if (state && (state.node !== node || current !== state.originalName && current !== state.appliedText)) {
          this.#restoreDamageRow(state);
          state = null;
        }
        if (!state) {
          const name = cleanDisplayName2(current);
          state = {
            node,
            originalName: current,
            appliedText: null,
            key: name ? normalizeName(name) : null
          };
          rows.set(row, state);
        }
        if (state.key) this.#request(cleanDisplayName2(state.originalName));
      }
      for (const [row, state] of rows) {
        if (!row.isConnected || !seen.has(row)) {
          this.#restoreDamageRow(state);
          rows.delete(row);
        }
      }
    }
    #processDockCaption(binding, root) {
      const sourceElement = root.querySelector(DOCK_CAPTION_SOURCE_SELECTOR);
      if (sourceElement) {
        const fresh = dockCaptionSourceState(sourceElement);
        if (fresh) {
          let state = binding.dockSource;
          const current = fresh.node.nodeValue ?? "";
          if (state && (state.node !== fresh.node || current !== state.originalText && current !== state.appliedText)) {
            this.#restoreDockSource(binding);
            state = null;
          }
          if (!state) {
            state = fresh;
            binding.dockSource = state;
          }
        } else if (binding.dockSource) {
          this.#restoreDockSource(binding);
          binding.dockSource = null;
        }
      } else if (binding.dockSource) {
        this.#restoreDockSource(binding);
        binding.dockSource = null;
      }
      const states = binding.dockMessages ?? /* @__PURE__ */ new Map();
      binding.dockMessages = states;
      const seen = /* @__PURE__ */ new Set();
      const messageElements = [root.querySelector(DOCK_CAPTION_TEXT_SELECTOR)];
      for (const child of root.children) {
        if (child.tagName === "SPAN" && child.classList.contains("sr-only")) {
          messageElements.push(child);
        }
      }
      let fromMessage = null;
      let hasDamage = false;
      for (const element3 of messageElements) {
        if (!element3 || seen.has(element3)) continue;
        seen.add(element3);
        const node = directNameTextNode(element3);
        if (!node) continue;
        const current = node.nodeValue ?? "";
        let state = states.get(element3);
        if (state && (state.node !== node || current !== state.originalText && current !== state.appliedText)) {
          this.#restoreDockMessage(state);
          state = null;
        }
        if (!state) {
          state = { node, originalText: current, appliedText: null };
          states.set(element3, state);
        }
        const parsed = dockCaptionSourceName(state.originalText);
        if (parsed) {
          fromMessage ??= parsed;
          hasDamage = true;
        }
      }
      for (const [element3, state] of states) {
        if (!element3.isConnected || !seen.has(element3)) {
          this.#restoreDockMessage(state);
          states.delete(element3);
        }
      }
      const sourceName = (binding.dockSource && cleanDisplayName2(binding.dockSource.rawName)) ?? fromMessage;
      if (!hasDamage || !sourceName) {
        binding.dockActive = false;
        binding.nameOriginalName = null;
        binding.key = null;
        this.#restoreDockCaption(binding);
        return;
      }
      binding.dockActive = true;
      binding.nameOriginalName = sourceName;
      binding.key = normalizeName(sourceName);
    }
    #ensureValue(binding) {
      if (!binding.key || !binding.nameOriginalName) return;
      if (!this.translateNames && !this.translateText) return;
      if (this.resolved.has(binding.key)) {
        this.#applyValue(binding, this.resolved.get(binding.key));
        return;
      }
      this.#request(binding.nameOriginalName);
    }
    #request(name) {
      const key = normalizeName(name);
      if (!key || this.resolved.has(key) || this.inflight.has(key)) return;
      const epoch = this.epoch;
      const promise = Promise.resolve().then(() => this.catalog.lookup(name)).catch((error) => ({
        status: "error",
        error: { code: "internal", retryable: false, message: safeError(error) }
      })).then((value) => {
        if (epoch !== this.epoch) return;
        this.inflight.delete(key);
        this.resolved.set(key, value);
        this.#applyKey(key, value);
      });
      this.inflight.set(key, promise);
    }
    #applyKey(key, value) {
      for (const binding of this.bindings.values()) {
        if (!binding.root.isConnected) continue;
        const target = binding.damagePanel && [...binding.damageRows?.values() ?? []].some((state) => state.key === key);
        if (binding.key !== key && !target) continue;
        this.#applyValue(
          binding,
          binding.damagePanel ? this.resolved.get(binding.key) : value
        );
      }
    }
    #applyValue(binding, value) {
      if (binding.abilityMenu) {
        this.#applyAbilityMenu(binding, value);
        return;
      }
      if (binding.dockCaption) {
        this.#applyDockCaption(binding, value);
        return;
      }
      if (binding.damagePanel) {
        this.#applyName(binding, value);
        this.#applyBody(binding, value);
        this.#applyDamageRows(binding);
        this.#applyDamageRowLabels(binding);
        return;
      }
      this.#applyName(binding, value);
      this.#applyBody(binding, value);
      this.#applySources(binding, value);
    }
    #applyDamageRows(binding) {
      if (!binding.damageRows) return;
      if (!this.translateNames) {
        this.#restoreDamageNames(binding);
        return;
      }
      for (const state of binding.damageRows.values()) {
        if (!state.node.isConnected || !state.key) continue;
        const current = state.node.nodeValue ?? "";
        if (current !== state.originalName && current !== state.appliedText) continue;
        const value = this.resolved.get(state.key);
        const label = value?.status === "ok" ? translatedLabel(value) : null;
        if (!label) {
          this.#restoreDamageRow(state);
          continue;
        }
        const applied = replacePreservingWhitespace(state.originalName, label);
        if (current !== applied) state.node.nodeValue = applied;
        state.appliedText = applied;
      }
    }
    #applyDamageRowLabels(binding) {
      const labels = binding.damageRowLabels ?? /* @__PURE__ */ new Map();
      binding.damageRowLabels = labels;
      if (!this.translateNames || !this.translateText) {
        this.#restoreDamageRowLabels(binding);
        return;
      }
      const seen = /* @__PURE__ */ new Set();
      for (const [row, rowState] of binding.damageRows ?? []) {
        const originalName = String(rowState.originalName ?? "").replace(/\s+/g, " ").trim();
        if (!originalName) continue;
        const value = rowState.key ? this.resolved.get(rowState.key) : null;
        const zh = value?.status === "ok" ? translatedLabel(value) : null;
        const displayName = zh ?? originalName;
        for (const element3 of [row, ...row.querySelectorAll("[aria-label]")]) {
          if (!element3.hasAttribute("aria-label") || seen.has(element3)) continue;
          seen.add(element3);
          const current = element3.getAttribute("aria-label") ?? "";
          let state = labels.get(element3);
          if (state && current !== state.original && current !== state.applied) {
            state.original = current;
            state.applied = null;
          }
          if (!state) {
            state = { element: element3, original: current, applied: null };
            labels.set(element3, state);
          }
          const translated = damageRowLabelTranslation(state.original, originalName, displayName);
          if (!translated) {
            this.#restoreDamageLabel(state);
            labels.delete(element3);
            seen.delete(element3);
            continue;
          }
          if (current !== translated) element3.setAttribute("aria-label", translated);
          state.applied = translated;
        }
      }
      for (const [element3, state] of labels) {
        if (!element3.isConnected || !seen.has(element3)) {
          this.#restoreDamageLabel(state);
          labels.delete(element3);
        }
      }
    }
    #applyDockCaption(binding, value) {
      if (!binding.dockActive) {
        this.#restoreDockCaption(binding);
        return;
      }
      const ok = value?.status === "ok";
      if (binding.dockSource) {
        if (!this.translateNames) {
          this.#restoreDockSource(binding);
        } else {
          const label = ok ? translatedLabel(value) : null;
          if (!label) {
            this.#restoreDockSource(binding);
          } else {
            const state = binding.dockSource;
            const current = state.node.nodeValue ?? "";
            if (current === state.originalText || current === state.appliedText) {
              const applied = `${replacePreservingWhitespace(state.rawName, label)}${state.inlineSuffix}`;
              if (current !== applied) state.node.nodeValue = applied;
              state.appliedText = applied;
            }
          }
        }
      }
      for (const state of binding.dockMessages.values()) {
        if (!state.node.isConnected) continue;
        if (!this.translateText) {
          this.#restoreDockMessage(state);
          continue;
        }
        const current = state.node.nodeValue ?? "";
        if (current !== state.originalText && current !== state.appliedText) continue;
        const translated = ok ? translateDamageDescription(value, state.originalText, {
          sourceName: binding.nameOriginalName ?? ""
        }) : null;
        if (!translated) {
          this.#restoreDockMessage(state);
          continue;
        }
        if (current !== translated) state.node.nodeValue = translated;
        state.appliedText = translated;
      }
    }
    #applyName(binding, value) {
      if (!this.translateNames || !binding.nameNode?.isConnected) return;
      const current = binding.nameNode.nodeValue ?? "";
      if (current !== binding.nameOriginalText && current !== binding.nameAppliedText) return;
      const label = value?.status === "ok" ? translatedLabel(value) : null;
      if (!label) {
        this.#restoreName(binding);
        return;
      }
      const applied = replacePreservingWhitespace(binding.nameOriginalText ?? current, label);
      if (current !== applied) binding.nameNode.nodeValue = applied;
      binding.nameAppliedText = applied;
    }
    #applyBody(binding, value) {
      if (!binding.body || !binding.bodyEntries || !binding.body.isConnected) return;
      if (!this.translateNames && !this.translateText) return;
      if (!entriesIntact(binding.bodyEntries, binding.bodyApplied)) return;
      if (binding.questionSurface && binding.bodyEntries.some((entry) => entry.kind === "name")) {
        this.#applyQuestionSurfaceBody(binding, value);
        return;
      }
      if (!this.translateText) return;
      const targets = this.#targetNamesFor(binding);
      const sourceName = binding.nameOriginalName ?? "";
      let translated = null;
      if (value?.status === "ok") {
        if (binding.damagePanel) {
          translated = translateDamageDescription(value, binding.bodyOriginalText, { sourceName });
        }
        if (binding.questionPanel || binding.questionSurface || binding.promptShell) {
          translated = translatePromptText(value, binding.bodyOriginalText, { sourceName });
          if (!translated) {
            const segments = translatePromptTemplate(value, binding.bodyOriginalText, { sourceName });
            if (segments) {
              const zhName = translatePromptCardName(value, sourceName) ?? translatedLabel(value) ?? "";
              translated = promptSegmentsText(segments, zhName);
            }
          }
        }
        if (!translated) {
          translated = translateAbilityText(value, binding.bodyOriginalText, {
            sourceName,
            targets
          });
        }
        if (!translated && binding.spellDescription) {
          const separator = /\s{3,}/.exec(binding.bodyOriginalText);
          if (separator && separator.index > 0) {
            const description = binding.bodyOriginalText.slice(0, separator.index).trimEnd();
            translated = translatePromptText(value, description, { sourceName }) ?? translateAbilityText(value, description, { sourceName, targets });
          }
        }
      }
      if (!translated) {
        this.#restoreBody(binding);
        return;
      }
      const plan = planBodyUpdate(binding.bodyEntries, translated);
      if (!plan) {
        this.#restoreBody(binding);
        return;
      }
      for (const { node, value: next } of plan) {
        if (node.nodeValue !== next) node.nodeValue = next;
      }
      binding.bodyApplied = new Map(plan.map(({ node, value: next }) => [node, next]));
      binding.bodyAppliedRendered = inlineText(binding.bodyEntries);
      if (binding.titleOriginal !== null && (binding.body.getAttribute("title") === binding.titleOriginal || binding.body.getAttribute("title") === binding.titleApplied)) {
        binding.body.setAttribute("title", translated);
        binding.titleApplied = translated;
      }
    }
    /**
     * The current decision surface wraps card names in buttons. Translate those
     * buttons independently of the rules sentence so either setting can be
     * toggled without flattening the link or losing the surrounding text.
     */
    #applyQuestionSurfaceBody(binding, value) {
      const entries = binding.bodyEntries;
      const { groups } = splitPromptEntries(entries);
      const sourceName = binding.nameOriginalName ?? "";
      const ok = value?.status === "ok";
      const zhName = ok ? translatePromptCardName(value, sourceName) ?? translatedLabel(value) : null;
      const nameLinks = groups.map((group) => group.entries.map((entry) => entry.original ?? "").join("").trim());
      let textPlan = null;
      if (this.translateText && ok) {
        const fullOriginal = entriesText(entries, true);
        const promptTranslated = translatePromptText(value, fullOriginal, { sourceName });
        if (promptTranslated && groups.length === 1 && zhName && promptTranslated.startsWith(zhName)) {
          textPlan = planPromptSegments(entries, [
            { type: "name" },
            { type: "text", text: promptTranslated.slice(zhName.length) }
          ]);
        }
        if (!textPlan) {
          const promptSegments = translatePromptTemplate(value, fullOriginal, { sourceName });
          if (promptSegments) textPlan = planPromptSegments(entries, promptSegments);
        }
        if (!textPlan) {
          const segments = translateAbilitySegments(value, fullOriginal, {
            sourceName,
            nameLinks
          });
          if (segments) textPlan = planPromptSegments(entries, segments);
        }
        if (!textPlan) {
          const rule = translateAbilityText(value, fullOriginal, { sourceName });
          if (rule) {
            textPlan = planPromptSegments(entries, prefixNameSegments(groups.length, rule));
          }
        }
      }
      for (const group of groups) {
        const original = group.entries.map((entry) => entry.original ?? "").join("");
        const label = this.translateNames && zhName ? zhName : original;
        for (let index = 0; index < group.entries.length; index += 1) {
          const entry = group.entries[index];
          const next = index === 0 ? this.translateNames && zhName ? replacePreservingWhitespace(entry.original ?? "", label) : entry.original ?? "" : this.translateNames && zhName ? "" : entry.original ?? "";
          if (entry.node.nodeValue !== next) entry.node.nodeValue = next;
        }
      }
      if (textPlan) {
        for (const { node, value: next } of textPlan) {
          if (node.nodeValue !== next) node.nodeValue = next;
        }
      } else {
        for (const entry of entries) {
          if (entry.kind !== "text") continue;
          const original = entry.original ?? "";
          if (entry.node.nodeValue !== original) entry.node.nodeValue = original;
        }
      }
      const applied = /* @__PURE__ */ new Map();
      for (const entry of entries) {
        if (entry.kind === "symbol") continue;
        const next = entry.node.nodeValue ?? "";
        if (next !== (entry.original ?? "")) applied.set(entry.node, next);
      }
      binding.bodyApplied = applied.size > 0 ? applied : null;
      binding.bodyAppliedRendered = inlineText(entries);
    }
    #targetNamesFor(binding) {
      const names = [];
      const push = (value) => {
        const clean = cleanTargetText(value);
        if (clean) names.push(clean);
      };
      if (binding.questionPanel || binding.questionSurface || binding.promptShell) return [];
      if (binding.spellDescription) {
        const tile = binding.root.closest("[data-stack-item-id]") ?? binding.root;
        for (const label of tile.querySelectorAll("span[title]")) {
          push(label.getAttribute("title"));
        }
        return [...new Set(names)];
      }
      if (binding.body?.getAttribute("data-testid") === "ability-preview-body") {
        for (const child of binding.body.children) {
          if (child.tagName === "DIV") push(child.textContent);
        }
      }
      const row = binding.root.querySelector('[data-testid="ability-targets"]');
      if (row) {
        const labels = [...row.querySelectorAll("[title]")].map((element3) => element3.getAttribute("title")).filter(Boolean);
        if (labels.length > 0) {
          for (const label of labels) push(label);
        } else {
          push(row.textContent);
        }
      }
      return [...new Set(names)];
    }
    #queueRoots(node) {
      if (!node) return;
      if (node.nodeType === 3) {
        const root = node.parentElement?.closest?.(STACK_INLINE_SELECTOR);
        if (root) this.pendingRoots.add(root);
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.matches?.(STACK_INLINE_SELECTOR)) this.pendingRoots.add(node);
      for (const root of node.querySelectorAll?.(STACK_INLINE_SELECTOR) ?? []) {
        this.pendingRoots.add(root);
      }
      const parent = node.closest?.(STACK_INLINE_SELECTOR);
      if (parent) this.pendingRoots.add(parent);
    }
    #containsRoot(node) {
      if (!node) return false;
      if (node.nodeType === 3) return false;
      if (node.nodeType !== 1) return false;
      return node.matches?.(STACK_INLINE_SELECTOR) || Boolean(node.querySelector?.(STACK_INLINE_SELECTOR));
    }
    #observe(records) {
      if (!this.started) return;
      let shouldFlush = false;
      for (const record of records) {
        if (record.type === "characterData") {
          const root = record.target.parentElement?.closest?.(STACK_INLINE_SELECTOR);
          if (root) {
            this.pendingRoots.add(root);
            shouldFlush = true;
          }
          continue;
        }
        if (record.type !== "childList") continue;
        const parent = record.target.nodeType === 1 ? record.target.closest?.(STACK_INLINE_SELECTOR) : null;
        if (parent) {
          this.pendingRoots.add(parent);
          shouldFlush = true;
        }
        for (const added of record.addedNodes) {
          const before = this.pendingRoots.size;
          this.#queueRoots(added);
          if (this.pendingRoots.size !== before || this.#containsRoot(added)) shouldFlush = true;
        }
        for (const removed of record.removedNodes) {
          if (this.#containsRoot(removed)) {
            shouldFlush = true;
            break;
          }
        }
      }
      if (shouldFlush) this.#scheduleFlush();
    }
    #scheduleFlush() {
      if (this.scheduled || !this.started) return;
      this.scheduled = true;
      const run = () => {
        this.scheduled = false;
        this.timer = null;
        this.flush();
      };
      if (typeof this.window.requestAnimationFrame === "function") {
        this.timerKind = "raf";
        this.timer = this.window.requestAnimationFrame(run);
      } else {
        this.timerKind = "timeout";
        this.timer = setTimeout(run, 0);
      }
    }
    #cancelScheduled() {
      if (!this.scheduled) return;
      this.scheduled = false;
      if (this.timer !== null) {
        if (this.timerKind === "raf" && typeof this.window.cancelAnimationFrame === "function") {
          this.window.cancelAnimationFrame(this.timer);
        } else {
          clearTimeout(this.timer);
        }
        this.timer = null;
        this.timerKind = null;
      }
    }
  };

  // src/ui/engine.js
  function contextMatches(element3, config) {
    if (!config) return true;
    const selectors = Array.isArray(config) ? config : [config];
    return selectors.some((selector) => {
      try {
        return Boolean(element3.closest(selector));
      } catch {
        return false;
      }
    });
  }
  function compileRules(rules2) {
    const exact = /* @__PURE__ */ new Map();
    const patterns = [];
    for (const rule of rules2) {
      if (typeof rule.en === "string" && typeof rule.zh === "string") {
        const key = phraseKey(rule.en);
        if (!exact.has(key)) exact.set(key, []);
        exact.get(key).push({ ...rule, key });
      }
      if (rule.re instanceof RegExp && typeof rule.zh === "function") {
        patterns.push({
          ...rule,
          re: new RegExp(rule.re.source, rule.re.flags.replace("g", ""))
        });
      }
    }
    return { exact, patterns };
  }
  function outputFor(rule, match) {
    let text;
    if (typeof rule.zh === "function") {
      try {
        text = rule.zh(match);
      } catch {
        return null;
      }
    } else {
      text = rule.zh;
    }
    return { text, tight: rule.tight === true };
  }
  var UiLocalizer = class {
    constructor({
      document: document2,
      window: window2,
      rules: rules2,
      enabled = true,
      onError = () => {
      }
    }) {
      this.document = document2;
      this.window = window2;
      this.onError = onError;
      this.enabled = false;
      this.textRecords = /* @__PURE__ */ new Map();
      this.attributeRecords = /* @__PURE__ */ new Map();
      this.pendingText = /* @__PURE__ */ new Set();
      this.pendingElements = /* @__PURE__ */ new Set();
      this.scheduled = false;
      this.timer = null;
      this.timerKind = null;
      this.observer = null;
      this.mutations = null;
      const compiled = compileRules(rules2);
      this.exact = compiled.exact;
      this.patterns = compiled.patterns;
      if (enabled) this.start();
    }
    start() {
      if (this.enabled) return;
      const root = this.document.body;
      if (!root) return;
      this.enabled = true;
      this.observer = new this.window.MutationObserver((records) => this.#observe(records));
      this.observer.observe(root, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: UI_ATTRIBUTE_NAMES
      });
      this.#collectSubtree(root);
      this.#schedule();
    }
    stop() {
      if (!this.enabled) return;
      this.enabled = false;
      this.observer?.disconnect();
      this.observer = null;
      this.#cancelScheduled();
      this.pendingText.clear();
      this.pendingElements.clear();
      this.restore();
    }
    setEnabled(enabled) {
      if (enabled) this.start();
      else this.stop();
    }
    destroy() {
      this.stop();
      this.textRecords.clear();
      this.attributeRecords.clear();
    }
    scan(root = this.document.body) {
      if (!this.enabled || !root) return;
      this.#collectSubtree(root);
      this.#schedule();
    }
    /** Drain queued work synchronously. Useful after DOM changes in tests. */
    flush() {
      this.#cancelScheduled();
      const textNodes = [...this.pendingText];
      const elements = [...this.pendingElements];
      this.pendingText.clear();
      this.pendingElements.clear();
      for (const node of textNodes) {
        if (node.isConnected) this.#translateTextNode(node);
      }
      for (const element3 of elements) {
        if (element3.isConnected) this.#translateAttributes(element3);
      }
      this.#prune();
    }
    translateAllNow() {
      if (!this.enabled) return;
      this.#collectSubtree(this.document.body);
      this.flush();
    }
    get size() {
      return this.textRecords.size;
    }
    #observe(records) {
      if (!this.enabled) return;
      for (const record of records) {
        if (record.type === "characterData") {
          if (record.target.nodeType === 3) this.pendingText.add(record.target);
        } else if (record.type === "attributes") {
          if (record.target.nodeType === 1) this.pendingElements.add(record.target);
        } else if (record.type === "childList") {
          for (const node of record.addedNodes) {
            if (node.nodeType === 3) this.pendingText.add(node);
            else if (node.nodeType === 1) this.#collectSubtree(node);
          }
        }
      }
      this.#schedule();
    }
    #collectSubtree(root) {
      if (!root) return;
      if (root.nodeType === 3) {
        this.pendingText.add(root);
        return;
      }
      if (root.nodeType !== 1) return;
      if (isInsideOwnUi(root)) return;
      if (root.matches(UI_SKIP_SELECTOR)) {
        if (isUiAttributeOnlyElement(root)) this.pendingElements.add(root);
        return;
      }
      this.pendingElements.add(root);
      const walker = this.document.createTreeWalker(root, 4);
      let node = walker.nextNode();
      while (node) {
        const parent = node.parentElement;
        if (parent && !isUiSkipElement(parent)) this.pendingText.add(node);
        node = walker.nextNode();
      }
      for (const element3 of root.querySelectorAll("*")) {
        if (isInsideOwnUi(element3)) continue;
        if (!isUiSkipElement(element3) || isUiAttributeOnlyElement(element3)) {
          this.pendingElements.add(element3);
        }
      }
    }
    #schedule() {
      if (this.scheduled || !this.enabled) return;
      this.scheduled = true;
      const run = () => {
        this.scheduled = false;
        this.timer = null;
        this.flush();
      };
      if (typeof this.window?.requestAnimationFrame === "function") {
        this.timerKind = "raf";
        this.timer = this.window.requestAnimationFrame(run);
      } else {
        this.timerKind = "timeout";
        this.timer = setTimeout(run, 0);
      }
    }
    #cancelScheduled() {
      if (!this.scheduled) return;
      this.scheduled = false;
      if (this.timer !== null) {
        if (this.timerKind === "raf" && typeof this.window?.cancelAnimationFrame === "function") {
          this.window.cancelAnimationFrame(this.timer);
        } else if (this.timerKind === "timeout") {
          clearTimeout(this.timer);
        }
        this.timer = null;
        this.timerKind = null;
      }
    }
    #translateTextNode(node) {
      if (!this.enabled) return;
      const parent = node.parentElement;
      if (!parent || isUiSkipElement(parent)) return;
      const current = node.nodeValue ?? "";
      const existing = this.textRecords.get(node);
      if (existing && current === existing.applied) return;
      const result = this.#lookup(current, parent);
      if (result === null) {
        if (existing) this.textRecords.delete(node);
        return;
      }
      const applied = result.tight ? result.text : replacePreservingWhitespace(current, result.text);
      if (applied === current) {
        if (existing) this.textRecords.delete(node);
        return;
      }
      node.nodeValue = applied;
      this.textRecords.set(node, { original: current, applied });
    }
    #translateAttributes(element3) {
      if (!this.enabled || isInsideOwnUi(element3)) return;
      const attributeOnly = isUiSkipElement(element3) && isUiAttributeOnlyElement(element3);
      if (isUiSkipElement(element3) && !attributeOnly) return;
      for (const attribute of UI_ATTRIBUTE_NAMES) {
        if (attributeOnly && attribute !== "aria-label") continue;
        if (!element3.hasAttribute(attribute)) continue;
        const current = element3.getAttribute(attribute) ?? "";
        let records = this.attributeRecords.get(element3);
        const existing = records?.get(attribute);
        if (existing && current === existing.applied) continue;
        const result = this.#lookup(current, element3);
        if (result === null) {
          if (existing) records.delete(attribute);
          if (records && records.size === 0) this.attributeRecords.delete(element3);
          continue;
        }
        const applied = result.tight ? result.text : replacePreservingWhitespace(current, result.text);
        if (applied === current) {
          if (existing) records.delete(attribute);
          if (records && records.size === 0) this.attributeRecords.delete(element3);
          continue;
        }
        element3.setAttribute(attribute, applied);
        if (!records) {
          records = /* @__PURE__ */ new Map();
          this.attributeRecords.set(element3, records);
        }
        records.set(attribute, { original: current, applied });
      }
    }
    #lookup(raw, element3) {
      const key = phraseKey(raw);
      if (!key || key.length > 500) return null;
      const exactRules = this.exact.get(key);
      if (exactRules) {
        for (const rule of exactRules) {
          if (contextMatches(element3, rule.where)) return outputFor(rule, null);
        }
      }
      for (const rule of this.patterns) {
        if (rule.where && !contextMatches(element3, rule.where)) continue;
        const match = rule.re.exec(key);
        if (!match) continue;
        return outputFor(rule, match);
      }
      return null;
    }
    restore() {
      for (const [node, record] of this.textRecords) {
        if (node.isConnected && node.nodeValue === record.applied) {
          node.nodeValue = record.original;
        }
      }
      this.textRecords.clear();
      for (const [element3, records] of this.attributeRecords) {
        if (!element3.isConnected) continue;
        for (const [attribute, record] of records) {
          if (element3.getAttribute(attribute) === record.applied) {
            element3.setAttribute(attribute, record.original);
          }
        }
      }
      this.attributeRecords.clear();
    }
    #prune() {
      for (const node of this.textRecords.keys()) {
        if (!node.isConnected) this.textRecords.delete(node);
      }
      for (const element3 of this.attributeRecords.keys()) {
        if (!element3.isConnected) this.attributeRecords.delete(element3);
      }
    }
  };

  // src/ui/dictionary.js
  var GAME = ".wr-game-root";
  var PLAY = ".es-play";
  var MG = ".es-mg";
  var HEAD = ".es-head";
  var DECK = [".es-bd", ".es-ed-page", ".es-dl"];
  var SETTINGS = [".es-st-panel", ".es-st", '[class*="es-st-"]'];
  var RESULT = [GAME, ".match-record-scrim", ".match-record", ".wr-replay-endcard"];
  var TOAST = [".es-toast-m", '.es-notices [role="status"]'];
  var FORMAT_NAMES = /* @__PURE__ */ new Map([
    ["pauper", "纯铁"],
    ["modern", "摩登"],
    ["premodern", "前摩登"],
    ["commander", "指挥官"],
    ["standard", "标准"],
    ["legacy", "薪传"],
    ["vintage", "特选"],
    ["pioneer", "先驱"],
    ["historic", "史迹"],
    ["limited", "限制赛"],
    ["draft", "轮抽"],
    ["sealed", "现开"],
    ["cube", "Cube"],
    ["constructed", "构筑"],
    ["alchemy", "炼金"],
    ["timeless", "永恒"],
    ["brawl", "争锋"],
    ["historic-brawl", "史迹争锋"],
    ["historic brawl", "史迹争锋"],
    ["duel-commander", "法禁"],
    ["duel commander", "法禁"],
    ["french commander", "法禁"],
    ["oathbreaker", "破誓人"],
    ["pauper-commander", "纯铁指挥官"],
    ["pauper commander", "纯铁指挥官"],
    ["pauper commander (pdh)", "纯铁指挥官（PDH）"],
    ["pdh", "纯铁指挥官"],
    ["canadian-highlander", "加拿大高地人"],
    ["canadian highlander", "加拿大高地人"],
    ["european-highlander", "欧洲高地人"],
    ["european highlander", "欧洲高地人"],
    ["australian-highlander", "澳大利亚高地人"],
    ["seven-point-highlander", "澳大利亚高地人（7分）"],
    ["australian highlander", "澳大利亚高地人"],
    ["australian highlander (7 point)", "澳大利亚高地人（7分）"],
    ["forgetful-fish", "健忘的鱼"],
    ["forgetful fish", "健忘的鱼"],
    ["momir-basic", "莫秘基本地"],
    ["momir basic", "莫秘基本地"],
    ["casual / no banlist", "休闲 / 无禁牌表"],
    ["freeplay", "自由对战"],
    ["extended", "扩充"],
    ["ranked draft", "排位轮抽"]
  ]);
  function formatName(value) {
    const source = String(value ?? "");
    return FORMAT_NAMES.get(source.toLowerCase()) ?? source;
  }
  var FORMAT_TERM_NAMES = /* @__PURE__ */ new Map([
    ["any clock", "任意时长"],
    ["quick", "快速"],
    ["standard", "标准"],
    ["long", "长局"],
    ["ranked", "排位"],
    ["casual", "休闲"],
    ["either stakes", "皆可计分"],
    ["ladder clock", "天梯计时"]
  ]);
  function formatTermNames(value) {
    return String(value ?? "").split(/,\s*/).map((term) => FORMAT_TERM_NAMES.get(term.trim().toLowerCase()) ?? term.trim()).join("，");
  }
  var PHASE_NAMES = /* @__PURE__ */ new Map([
    ["untap", "重置"],
    ["upkeep", "维持"],
    ["draw", "抓牌"],
    ["main 1", "主阶段一"],
    ["begin combat", "战斗开始"],
    ["attackers", "宣告攻击者"],
    ["blockers", "宣告阻挡者"],
    ["1st strike", "先攻伤害"],
    ["damage", "战斗伤害"],
    ["end combat", "战斗结束"],
    ["main 2", "主阶段二"],
    ["end step", "结束步骤"],
    ["cleanup", "清除步骤"]
  ]);
  function phaseName(value) {
    const source = String(value ?? "");
    return PHASE_NAMES.get(source.toLowerCase()) ?? source;
  }
  var COLOR_NAMES = /* @__PURE__ */ new Map([
    ["white", "白"],
    ["blue", "蓝"],
    ["black", "黑"],
    ["red", "红"],
    ["green", "绿"],
    ["colorless", "无色"],
    ["multicolor", "多色"],
    ["multicolour", "多色"]
  ]);
  function colorName(value) {
    return COLOR_NAMES.get(String(value ?? "").trim().toLowerCase()) ?? value;
  }
  function moveDestination(value) {
    const source = String(value ?? "");
    if (source === "sideboard") return "备牌";
    if (source === "deck" || source === "main" || source === "main deck") return "主牌";
    if (source === "no folder") return "未分类";
    if (source === "the folder") return "文件夹";
    return source;
  }
  function deckName(value) {
    const source = String(value ?? "");
    return source === "Untitled" ? "未命名" : source;
  }
  function activePlayerName(value) {
    return value === "You" ? "你" : value;
  }
  function activePlayerLabel(value) {
    const player = activePlayerName(value);
    return player === "你" ? "当前牌手为你" : `当前牌手为 ${player}`;
  }
  var BOT_STYLE_NAMES = /* @__PURE__ */ new Map([
    ["balanced", "均衡"],
    ["cautious", "谨慎"],
    ["reckless", "鲁莽"],
    ["experimental", "试验性"]
  ]);
  function botStyleName(value) {
    const source = String(value ?? "").trim();
    return BOT_STYLE_NAMES.get(source.toLowerCase()) ?? source;
  }
  function opponentName(value) {
    const source = String(value ?? "");
    return source === "Auto-pilot" ? "自动托管" : source;
  }
  var HOTKEY_ACTION_NAMES = /* @__PURE__ */ new Map([
    ["Pass / Confirm", "让过 / 确认"],
    ["Pass until combat", "让过直到战斗"],
    ["Pass until end of turn", "让过直到回合结束"],
    ["Pass until my next turn", "让过直到我的下个回合"],
    ["Pass until before my turn", "让过到我的回合前"],
    ["Pass until action or end step", "让过直到有行动或结束步骤"],
    ["Undo", "撤销"],
    ["Yield this turn", "本回合让过"],
    ["Yield continuously", "持续让过"],
    ["Yield to stack", "对堆叠让过"],
    ["Alpha Strike", "全员攻击"],
    ["Clear attackers or blocks", "清除攻击者或阻挡者"],
    ["Done (attack or blocks)", "完成（攻击或阻挡）"],
    ["Auto-pay mana", "自动支付法术力"],
    ["Peek behind prompt", "在提示后查看战场"],
    ["Inspect hovered card", "查看悬停卡牌"]
  ]);
  function hotkeyActionName(value) {
    const source = String(value ?? "");
    return HOTKEY_ACTION_NAMES.get(source) ?? source;
  }
  var LAYOUT_AREA_NAMES = /* @__PURE__ */ new Map([
    ["board", "战场"],
    ["hand", "手牌区"],
    ["match controls", "对局控制栏"],
    ["auto-pass shortcuts", "自动让过快捷栏"],
    ["chat area", "聊天区"],
    ["log feed", "日志栏"],
    ["decision surface", "决策面板"],
    ["opponent's plate", "对手信息栏"],
    ["your plate", "你的信息栏"],
    ["phase tracker", "阶段栏"],
    ["panels", "面板"]
  ]);
  function layoutAreaName(value) {
    const source = String(value ?? "").trim();
    const simple = LAYOUT_AREA_NAMES.get(source.toLowerCase());
    if (simple) return simple;
    const nested = /^(row|column) with (?:the )?(.+)$/.exec(source);
    if (nested) {
      const inner = layoutAreaName(nested[2]);
      if (inner) return `${inner}所在的${nested[1] === "row" ? "行" : "列"}`;
    }
    return null;
  }
  function resizeBoundaryLabel(first, second) {
    const left = layoutAreaName(first);
    const right = layoutAreaName(second);
    if (!left || !right) return null;
    return `调整${left}与${right}的大小`;
  }
  function playRowTerm(value) {
    const term = String(value ?? "").trim();
    let match;
    if (match = /^Bo(\d+)$/i.exec(term)) return `BO${match[1]}`;
    if (match = /^Best of (\d+)$/i.exec(term)) return `BO${match[1]}`;
    if (match = /^(\d+) min clock$/.exec(term)) return `${match[1]} 分钟计时`;
    if (term === "no clock") return "不设计时";
    if (match = /^(\d+) seats? open$/.exec(term)) return `剩余 ${match[1]} 个座位`;
    if (match = /^(\d+) free mulligans?$/.exec(term)) return `${match[1]} 次免费调度`;
    if (match = /^(\d+) players?$/.exec(term)) return `${match[1]} 名玩家`;
    if (match = /^(\d+) life$/.exec(term)) return `${match[1]} 点生命`;
    if (match = /^(\d+) commander damage$/.exec(term)) return `${match[1]} 点指挥官伤害`;
    if (match = /^(\d+)p$/.exec(term)) return `${match[1]} 人`;
    if (term === "closed to watchers") return "不开放观战";
    if (match = /^AI · (.+)$/.exec(term)) return `AI · ${botStyleName(match[1])}`;
    if (term === "AI") return "AI";
    if (term === "Dummy") return "假人";
    return formatName(term);
  }
  function playRowAria(match) {
    const [, table, stakes, formats, host, seated, capacity, rest] = match;
    const parts = [`加入 ${table}`, stakes === "Ranked" ? "排位" : "休闲"];
    const formatText = formats.split(/\s*,\s*/).map(playRowTerm).filter(Boolean).join("，");
    if (formatText) parts.push(formatText);
    if (host) parts.push(`主办：${host}`);
    parts.push(`已入座 ${seated}/${capacity}`);
    if (rest) {
      const restText = rest.split(/\s*,\s*/).map(playRowTerm).filter(Boolean).join("，");
      if (restText) parts.push(restText);
    }
    return parts.join("，");
  }
  var ZONE_NAMES = /* @__PURE__ */ new Map([
    ["sideboard", "备牌"],
    ["main", "主牌"],
    ["mainboard", "主牌"],
    ["main deck", "主牌"],
    ["command zone", "统帅区"],
    ["companion", "行侣"]
  ]);
  function zoneName(value) {
    return ZONE_NAMES.get(String(value ?? "").trim().toLowerCase()) ?? value;
  }
  var SORT_ORDER_NAMES = /* @__PURE__ */ new Map([
    ["last edited", "最近编辑"],
    ["name", "名称"],
    ["format", "赛制"],
    ["your order", "自定义顺序"],
    ["most cards", "牌数最多"]
  ]);
  function sortOrderName(value) {
    return SORT_ORDER_NAMES.get(String(value ?? "").trim().toLowerCase()) ?? value;
  }
  var STACK_LABELS = /* @__PURE__ */ new Map([
    ["lands", "地"],
    ["creatures", "生物"],
    ["instants", "瞬间"],
    ["sorceries", "法术"],
    ["artifacts", "神器"],
    ["enchantments", "结界"],
    ["planeswalkers", "鹏洛客"],
    ["battles", "战役"],
    ["other", "其他"],
    ["sideboard", "备牌"],
    ["cards that could not be resolved", "无法解析的牌"]
  ]);
  function stackLabel(value) {
    const source = String(value ?? "").trim();
    const mana = /^Mana value (\d+)$/.exec(source);
    if (mana) return `法术力值 ${mana[1]}`;
    return STACK_LABELS.get(source.toLowerCase()) ?? source;
  }
  var MONTH_NAMES = /* @__PURE__ */ new Map([
    ["jan", "1"],
    ["feb", "2"],
    ["mar", "3"],
    ["apr", "4"],
    ["may", "5"],
    ["jun", "6"],
    ["jul", "7"],
    ["aug", "8"],
    ["sep", "9"],
    ["oct", "10"],
    ["nov", "11"],
    ["dec", "12"]
  ]);
  var formatRules = [];
  for (const [english, chinese] of FORMAT_NAMES) {
    const capitalized = english.charAt(0).toUpperCase() + english.slice(1);
    const titleCase = english.replace(/(^|[\s(])([a-z])/g, (_, lead, letter) => `${lead}${letter.toUpperCase()}`);
    for (const variant of /* @__PURE__ */ new Set([english, capitalized, titleCase])) {
      formatRules.push({ en: variant, zh: chinese });
    }
  }
  var rules = [
    // Play rows split a format name at its last space into two text nodes.
    // Translate the pieces tightly so the Chinese name has no stray space.
    { en: "Duel", zh: "法禁", where: '.es-play-brow[data-key="duel-commander"] .es-play-bname', tight: true },
    { en: "Commander", zh: "", where: '.es-play-brow[data-key="duel-commander"] .es-play-bname', tight: true },
    { en: "Pauper Commander", zh: "纯铁指挥官", where: ".es-play-bname", tight: true },
    { en: "(PDH)", zh: "（PDH）", where: ".es-play-bname", tight: true },
    { en: "Forgetful", zh: "健忘的", where: ".es-play-bname", tight: true },
    { en: "Fish", zh: "鱼", where: ".es-play-bname", tight: true },
    { en: "Momir", zh: "莫秘", where: ".es-play-bname", tight: true },
    { en: "Basic", zh: "基本地", where: ".es-play-bname", tight: true },
    { en: "Canadian", zh: "加拿大", where: ".es-play-bname", tight: true },
    { en: "European", zh: "欧洲", where: ".es-play-bname", tight: true },
    { en: "Australian Highlander (7", zh: "澳大利亚高地人（7", where: ".es-play-bname", tight: true },
    { en: "Point)", zh: "分）", where: ".es-play-bname", tight: true },
    { en: "Australian", zh: "澳大利亚", where: ".es-play-bname", tight: true },
    { en: "Highlander", zh: "高地人", where: ".es-play-bname", tight: true },
    { en: "Casual / no", zh: "休闲 / 无", where: ".es-play-bname", tight: true },
    { en: "banlist", zh: "禁牌表", where: ".es-play-bname", tight: true },
    { en: "Pauper", zh: "纯铁", where: ".es-play-bname", tight: true },
    // ── Context-sensitive words ────────────────────────────────────────────────
    // "Draw" is a card action or a tied result depending on where it appears.
    { en: "Draw", zh: "平局", where: ".match-record" },
    { en: "Draw", zh: "抓牌", where: GAME },
    { en: "Draw", zh: "抓牌", where: ".wr-turn-log, .gl-line" },
    // "Play" is navigation in the header and an action on a land/card in a game.
    { en: "Play", zh: "对战", where: ".es-nav-a" },
    { en: "Play", zh: "对战", where: ".es-play h1" },
    { en: "Play", zh: "使用", where: GAME },
    // The metagame has a table *view*; the lobby has card tables.
    { en: "Table", zh: "表格", where: MG },
    { en: "Table", zh: "牌桌" },
    // Deck construction calls the main deck "Main"; the phase tracker uses it
    // for the main phase.
    { en: "Main", zh: "主阶段", where: GAME },
    { en: "Main", zh: "主牌", where: DECK },
    { en: "Main deck", zh: "主牌" },
    { en: "Mainboard", zh: "主牌" },
    // Searching a library, a deck or a text field.
    { en: "Search", zh: "搜寻", where: GAME },
    { en: "Search", zh: "搜索" },
    // ── Header and primary navigation ─────────────────────────────────────────
    { en: "Limited", zh: "限制赛", where: ".es-nav-a" },
    { en: "Metagame", zh: "环境", where: ".es-nav-a" },
    { en: "Metagame", zh: "环境" },
    { en: "Decks", zh: "套牌", where: ".es-nav-a" },
    { en: "Tournaments", zh: "比赛", where: ".es-nav-a" },
    { en: "Tournaments", zh: "比赛" },
    { en: "Leaderboard", zh: "排行榜", where: ".es-nav-a" },
    { en: "Leaderboard", zh: "排行榜" },
    { en: "History", zh: "历史", where: ".es-nav-a" },
    { en: "History", zh: "历史" },
    { en: "Social", zh: "社交" },
    { en: "Support", zh: "支持" },
    { en: "Support on Patreon", zh: "在 Patreon 上支持" },
    { en: "Announcement:", zh: "公告：" },
    { en: "Announcement", zh: "公告" },
    { en: "Dismiss announcement", zh: "关闭公告" },
    { en: "READ MORE", zh: "阅读全文" },
    { en: "Read more", zh: "阅读全文" },
    { en: "Dismiss this announcement", zh: "关闭此公告" },
    { en: "Endstep home", zh: "Endstep 首页" },
    { en: "Main", zh: "主导航", where: "nav.es-nav" },
    { en: "Site information and credits", zh: "站点信息与致谢" },
    { en: "Community and help", zh: "社区与帮助" },
    { en: "online", zh: "人在线", where: HEAD },
    { en: "online", zh: "人在线" },
    { en: "games", zh: "场对局", where: HEAD },
    { en: "games in progress", zh: "场对局进行中", where: HEAD },
    { en: "Sign in", zh: "登录" },
    { en: "Sign in with Discord", zh: "使用 Discord 登录" },
    { en: "Sign out", zh: "退出登录" },
    { en: "Log out", zh: "退出登录" },
    { en: "Account", zh: "账户" },
    { en: "Settings", zh: "设置" },
    { en: "Play as a guest", zh: "以访客身份游玩" },
    { en: "What is Endstep?", zh: "Endstep 是什么？" },
    { en: "Draft a cube, build a deck, play a pod. A full rules engine runs every match, and there is nothing to install.", zh: "轮抽 Cube，组建套牌，加入多人对局。每场对局都由完整的规则引擎运行，无需安装。" },
    { en: "By continuing, you agree to the", zh: "继续即表示你同意" },
    { en: ", confirm you are 13 or older (16 in the EU, UK and Switzerland), and acknowledge the", zh: "，确认你已年满 13 岁（欧盟、英国和瑞士为 16 岁），并知悉" },
    { en: "Show", zh: "显示" },
    { en: "Hide", zh: "隐藏" },
    { en: "Username", zh: "用户名" },
    { en: "Password", zh: "密码" },
    { en: "Forgot your password?", zh: "忘记密码？" },
    { en: "Create an account", zh: "创建账户" },
    { en: "New here?", zh: "初次使用？" },
    { en: "Terms of Service", zh: "服务条款" },
    { en: "Privacy Policy", zh: "隐私政策" },
    { en: "Skip to main content", zh: "跳到主要内容" },
    { en: "SKIP TO MAIN CONTENT", zh: "跳到主要内容" },
    { en: "Back to top", zh: "回到顶部" },
    { en: "Report a problem", zh: "报告问题" },
    { en: "Dev log", zh: "开发日志" },
    { en: "Credits", zh: "致谢" },
    { en: "Privacy", zh: "隐私" },
    { en: "Terms", zh: "条款" },
    { en: "every credit and licence", zh: "全部致谢与许可" },
    { en: "Wizards of the Coast Fan Content Policy", zh: "威世智粉丝内容政策" },
    { en: "Draft a cube, build a deck, play a pod.", zh: "轮抽 Cube，组建套牌，加入多人对局。" },
    { en: "A full rules engine runs every match, and there is nothing to install.", zh: "每场对局都由完整的规则引擎运行，无需安装。" },
    // ── Play, matchmaking and lobby ───────────────────────────────────────────
    { en: "Find a match", zh: "寻找对局" },
    { en: "Open a table", zh: "开设牌桌" },
    { en: "Find match", zh: "开始匹配" },
    { en: "Play vs bot · starter deck", zh: "与机器人对战 · 起始套牌" },
    { en: "Play vs bot", zh: "与机器人对战" },
    { en: "starter deck", zh: "起始套牌" },
    { en: " · starter deck", zh: " · 起始套牌" },
    { en: "vs Bot", zh: "对战机器人" },
    { en: "AI · Default", zh: "AI · 默认" },
    { en: "AI · Cautious", zh: "AI · 谨慎" },
    { en: "AI · Reckless", zh: "AI · 鲁莽" },
    { en: "AI · Experimental", zh: "AI · 实验性" },
    // ── Open-table tiles: each tile pairs a category label with a short blurb ──
    { en: "Bring your own deck.", zh: "带上自己的套牌。" },
    { en: "Solo practice against the AI.", zh: "与 AI 单独练习。" },
    { en: "100-card singleton, 40 life.", zh: "100 张牌每种限一张，40 点生命。" },
    { en: "Open packs, pick, pass.", zh: "打开补充包，选牌、传牌。" },
    { en: "Build from six packs.", zh: "用六个补充包组牌。" },
    { en: "No deck, random creatures.", zh: "无需套牌，随机生物。" },
    { en: "Bring a deck. Banlist applies.", zh: "携带一套套牌，遵循禁牌表。" },
    { en: "Open packs, pick cards, pass left.", zh: "打开补充包，选牌，然后向左传牌。" },
    { en: "Open six packs, build a 40-card deck.", zh: "打开六个补充包，构筑一套 40 张牌的套牌。" },
    { en: "100-card singleton, 20 life, ten points.", zh: "100 张牌每种限一张，20 点生命，10 分。" },
    { en: "Competitive 1v1 Commander, 20 life.", zh: "竞技 1v1 指挥官，20 点生命。" },
    { en: "No deck, random creatures each turn.", zh: "无需套牌，每回合随机生成生物。" },
    { en: "Two duelists, one shared library.", zh: "两名牌手共用一副牌库。" },
    { en: "Any cards, no deck rules.", zh: "任意卡牌，不限组牌规则。" },
    { en: "Have an invite code?", zh: "有邀请码吗？" },
    // The same tiles expose their label and blurb in an aria-label.
    { en: "Open a Constructed table, Bring your own deck.", zh: "开设构筑牌桌：带上自己的套牌。" },
    { en: "Open a vs Bot table, Solo practice against the AI.", zh: "开设对战机器人牌桌：与 AI 单独练习。" },
    { en: "Open a vs Bot table, AI", zh: "开设对战机器人牌桌：AI" },
    { en: "Open a vs Bot table, AI · Default", zh: "开设对战机器人牌桌：AI · 默认" },
    { en: "Open a vs Bot table, AI · Cautious", zh: "开设对战机器人牌桌：AI · 谨慎" },
    { en: "Open a vs Bot table, AI · Reckless", zh: "开设对战机器人牌桌：AI · 鲁莽" },
    { en: "Open a vs Bot table, AI · Experimental", zh: "开设对战机器人牌桌：AI · 实验性" },
    { en: "Open a Commander table, 100-card singleton, 40 life.", zh: "开设指挥官牌桌：100 张牌每种限一张，40 点生命。" },
    { en: "Open a Draft table, Open packs, pick, pass.", zh: "开设轮抽牌桌：打开补充包，选牌、传牌。" },
    { en: "Open a Sealed table, Build from six packs.", zh: "开设现开牌桌：用六个补充包组牌。" },
    { en: "Open a Momir Basic table, No deck, random creatures.", zh: "开设莫秘基本地牌桌：无需套牌，随机生物。" },
    { en: "Open a Forgetful Fish table, Two duelists, one shared library.", zh: "开设健忘的鱼牌桌：两名牌手共用一副牌库。" },
    { en: "Open a Freeplay table, Any cards, no deck rules.", zh: "开设自由对战牌桌：任意卡牌，不限组牌规则。" },
    { en: "All formats…", zh: "全部赛制…" },
    { en: "All formats", zh: "全部赛制" },
    { en: "Choose", zh: "选择" },
    { en: "Choose your deck", zh: "选择你的套牌" },
    { en: "Length", zh: "对局时长" },
    { en: "Stakes", zh: "计分方式" },
    { en: "Any", zh: "任意" },
    { en: "Quick", zh: "快速" },
    { en: "Long", zh: "长局" },
    { en: "Casual", zh: "休闲" },
    { en: "Ranked", zh: "排位" },
    { en: "Rated", zh: "排位" },
    { en: "Either", zh: "皆可" },
    { en: "Any clock", zh: "任意时长" },
    { en: "Either stakes", zh: "皆可计分" },
    { en: "ladder clock", zh: "天梯计时" },
    { en: "games", zh: "场对局", where: ".es-play-avail" },
    { en: "Tables", zh: "牌桌", where: PLAY },
    { en: "In queue", zh: "匹配中", where: PLAY },
    { en: "Live", zh: "正在进行", where: PLAY },
    { en: "Yours", zh: "我的牌桌", where: PLAY },
    { en: "Seats", zh: "座位" },
    { en: "Format", zh: "赛制" },
    { en: "Game", zh: "游戏" },
    { en: "Constructed", zh: "构筑" },
    { en: "Match", zh: "对局" },
    { en: "Bo1", zh: "BO1" },
    { en: "Bo3", zh: "BO3" },
    { en: "Spectators", zh: "旁观者" },
    { en: "Rewind", zh: "倒回" },
    { en: "Cheats", zh: "测试功能" },
    { en: "On", zh: "开启" },
    { en: "Off", zh: "关闭" },
    { en: "Host", zh: "房主" },
    { en: "Not ready", zh: "未准备" },
    { en: "Ready", zh: "准备就绪" },
    { en: "Balanced", zh: "均衡" },
    { en: "Practice", zh: "练习" },
    { en: "Practice · Constructed", zh: "练习 · 构筑" },
    { en: "Mirrors your deck · choose another", zh: "复制你的套牌 · 另行选择" },
    { en: "Friends", zh: "好友", where: PLAY },
    { en: "Add friend", zh: "添加好友" },
    { en: "Find friends", zh: "寻找好友" },
    { en: "No friends yet.", zh: "暂无好友。" },
    { en: "Friends 0 online", zh: "好友 0 人在线", where: PLAY },
    { en: "Sort: Friends first · Constructed", zh: "排序：好友优先 · 构筑" },
    { en: "Sort:", zh: "排序：" },
    { en: "Friends first", zh: "好友优先" },
    { en: "Show all tables", zh: "显示全部牌桌" },
    { en: "State", zh: "状态" },
    { en: "Opponents within", zh: "对手评分范围" },
    { en: "Ranked only", zh: "仅限排位" },
    { en: "Search players, formats, tables", zh: "搜索玩家、赛制或牌桌" },
    { en: "Your own gap, 25 to 1000", zh: "自定义分差（25 至 1000）" },
    { en: "Any clock, or none at all.", zh: "任意用时，或不设计时。" },
    { en: "A clock of 10 minutes each, or less.", zh: "双方各 10 分钟或更少的对局用时。" },
    { en: "A clock over 10 minutes and up to 25 each.", zh: "双方各超过 10 分钟、至多 25 分钟。" },
    { en: "Over 25 minutes each, or no clock at all.", zh: "双方各超过 25 分钟，或完全不设计时。" },
    { en: "Unrated games only. Nothing is at stake.", zh: "仅限休闲对局，不计排名。" },
    { en: "Rated games only. Your ladder rating moves.", zh: "仅限排位对局，天梯评分会变化。" },
    { en: "Rated or unrated, whichever pairs first.", zh: "排位或休闲均可，先匹配到哪种就进行哪种。" },
    { en: ": Any clock, or none at all.", zh: "：任意用时，或不设计时。" },
    { en: ": A clock of 10 minutes each, or less.", zh: "：双方各 10 分钟或更少的对局用时。" },
    { en: ": A clock over 10 minutes and up to 25 each.", zh: "：双方各超过 10 分钟、至多 25 分钟。" },
    { en: ": Over 25 minutes each, or no clock at all.", zh: "：双方各超过 25 分钟，或完全不设计时。" },
    { en: ": Unrated games only. Nothing is at stake.", zh: "：仅限休闲对局，不计排名。" },
    { en: ": Rated games only. Your ladder rating moves.", zh: "：仅限排位对局，天梯评分会变化。" },
    { en: ": Rated or unrated, whichever pairs first.", zh: "：排位或休闲均可，先匹配到哪种就进行哪种。" },
    { en: "Tables", zh: "牌桌" },
    // ── Metagame ──────────────────────────────────────────────────────────────
    { en: "About these numbers", zh: "关于这些数据" },
    { en: "Last 30 days", zh: "近 30 天" },
    { en: "Formats, most played first", zh: "赛制，按对局数排序" },
    { en: "The last 30 days", zh: "近 30 天" },
    { en: "Meta share", zh: "环境占比" },
    { en: "Graph", zh: "图表" },
    { en: "Tiles", zh: "卡片" },
    { en: "Show the graph; Enter shows it", zh: "显示图表；按 Enter 展开" },
    { en: "Search decks or cards", zh: "搜索套牌或卡牌" },
    { en: "played", zh: "场对局", where: MG },
    { en: "Rating", zh: "评分", where: MG },
    { en: "Matches", zh: "对局数", where: MG },
    { en: "Rating Any", zh: "评分：任意", where: MG },
    { en: "Matches Any", zh: "对局数：任意", where: MG },
    { en: "Search played cards", zh: "搜索已使用的牌" },
    { en: "Search archetypes", zh: "搜索原型套牌" },
    { en: "Open tables", zh: "公开牌桌" },
    { en: "New table", zh: "新建牌桌" },
    { en: "Create a tournament", zh: "创建比赛" },
    { en: "Open for sign-ups", zh: "报名开放中" },
    { en: "Starting soonest", zh: "即将开始优先" },
    { en: "Most players", zh: "参赛人数优先" },
    { en: "Join", zh: "加入" },
    { en: "Enter code", zh: "输入代码" },
    { en: "How ranking works", zh: "排名机制" },
    { en: "Ranked ladders", zh: "排位天梯" },
    { en: "Not rated yet", zh: "尚无评分" },
    { en: "Best of 3", zh: "BO3" },
    { en: "Canadian Highlander", zh: "加拿大高地人" },
    { en: "Duel Commander", zh: "法禁" },
    { en: "Pauper Commander (PDH)", zh: "纯铁指挥官（PDH）" },
    { en: "Ranked Draft", zh: "排位轮抽" },
    // ── Limited ranked hub ────────────────────────────────────────────────────
    { en: "Limited rating", zh: "限制赛评分" },
    { en: "Ranked runs and open tables for draft and sealed.", zh: "轮抽和现开的排位赛与公开牌桌。" },
    { en: "Your first finished run sets it.", zh: "完成第一轮后即可确定。" },
    { en: "Ranked isn’t open to you yet", zh: "排位赛尚未向你开放" },
    { en: "Ranked isn't open to you yet", zh: "排位赛尚未向你开放" },
    { en: "Ranked is closed right now", zh: "排位赛目前已关闭" },
    { en: "Ranked is in testing", zh: "排位赛正在测试中" },
    { en: "This account is too new for ranked. Play a few more matches first.", zh: "此账号注册时间太短，暂不能参加排位赛，请先多打几场对局。" },
    { en: "Ranked needs a named account. Choose a username first.", zh: "参加排位赛需要具名账号，请先设置用户名。" },
    { en: "Open tables below are open to everyone.", zh: "下方公开牌桌对所有人开放。", tight: true },
    {
      en: "This account is too new for ranked. Play a few more matches first. Open tables below are open to everyone.",
      zh: "此账号注册时间太短，暂不能参加排位赛，请先多打几场对局。下方公开牌桌对所有人开放。"
    },
    {
      en: "Ranked needs a named account. Choose a username first. Open tables below are open to everyone.",
      zh: "参加排位赛需要具名账号，请先设置用户名。下方公开牌桌对所有人开放。"
    },
    // ── Decks, deck building and limited pools ────────────────────────────────
    { en: "Decks", zh: "套牌" },
    { en: "New folder", zh: "新建文件夹" },
    { en: "New deck", zh: "新建套牌" },
    { en: "Sort", zh: "排序" },
    { en: "View and sort", zh: "查看与排序" },
    { en: "One list", zh: "单列表" },
    { en: "Your order", zh: "自定义顺序" },
    { en: "Most cards", zh: "牌数最多" },
    { en: "Drag to reorder inside a folder", zh: "拖动以在文件夹内重新排序" },
    { en: "Open all folders", zh: "展开所有文件夹" },
    { en: "Close all folders", zh: "收起所有文件夹" },
    { en: "Change cover", zh: "更换封面" },
    { en: "Rename", zh: "重命名" },
    { en: "Move to…", zh: "移动到…" },
    { en: "Move up", zh: "上移" },
    { en: "Move down", zh: "下移" },
    { en: "Set format…", zh: "设置赛制…" },
    { en: "Clear the format tag", zh: "清除赛制标签" },
    { en: "Show the issues", zh: "查看问题" },
    { en: "Duplicate", zh: "创建副本" },
    { en: "Export", zh: "导出" },
    { en: "Export…", zh: "导出…" },
    { en: "Copy the list, or download it", zh: "复制牌表或下载" },
    { en: "Delete cube", zh: "删除 Cube" },
    { en: "Delete folder", zh: "删除文件夹" },
    { en: "New folder inside", zh: "在此新建文件夹" },
    { en: "Folder name", zh: "文件夹名称" },
    { en: "Top level", zh: "顶层" },
    { en: "Not in a folder", zh: "不在文件夹中" },
    { en: "From Cube Cobra", zh: "来自 Cube Cobra" },
    { en: "Imported from Cube Cobra", zh: "从 Cube Cobra 导入" },
    { en: "Made here", zh: "本地创建" },
    { en: "no longer in the sideboard", zh: "不在备牌中" },
    { en: "Add cards with the search above, or bring in a whole list.", zh: "可以通过上方搜索添加卡牌，也可以导入整份牌表。", tight: true },
    { en: "A list, or a Moxfield, Archidekt, MTGGoldfish or TappedOut link", zh: "粘贴牌表，或 Moxfield、Archidekt、MTGGoldfish、TappedOut 链接" },
    { en: "No decks yet.", zh: "还没有套牌。" },
    { en: "Start one, or import a list or a link.", zh: "可以新建套牌，也可以导入牌表或链接。", tight: true },
    { en: "No decks yet. Start one, or import a list or a link.", zh: "还没有套牌。可以新建套牌，也可以导入牌表或链接。" },
    { en: "Your decks could not be loaded.", zh: "无法加载你的套牌。" },
    { en: "Your cubes could not be loaded.", zh: "无法加载你的 Cube。" },
    { en: "Searching inside your decks…", zh: "正在搜索你的套牌…" },
    { en: "Searching inside your cubes…", zh: "正在搜索你的 Cube…" },
    { en: "Show fewer", zh: "收起" },
    { en: "has", zh: "包含", where: ".es-lib-sub" },
    // Cover picker and import/export dialogs.
    { en: "Automatic", zh: "自动" },
    { en: "Current", zh: "当前" },
    { en: "Its first card that is not a land", zh: "第一张非地牌" },
    { en: "Reading the cards…", zh: "正在读取卡牌…" },
    { en: "No cards yet. Add some, and any of them can be the cover.", zh: "还没有卡牌。先添加一些牌，任意一张都可以用作封面。" },
    { en: "Import and replace", zh: "导入并替换" },
    { en: "Importing…", zh: "正在导入…" },
    { en: "Cube Cobra link or id", zh: "Cube Cobra 链接或 ID" },
    { en: "Like cubecobra.com/cube/overview/vintagecube, or just vintagecube.", zh: "例如 cubecobra.com/cube/overview/vintagecube，或仅填写 vintagecube。" },
    { en: "Cube Cobra could not be read.", zh: "无法读取 Cube Cobra。" },
    { en: "The import failed.", zh: "导入失败。" },
    { en: "Copy or download it as a card list.", zh: "以牌表形式复制或下载。" },
    { en: "The list", zh: "牌表" },
    { en: "This deck has no cards yet.", zh: "此套牌还没有卡牌。" },
    { en: "This cube has no cards yet.", zh: "此 Cube 还没有卡牌。" },
    { en: "Reading the list…", zh: "正在读取牌表…" },
    { en: "Copied.", zh: "已复制。" },
    { en: "Could not copy. Select the list and copy it.", zh: "无法复制。请选中牌表后复制。" },
    { en: "Could not download. Select the list and copy it.", zh: "无法下载。请选中牌表后复制。" },
    { en: "Plain text", zh: "纯文本" },
    { en: "Card names with printings and section headers — reads back into Endstep, Moxfield, and Archidekt.", zh: "包含牌名、印刷版本和分区标题，可重新导入 Endstep、Moxfield 和 Archidekt。" },
    { en: "MTG Arena format: Deck / Sideboard headers and (SET) collector printings.", zh: "MTG Arena 格式：包含主牌/备牌标题，以及（系列）收集编号。" },
    { en: "Magic Online text: names only, sideboard after a blank line. Carries no printings, and re-importing it into Endstep folds the sideboard into the maindeck.", zh: "Magic Online 文本：仅牌名，备牌在空行之后。不包含印刷版本，重新导入 Endstep 时会将备牌并入主牌。" },
    { en: "Export the deck", zh: "导出套牌" },
    { en: "Export the cube", zh: "导出 Cube" },
    { en: "Import a deck", zh: "导入套牌" },
    { en: "It opens once it is read.", zh: "读取完成后会自动打开。" },
    { en: "Reading…", zh: "正在读取…" },
    { en: "From", zh: "来源", where: ".es-dk-form" },
    { en: "A list", zh: "牌表", where: ".es-dk-form" },
    { en: "A link", zh: "链接", where: ".es-dk-form" },
    { en: "The deck's link", zh: "套牌链接", where: ".es-dk-form" },
    { en: "Paste the list instead", zh: "改为粘贴牌表" },
    { en: "From Moxfield, Archidekt, TappedOut, MTGTop8, MTGGoldfish and Deckstats.", zh: "支持 Moxfield、Archidekt、TappedOut、MTGTop8、MTGGoldfish 和 Deckstats。" },
    { en: "One card per line. A “Sideboard” line starts the sideboard; MTGA and MTGO exports work as they are.", zh: "每行一张牌。以“Sideboard”开头的一行表示备牌；MTGA 和 MTGO 的导出内容可以直接使用。" },
    { en: "The folder could not be made.", zh: "无法创建文件夹。" },
    { en: "The cube could not be made.", zh: "无法创建 Cube。" },
    { en: "The old name could not be put back.", zh: "无法恢复原名称。" },
    { en: "The folder could not be renamed.", zh: "无法重命名文件夹。" },
    { en: "The folder could not be moved back.", zh: "无法将文件夹移回原位。" },
    { en: "The deck did not bind. Try again.", zh: "无法绑定套牌，请重试。" },
    { en: "The format could not be put back.", zh: "无法恢复原赛制。" },
    // Deck-editor card and import/export actions.
    { en: "Use as cover art", zh: "用作封面插画" },
    { en: "Change printing…", zh: "更改印刷版本…" },
    { en: "Use this printing in new decks", zh: "新套牌默认使用此印刷版本" },
    { en: "Stop preferring a printing", zh: "取消偏好印刷版本" },
    { en: "Prefer printing", zh: "设为偏好印刷" },
    { en: "No preference", zh: "无偏好" },
    { en: "Not companion", zh: "取消行侣" },
    { en: "Paste from the clipboard", zh: "从剪贴板粘贴" },
    { en: "Paste a list…", zh: "粘贴牌表…" },
    { en: "Edit as text…", zh: "以文本编辑…" },
    { en: "Import from Cube Cobra…", zh: "从 Cube Cobra 导入…" },
    { en: "Import from a link…", zh: "从链接导入…" },
    { en: "Moxfield, Archidekt, MTGGoldfish, TappedOut…", zh: "Moxfield、Archidekt、MTGGoldfish、TappedOut…" },
    { en: "Replaces the list (it asks first)", zh: "将替换当前牌表（会先确认）" },
    { en: "Fills this cube", zh: "填充此 Cube" },
    { en: "Replaces this deck's list (it asks first).", zh: "将替换此套牌的牌表（会先确认）。" },
    { en: "It replaces this deck's list (it asks first).", zh: "将替换此套牌的牌表（会先确认）。" },
    { en: "It fills this deck.", zh: "将填充此套牌。" },
    { en: "Fix", zh: "修正" },
    { en: "Copies", zh: "张数" },
    { en: "Type a commander name…", zh: "输入指挥官名称…" },
    { en: "Legal in", zh: "适用赛制：", where: ".es-ed-legal", tight: true },
    { en: "Not legal ·", zh: "不合法 ·", where: ".es-ed-legalbtn" },
    { en: "Checking…", zh: "正在检查…" },
    { en: "Saving…", zh: "正在保存…" },
    { en: "Not saved", zh: "未保存" },
    { en: "Legality could not be checked.", zh: "无法检查合法性。" },
    { en: "cards", zh: "张牌", where: [".es-ed-count", ".es-ed-cubemeta"] },
    { en: "card", zh: "张牌", where: ".es-ed-cubemeta" },
    { en: "Import", zh: "导入" },
    { en: "Cubes", zh: "Cube" },
    { en: "Cube", zh: "Cube" },
    { en: "New", zh: "新建" },
    { en: "New cube", zh: "新建 Cube" },
    { en: "Search cubes or a card in them", zh: "搜索 Cube 或其中的卡牌" },
    { en: "Search your cubes by name, folder or a card in them", zh: "按名称、文件夹或其中的卡牌搜索你的 Cube" },
    { en: "No cubes yet.", zh: "还没有 Cube。" },
    { en: "Start one card by card, paste a list, or bring one from Cube Cobra.", zh: "可以逐张添加，粘贴牌表，或从 Cube Cobra 导入。", tight: true },
    { en: "No cubes yet. Start one card by card, paste a list, or bring one from Cube Cobra.", zh: "还没有 Cube。可以逐张添加，粘贴牌表，或从 Cube Cobra 导入。" },
    { en: "Reading your decks…", zh: "正在读取你的套牌…" },
    { en: "Reading your Cubes…", zh: "正在读取你的 Cube…", where: ".es-lib-loading" },
    { en: "Cubes…", zh: "Cube…", where: ".es-lib-loading" },
    { en: "Decks…", zh: "套牌…", where: ".es-lib-loading" },
    { en: "cubes…", zh: "Cube…", where: ".es-lib-loading" },
    { en: "decks…", zh: "套牌…", where: ".es-lib-loading" },
    { en: "Reading your", zh: "正在读取你的", where: ".es-lib-loading", tight: true },
    { en: "Searching inside your", zh: "正在搜索你的", where: ".es-lib-loading", tight: true },
    { en: "cube", zh: " Cube", where: ".es-lib-loading", tight: true },
    { en: "deck", zh: "套牌", where: ".es-lib-loading", tight: true },
    { en: "s…", zh: "…", where: ".es-lib-loading", tight: true },
    { en: "Empty. Drag a", zh: "文件夹为空。将", where: ".es-lib-more", tight: true },
    { en: "cube", zh: " Cube ", where: ".es-lib-more", tight: true },
    { en: "deck", zh: "套牌", where: ".es-lib-more", tight: true },
    { en: "here, or", zh: "拖到这里，或", where: ".es-lib-more", tight: true },
    { en: "start one", zh: "新建一个", where: ".es-lib-more", tight: true },
    { en: "of", zh: "/", where: ".es-lib-tally" },
    { en: "matching", zh: "匹配项", where: ".es-lib-tally" },
    { en: "decks", zh: "套牌", where: ".es-lib-tally" },
    { en: "cubes", zh: "Cube", where: ".es-lib-tally" },
    { en: "Search decks or a card in them", zh: "搜索套牌或其中的卡牌" },
    { en: "In folders · Last edited", zh: "文件夹中 · 最近编辑" },
    { en: "In folders", zh: "文件夹中" },
    { en: "Last edited", zh: "最近编辑" },
    { en: "Search your decks by name, format, folder or a card in them", zh: "按名称、赛制、文件夹或其中的卡牌搜索套牌" },
    { en: "Import from a link", zh: "从链接导入" },
    { en: "Import from Cube Cobra", zh: "从 Cube Cobra 导入" },
    { en: "Paste a list", zh: "粘贴牌表" },
    { en: "Edit as text", zh: "以文本编辑" },
    { en: "Import / Export", zh: "导入 / 导出" },
    { en: "Import and export", zh: "导入与导出" },
    { en: "Build your deck", zh: "组建你的套牌" },
    { en: "Deck name", zh: "套牌名称" },
    { en: "Cube name", zh: "Cube 名称" },
    { en: "Untitled", zh: "未命名" },
    { en: "Untitled Cube", zh: "未命名 Cube" },
    { en: "Saved", zh: "已保存" },
    { en: "Deck saved", zh: "套牌已保存" },
    { en: "Deck submitted", zh: "套牌已提交" },
    { en: "Save deck", zh: "保存套牌" },
    { en: "Submit deck", zh: "提交套牌" },
    { en: "Save to your decks", zh: "保存到你的套牌" },
    { en: "Save deck to my library", zh: "将套牌保存到我的套牌库" },
    { en: "My decks", zh: "我的套牌" },
    { en: "Deck-building time has ended", zh: "组牌时间已结束" },
    { en: "Mainboard must be at least 40 cards", zh: "主牌至少需要 40 张牌" },
    { en: "Draft pool", zh: "轮抽牌池" },
    { en: "Sealed pool", zh: "现开牌池" },
    { en: "Edit deck", zh: "编辑套牌" },
    { en: "Gallery", zh: "画廊" },
    { en: "List", zh: "列表" },
    { en: "Layout", zh: "布局" },
    { en: "Gallery order", zh: "画廊顺序" },
    { en: "Alphabetical", zh: "按名称" },
    { en: "Group by", zh: "分组方式" },
    { en: "No grouping", zh: "不分组" },
    { en: "Lands, then mana value", zh: "先地后法术力值" },
    { en: "Mana curve", zh: "法术力曲线" },
    { en: "Card size", zh: "卡牌大小" },
    { en: "All", zh: "全部" },
    { en: "All cards", zh: "全部卡牌" },
    { en: "Other", zh: "其他" },
    { en: "Creature", zh: "生物" },
    { en: "Creatures", zh: "生物" },
    { en: "Instant", zh: "瞬间" },
    { en: "Instants", zh: "瞬间" },
    { en: "Sorcery", zh: "法术" },
    { en: "Sorceries", zh: "法术" },
    { en: "Enchantments", zh: "结界" },
    { en: "Artifacts", zh: "神器" },
    { en: "Planeswalkers", zh: "鹏洛客" },
    { en: "Battles", zh: "战役" },
    { en: "Land", zh: "地" },
    { en: "Lands", zh: "地" },
    { en: "Basic lands", zh: "基本地" },
    { en: "Basic land in your deck", zh: "套牌中的基本地" },
    { en: "White", zh: "白" },
    { en: "Blue", zh: "蓝" },
    { en: "Black", zh: "黑" },
    { en: "Red", zh: "红" },
    { en: "Green", zh: "绿" },
    { en: "Colorless", zh: "无色" },
    { en: "Colourless", zh: "无色" },
    { en: "Multicolor", zh: "多色" },
    { en: "Multicolour", zh: "多色" },
    { en: "Common", zh: "普通" },
    { en: "Uncommon", zh: "非普通" },
    { en: "Rare", zh: "稀有" },
    { en: "Mythic", zh: "秘稀" },
    { en: "Mythic rare", zh: "秘稀" },
    { en: "Other rarity", zh: "其他稀有度" },
    { en: "Loading", zh: "加载中" },
    { en: "Loading…", zh: "加载中…" },
    { en: "Not found", zh: "未找到" },
    { en: "Unresolved", zh: "未解析" },
    { en: "Unresolved cards", zh: "未解析的牌" },
    { en: "Cards that could not be resolved", zh: "无法解析的牌" },
    { en: "Unrecognized", zh: "无法识别" },
    { en: "UNRECOGNIZED", zh: "无法识别" },
    { en: "None yet", zh: "暂无" },
    { en: "Nothing to build", zh: "没有可组建的牌池" },
    { en: "Empty pile", zh: "空牌堆" },
    { en: "No grouping", zh: "不分组" },
    { en: "One more", zh: "增加一张" },
    { en: "One fewer", zh: "减少一张" },
    { en: "Add", zh: "添加" },
    { en: "Remove", zh: "移除" },
    { en: "Remove all", zh: "全部移除" },
    { en: "Move", zh: "移动" },
    { en: "Move all", zh: "全部移动" },
    { en: "To sideboard", zh: "移到备牌" },
    { en: "To the deck", zh: "移到主牌" },
    { en: "Main", zh: "主牌", where: DECK },
    { en: "Side", zh: "备牌", where: DECK },
    { en: "Sideboard", zh: "备牌" },
    { en: "Deck", zh: "套牌" },
    { en: "Deck part", zh: "套牌部分" },
    { en: "The deck's shape", zh: "套牌结构" },
    { en: "Add a card by name", zh: "按牌名添加牌" },
    { en: "The card's name", zh: "卡牌名称" },
    { en: "Fix a card", zh: "修正牌名" },
    { en: "Fix this card…", zh: "修正这张牌…" },
    { en: "Find a card", zh: "查找一张牌" },
    { en: "Find a card in this list", zh: "在此列表中查找牌" },
    { en: "Card search is not answering. Try again in a moment.", zh: "查牌服务暂时没有响应，请稍后再试。" },
    { en: "Search unavailable — check your connection and try again.", zh: "搜索不可用，请检查网络后重试。" },
    { en: "No cards match.", zh: "没有匹配的卡牌。" },
    { en: "Filter by set", zh: "按系列筛选" },
    { en: "Filter by set name or code", zh: "按系列名称或代码筛选" },
    { en: "Find a format", zh: "查找赛制" },
    { en: "Format:", zh: "赛制：" },
    { en: "Set format", zh: "设置赛制" },
    { en: "No format", zh: "无赛制" },
    { en: "Legal", zh: "合法" },
    { en: "Not legal", zh: "不合法" },
    { en: "Legal in", zh: "合法赛制" },
    { en: "What is not legal", zh: "哪些不合法" },
    { en: "BANNED", zh: "禁用" },
    { en: "RESTRICTED", zh: "限用" },
    { en: "Restricted cards", zh: "限用牌" },
    { en: "Commander", zh: "指挥官" },
    { en: "Color identity:", zh: "颜色标识：" },
    { en: "Commander suggestions", zh: "指挥官建议" },
    { en: "Make commander", zh: "设为指挥官" },
    { en: "Companion", zh: "行侣" },
    { en: "Make companion", zh: "设为行侣" },
    { en: "Clear the companion", zh: "清除行侣" },
    { en: "Add to command zone", zh: "加入统帅区" },
    { en: "Command zone", zh: "统帅区" },
    { en: "Printing", zh: "印刷版本" },
    { en: "Change printing", zh: "更改印刷版本" },
    { en: "Preferred printing", zh: "偏好印刷版本" },
    { en: "Change art", zh: "更换插画" },
    { en: "Cover art", zh: "封面插画" },
    { en: "Art", zh: "插画" },
    { en: "Type", zh: "类别" },
    { en: "Cards", zh: "卡牌" },
    { en: "Card", zh: "卡牌" },
    { en: "Deck submitted", zh: "套牌已提交" },
    { en: "Save deck", zh: "保存套牌" },
    { en: "Failed to save deck", zh: "保存套牌失败" },
    { en: "Failed to submit deck", zh: "提交套牌失败" },
    { en: "Failed to load pool", zh: "加载牌池失败" },
    { en: "Retry registration", zh: "重试登记" },
    { en: "Try again", zh: "重试" },
    { en: "Retry", zh: "重试" },
    { en: "Back to tables", zh: "返回牌桌" },
    { en: "Back to the table", zh: "返回牌桌" },
    // ── Settings and device controls ──────────────────────────────────────────
    { en: "Try on a table", zh: "在牌桌上试用" },
    { en: "Open settings", zh: "打开设置" },
    { en: "Sound", zh: "声音" },
    { en: "Visuals", zh: "画面" },
    { en: "Controls", zh: "操作" },
    { en: "Gameplay", zh: "玩法" },
    { en: "This device", zh: "此设备" },
    { en: "Settings sections", zh: "设置分区" },
    { en: "Interface", zh: "界面" },
    { en: "Game rail", zh: "对局侧栏" },
    { en: "Phase strip", zh: "阶段条" },
    { en: "Phase stops", zh: "阶段停顿" },
    { en: "Reveal strip", zh: "展示栏" },
    { en: "Decision text", zh: "决策文本" },
    { en: "Card names over art", zh: "卡图上的牌名" },
    { en: "Empty-attack check", zh: "空攻击确认" },
    { en: "Confirm empty attacks", zh: "空攻击时确认" },
    { en: "Order graveyard", zh: "坟墓场顺序" },
    { en: "Animation speed", zh: "动画速度" },
    { en: "Levels", zh: "音量级别" },
    { en: "Large", zh: "大" },
    { en: "Larger", zh: "更大" },
    { en: "Icons", zh: "图标" },
    { en: "Short names", zh: "短名称" },
    { en: "Always", zh: "总是" },
    { en: "Never", zh: "从不" },
    { en: "When a card cares", zh: "当牌要求时" },
    { en: "Show Pass until combat on the game rail", zh: "在对局侧栏显示“让过直到战斗”" },
    { en: "Show Pass until end of turn on the game rail", zh: "在对局侧栏显示“让过直到回合结束”" },
    { en: "Show Pass until my next turn on the game rail", zh: "在对局侧栏显示“让过直到我的下个回合”" },
    { en: "Show Pass until before my turn on the game rail", zh: "在对局侧栏显示“让过到我的回合前”" },
    { en: "Show Pass until action or end step on the game rail", zh: "在对局侧栏显示“让过直到有行动或结束步骤”" },
    { en: "Show Yield this turn on the game rail", zh: "在对局侧栏显示“本回合让过”" },
    { en: "Show Yield continuously on the game rail", zh: "在对局侧栏显示“持续让过”" },
    { en: "Show Yield to stack on the game rail", zh: "在对局侧栏显示“对堆叠让过”" },
    { en: "Slower", zh: "更慢" },
    { en: "Faster", zh: "更快" },
    { en: "Subtle", zh: "轻微" },
    { en: "Full", zh: "完整" },
    { en: "No effects", zh: "无特效" },
    { en: "Alerts", zh: "提醒" },
    { en: "Background music", zh: "背景音乐" },
    { en: "Reset", zh: "重置" },
    { en: "Reset to defaults", zh: "恢复默认设置" },
    { en: "Restore defaults", zh: "恢复默认设置" },
    { en: "Default keys", zh: "默认按键" },
    { en: "Fixed keys", zh: "固定按键" },
    { en: "Keys that cannot change", zh: "不可更改的按键" },
    { en: "Keys you can change", zh: "可更改的按键" },
    { en: "Current password", zh: "当前密码" },
    { en: "New password", zh: "新密码" },
    { en: "New password again", zh: "再次输入新密码" },
    { en: "Change password", zh: "更改密码" },
    { en: "Set password", zh: "设置密码" },
    { en: "Your picture", zh: "头像" },
    { en: "Change picture", zh: "更换头像" },
    { en: "Remove picture", zh: "移除头像" },
    { en: "Upload a profile picture", zh: "上传头像" },
    { en: "Profile picture", zh: "头像" },
    { en: "Delete account", zh: "删除账户" },
    { en: "Delete your account", zh: "删除你的账户" },
    { en: "Signing in", zh: "正在登录" },
    { en: "Your account", zh: "你的账户" },
    { en: "Support Endstep", zh: "支持 Endstep" },
    { en: "No art", zh: "无插画" },
    { en: "Search a card by name", zh: "按牌名搜索卡牌" },
    { en: "Choose a picture", zh: "选择头像图片" },
    { en: "Set a password", zh: "设置密码" },
    { en: "Link Discord", zh: "关联 Discord" },
    { en: "Link Patreon", zh: "关联 Patreon" },
    { en: "Blocked players", zh: "已屏蔽玩家" },
    { en: "Privacy and terms", zh: "隐私与条款" },
    { en: "Read", zh: "阅读" },
    { en: "Ask…", zh: "询问…" },
    { en: "More for deleting your account", zh: "删除账户的更多信息" },
    { en: "Reset to", zh: "重置为" },
    { en: "All sound", zh: "全部声音" },
    { en: "Everything", zh: "全部内容" },
    { en: "Music", zh: "音乐" },
    { en: "Effects", zh: "音效" },
    // ── Game: zones, phases and stack ─────────────────────────────────────────
    { en: "Starting game", zh: "正在开始对局", where: GAME },
    { en: "Untap", zh: "重置", where: GAME },
    { en: "UNTAP", zh: "重置", where: GAME },
    { en: "Upkeep", zh: "维持", where: GAME },
    { en: "UPKEEP", zh: "维持", where: GAME },
    { en: "DRAW", zh: "抓牌", where: GAME },
    { en: "Main phase", zh: "主阶段", where: GAME },
    { en: "Main phase (post-combat)", zh: "主阶段（战斗后）", where: GAME },
    { en: "Main 1", zh: "主阶段一", where: GAME },
    { en: "Main 2", zh: "主阶段二", where: GAME },
    { en: "Beginning of combat", zh: "战斗开始", where: GAME },
    { en: "Begin Combat", zh: "战斗开始", where: GAME },
    { en: "BEGIN COMBAT", zh: "战斗开始", where: GAME },
    { en: "Combat", zh: "战斗", where: GAME },
    { en: "Declare attackers", zh: "宣告攻击者", where: GAME },
    { en: "ATTACKERS", zh: "宣告攻击者", where: GAME },
    { en: "Declare blockers", zh: "宣告阻挡者", where: GAME },
    { en: "BLOCKERS", zh: "宣告阻挡者", where: GAME },
    { en: "Combat damage", zh: "战斗伤害", where: GAME },
    { en: "DAMAGE", zh: "战斗伤害", where: GAME },
    { en: "First-strike damage", zh: "先攻伤害", where: GAME },
    { en: "First strike damage", zh: "先攻伤害", where: GAME },
    { en: "1ST STRIKE", zh: "先攻伤害", where: GAME },
    { en: "1st Strike", zh: "先攻伤害", where: GAME },
    { en: "End of combat", zh: "战斗结束", where: GAME },
    { en: "End Combat", zh: "结束战斗", where: GAME },
    { en: "END COMBAT", zh: "战斗结束", where: GAME },
    { en: "End step", zh: "结束步骤", where: GAME },
    { en: "End Step", zh: "结束步骤", where: GAME },
    { en: "END STEP", zh: "结束步骤", where: GAME },
    { en: "Cleanup", zh: "清除步骤", where: GAME },
    { en: "CLEANUP", zh: "清除步骤", where: GAME },
    { en: "End", zh: "结束", where: GAME },
    { en: "End turn", zh: "结束回合", where: GAME },
    { en: "End Turn", zh: "结束回合", where: GAME },
    { en: "Current phase:", zh: "当前阶段：", where: GAME },
    { en: "Next phase", zh: "下一阶段", where: GAME },
    { en: "Advance to the next phase", zh: "推进到下一阶段", where: GAME },
    { en: "Advance to the next phase (F)", zh: "推进到下一阶段（F）", where: GAME },
    { en: "Battlefield", zh: "战场", where: GAME },
    { en: "BATTLEFIELD", zh: "战场", where: GAME },
    { en: "Hand", zh: "手牌", where: GAME },
    { en: "HAND", zh: "手牌", where: GAME },
    { en: "Library", zh: "牌库", where: GAME },
    { en: "LIBRARY", zh: "牌库", where: GAME },
    { en: "Graveyard", zh: "坟墓场", where: GAME },
    { en: "GRAVEYARD", zh: "坟墓场", where: GAME },
    { en: "Exile", zh: "放逐", where: GAME },
    { en: "EXILE", zh: "放逐区", where: GAME },
    { en: "Stack", zh: "堆叠", where: GAME },
    { en: "STACK", zh: "堆叠", where: GAME },
    { en: "The Stack", zh: "堆叠", where: GAME },
    { en: "Command Zone", zh: "统帅区", where: GAME },
    { en: "COMMAND ZONE", zh: "统帅区", where: GAME },
    { en: "Outside the Game", zh: "游戏外", where: GAME },
    { en: "Ante", zh: "赌注区", where: GAME },
    { en: "Top of Library", zh: "牌库顶", where: GAME },
    { en: "Bottom of Library", zh: "牌库底", where: GAME },
    { en: "Card name", zh: "牌名" },
    { en: "Cards in hand", zh: "手牌数", where: RESULT },
    { en: "On the board", zh: "战场上", where: GAME },
    { en: "Priority", zh: "优先权", where: GAME },
    { en: "Your priority", zh: "你的优先权", where: GAME },
    { en: "Opp priority", zh: "对手优先权", where: GAME },
    { en: "You have priority", zh: "你拥有优先权", where: GAME },
    { en: "Opponent has priority", zh: "对手拥有优先权", where: GAME },
    { en: "Pass Priority", zh: "让过优先权", where: GAME },
    { en: "PRIORITY", zh: "优先权", where: GAME },
    { en: "Pass priority shortcuts", zh: "让过优先权快捷键", where: GAME },
    { en: "Pass priority until end of turn?", zh: "让过优先权直到回合结束？", where: GAME },
    { en: "Pass and lose mana", zh: "让过并失去未用法术力", where: GAME },
    { en: "Passing…", zh: "正在让过…", where: GAME },
    { en: "Auto-pass", zh: "自动让过", where: GAME },
    { en: "AUTO-PASS", zh: "自动让过", where: GAME },
    { en: "skip ahead", zh: "提前跳过", where: GAME },
    { en: "END OF TURN", zh: "回合结束前", where: GAME },
    { en: "End of turn", zh: "回合结束前", where: GAME },
    { en: "My next turn", zh: "我的下个回合", where: GAME },
    { en: "Next turn", zh: "下个回合", where: GAME },
    { en: "BEFORE MY TURN", zh: "我的回合前", where: GAME },
    { en: "Before my turn", zh: "我的回合前", where: GAME },
    { en: "ACTION / END STEP", zh: "行动 / 结束步骤", where: GAME },
    { en: "Action / end step", zh: "行动 / 结束步骤", where: GAME },
    { en: "This turn", zh: "本回合", where: GAME },
    { en: "Continuous", zh: "持续", where: GAME },
    { en: "HOLD", zh: "暂缓", where: GAME },
    { en: "MENU", zh: "菜单", where: GAME },
    { en: "Auto-yield", zh: "自动让过", where: GAME },
    { en: "Auto-yield options", zh: "自动让过选项", where: GAME },
    { en: "Auto-yields paused", zh: "自动让过已暂停", where: GAME },
    { en: "Auto-yielding", zh: "自动让过中", where: GAME },
    { en: "Disable auto-yields", zh: "停用自动让过", where: GAME },
    { en: "Pass", zh: "让过", where: GAME },
    { en: "Waiting on you", zh: "正在等待你操作", where: GAME },
    { en: "You have", zh: "你还有", where: '[data-testid="idle-timeout-banner"]' },
    { en: "to act", zh: "可以行动", where: '[data-testid="idle-timeout-banner"]' },
    { en: "to act.", zh: "可以行动。", where: '[data-testid="idle-timeout-banner"]' },
    { en: "to return", zh: "可以返回", where: '[data-testid="idle-timeout-banner"]' },
    { en: "to return.", zh: "可以返回。", where: '[data-testid="idle-timeout-banner"]' },
    { en: ".", zh: "。", where: '[data-testid="idle-timeout-banner"]' },
    { en: "Last call", zh: "最后提醒", where: '[data-testid="idle-timeout-banner"]' },
    { en: "You are away", zh: "你已离席", where: '[data-testid="idle-timeout-banner"]' },
    { en: "Stepped away", zh: "已离席", where: '[data-testid="idle-timeout-banner"]' },
    { en: "Still deciding", zh: "仍在决策", where: '[data-testid="idle-timeout-banner"]' },
    { en: "Are you still there?", zh: "你还在吗？", where: '[data-testid="idle-timeout-banner"]' },
    {
      en: "Come back before the timer ends or you forfeit the match.",
      zh: "请在计时结束前回来，否则你将因超时被判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "Act before the timer ends or you forfeit the match.",
      zh: "请在计时结束前行动，否则你将因超时被判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "If the timer ends, they forfeit the match.",
      zh: "若计时结束，该牌手将被判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "If the timer ends, they forfeit automatically.",
      zh: "若计时结束，该牌手将被自动判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "Take an action or you forfeit the match.",
      zh: "请采取行动，否则你将因超时被判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "Come back to the game or you forfeit the match.",
      zh: "请回到游戏，否则你将因超时被判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "That player has",
      zh: "该牌手还有",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "Your opponent has",
      zh: "你的对手还有",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "That player stepped away. They forfeit if the timer ends.",
      zh: "该牌手已离席。若计时结束，该牌手将被判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "Your opponent stepped away. They forfeit if the timer ends.",
      zh: "你的对手已离席。若计时结束，该牌手将被判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "Waiting for That player to act. They forfeit if the timer ends.",
      zh: "正在等待该牌手行动。若计时结束，该牌手将被判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "Waiting for Your opponent to act. They forfeit if the timer ends.",
      zh: "正在等待你的对手行动。若计时结束，该牌手将被判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "Act now or you forfeit the match.",
      zh: "请立即行动，否则你将因超时被判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "That player must act now or forfeit the match.",
      zh: "该牌手必须立即行动，否则将被判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      en: "Your opponent must act now or forfeit the match.",
      zh: "你的对手必须立即行动，否则将被判负。",
      where: '[data-testid="idle-timeout-banner"]'
    },
    { en: "ALPHA STRIKE", zh: "全体攻击" },
    { en: "ATTACKING", zh: "正在攻击" },
    { en: "attacking", zh: "正在攻击" },
    { en: "Opponent is deciding.", zh: "对手正在决策。" },
    { en: "Waiting", zh: "等待中", where: GAME },
    { en: "Your turn", zh: "你的回合", where: GAME },
    { en: "YOUR MOVE", zh: "轮到你行动", where: GAME },
    { en: "OPP TURN", zh: "对手回合", where: GAME },
    { en: "Opponent's turn", zh: "对手的回合", where: GAME },
    { en: "Opp turn", zh: "对手回合", where: GAME },
    { en: "Opponent", zh: "对手", where: GAME },
    { en: "You", zh: "你", where: GAME },
    { en: "Player", zh: "玩家", where: GAME },
    { en: "Turn", zh: "回合", where: GAME },
    { en: "cards in deck", zh: "张牌在牌库", where: GAME },
    { en: "cards in hand", zh: "张手牌", where: GAME },
    { en: "Your decision", zh: "你的决策", where: GAME },
    { en: "Decision", zh: "决策", where: GAME },
    { en: "Next decision", zh: "下一个决策", where: GAME },
    { en: "Previous decision", zh: "上一个决策", where: GAME },
    { en: "Pending actions", zh: "待处理动作", where: GAME },
    { en: "Answer the prompt", zh: "回应提示", where: GAME },
    { en: "Answering", zh: "回应中", where: GAME },
    { en: "· answering", zh: "·" },
    { en: "in the panel above the hand", zh: "请在上方面板回答" },
    { en: "in the window above", zh: "请在上方窗口中回答" },
    { en: "The players are sideboarding.", zh: "牌手们正在替换备牌。", where: GAME },
    { en: "Both players are sideboarding.", zh: "双方牌手正在替换备牌。", where: GAME },
    { en: "Waiting for", zh: "正在等待", where: GAME },
    { en: "Active turn.", zh: "当前是你的回合。", where: GAME },
    { en: "Cast or pass.", zh: "施放咒语或让过。", where: GAME },
    { en: "Combat begins.", zh: "战斗开始。", where: GAME },
    { en: "Declare attackers.", zh: "宣告攻击者。", where: GAME },
    { en: "Declare blockers.", zh: "宣告阻挡者。", where: GAME },
    { en: "Untap all permanents.", zh: "重置所有永久物。", where: GAME },
    { en: "Trigger upkeep effects.", zh: "触发维持异能。", where: GAME },
    { en: "Draw a card.", zh: "抓一张牌。", where: GAME },
    { en: "First-strike damage.", zh: "先攻伤害。", where: GAME },
    { en: "Combat damage.", zh: "战斗伤害。", where: GAME },
    { en: "Combat ends.", zh: "战斗结束。", where: GAME },
    { en: "End-of-turn triggers.", zh: "回合结束时的触发式异能。", where: GAME },
    { en: "Discard to hand size; damage wears off.", zh: "弃牌至手牌上限；伤害清除。", where: GAME },
    { en: "Mulligan", zh: "调度", where: GAME },
    { en: "MULLIGAN", zh: "调度", where: GAME },
    { en: "Opening Hand", zh: "起手牌", where: GAME },
    { en: "You are on the play", zh: "你先手", where: GAME },
    { en: "You are on the draw", zh: "你后手", where: GAME },
    { en: "Play first", zh: "先手", where: GAME },
    { en: "Draw first", zh: "后手", where: GAME },
    { en: "Keep", zh: "保留", where: GAME },
    { en: "Kept", zh: "已保留", where: GAME },
    { en: "On the play", zh: "先手", where: GAME },
    { en: "On the draw", zh: "后手", where: GAME },
    { en: "You are on the play", zh: "你先手", where: GAME },
    { en: "You are on the draw", zh: "你后手", where: GAME },
    { en: "Between games", zh: "对局之间", where: GAME },
    { en: "Sideboarding for game", zh: "正在调整备牌，准备下一局", where: GAME },
    // ── Game: actions and prompts ─────────────────────────────────────────────
    { en: "Attack", zh: "攻击", where: GAME },
    { en: "Attack target", zh: "攻击目标", where: GAME },
    { en: "Attackers", zh: "攻击者", where: GAME },
    { en: "Attack with all eligible creatures", zh: "所有可攻击生物一起攻击", where: GAME },
    { en: "Attack with none", zh: "不攻击", where: GAME },
    { en: "Block", zh: "阻挡", where: GAME },
    { en: "Blocks", zh: "阻挡", where: GAME },
    { en: "Blockers", zh: "阻挡者", where: GAME },
    { en: "Blocked", zh: "已被阻挡", where: GAME },
    { en: "Block declared", zh: "已宣告阻挡", where: GAME },
    { en: "Cast", zh: "施放", where: GAME },
    { en: "Castable", zh: "可施放", where: GAME },
    { en: "Castable only", zh: "仅可施放", where: GAME },
    { en: "Show castable cards only", zh: "仅显示可施放的牌", where: GAME },
    { en: "Tap", zh: "横置", where: GAME },
    { en: "Untap", zh: "重置", where: GAME },
    { en: "Pay", zh: "支付", where: GAME },
    { en: "Pay mana", zh: "支付法术力", where: GAME },
    { en: "Pay Mana", zh: "支付法术力", where: GAME },
    { en: "Pay 2 life", zh: "支付 2 点生命", where: GAME },
    { en: "Discard", zh: "弃牌", where: GAME },
    { en: "Sacrifice", zh: "牺牲", where: GAME },
    { en: "Destroy", zh: "消灭", where: GAME },
    { en: "Exile", zh: "放逐", where: GAME },
    { en: "Reveal", zh: "展示", where: GAME },
    { en: "Shuffle", zh: "洗牌", where: GAME },
    { en: "SHUFFLE", zh: "洗牌", where: GAME },
    { en: "Scry", zh: "占卜", where: GAME },
    { en: "Arrange cards for Scry", zh: "安排占卜牌序" },
    { en: "Arrange cards for Surveil", zh: "安排探查牌序" },
    { en: "Arrange Cards", zh: "安排牌张顺序" },
    { en: "to the bottom", zh: "到牌库底" },
    { en: "SCRY", zh: "占卜", where: GAME },
    { en: "Surveil", zh: "探查", where: GAME },
    { en: "SURVEIL", zh: "探查", where: GAME },
    { en: "Mill", zh: "磨牌", where: GAME },
    { en: "Cycle", zh: "循环", where: GAME },
    { en: "Storm", zh: "风暴", where: GAME },
    { en: "Damage", zh: "伤害", where: GAME },
    { en: "Lethal", zh: "致命", where: GAME },
    { en: "Life total", zh: "总生命", where: RESULT },
    { en: "Victory", zh: "胜利", where: RESULT },
    { en: "Defeat", zh: "失败", where: RESULT },
    { en: "Your attack", zh: "你的攻击", where: GAME },
    { en: "Your blocks", zh: "你的阻挡", where: GAME },
    { en: "Your move", zh: "轮到你行动", where: GAME },
    { en: "Your move", zh: "轮到你行动", where: '[data-testid="toast"]' },
    { en: "Seeing", zh: "正在查看", where: GAME },
    { en: "Show prompt", zh: "显示提示", where: GAME },
    { en: "Hide prompt", zh: "隐藏提示", where: GAME },
    { en: "Hold", zh: "暂缓", where: GAME },
    { en: "Skip", zh: "跳过" },
    { en: "Stop", zh: "停止", where: GAME },
    { en: "Add", zh: "添加", where: GAME },
    { en: "Remove", zh: "移除", where: GAME },
    { en: "Choose targets", zh: "选择目标", where: GAME },
    { en: "Choose cards", zh: "选择牌", where: GAME },
    { en: "Choose a pile", zh: "选择一叠", where: GAME },
    { en: "Choose a type", zh: "选择类别", where: GAME },
    { en: "Choose", zh: "选择", where: GAME },
    { en: "Name a card", zh: "指定一张牌的牌名", where: GAME },
    { en: "Name it", zh: "确认名称", where: GAME },
    { en: "Done", zh: "完成", where: GAME },
    { en: "Cancel", zh: "取消", where: GAME },
    { en: "Confirm", zh: "确认", where: GAME },
    { en: "Undo", zh: "撤销", where: GAME },
    { en: "UNDO", zh: "撤销", where: GAME },
    { en: "Undo:", zh: "撤销：", where: GAME },
    { en: "Done & remember", zh: "完成并记住" },
    { en: "Always Yes", zh: "总是同意", where: GAME },
    { en: "Always No", zh: "总是拒绝", where: GAME },
    { en: "YES", zh: "是", where: GAME },
    { en: "Accept", zh: "接受" },
    { en: "Decline", zh: "拒绝" },
    { en: "Cancel", zh: "取消" },
    { en: "Confirm", zh: "确认" },
    { en: "Done", zh: "完成" },
    { en: "Accept Rematch", zh: "接受再战" },
    { en: "Rematch", zh: "再战一场" },
    { en: "Cancel Request", zh: "取消请求" },
    { en: "Concede", zh: "认输" },
    { en: "Concede game", zh: "认输本局" },
    { en: "Concede game?", zh: "认输本局？" },
    { en: "Concede match", zh: "认输整场比赛" },
    { en: "Concede match?", zh: "认输整场比赛？" },
    { en: "Concede?", zh: "认输？" },
    { en: "Leave", zh: "离开" },
    { en: "Return to Lobby", zh: "返回房间" },
    { en: "Stop spectating", zh: "停止观战" },
    { en: "Spectating", zh: "观战中" },
    { en: "Open game log", zh: "打开对局日志" },
    { en: "Open the whole log", zh: "打开完整日志" },
    { en: "Close game log", zh: "关闭对局日志" },
    { en: "Game log", zh: "对局日志" },
    { en: "Game Log", zh: "对局日志" },
    { en: "Log", zh: "日志", where: GAME },
    { en: "Copy game log", zh: "复制对局日志" },
    { en: "Copy log", zh: "复制日志" },
    { en: "Copy as Markdown", zh: "复制为 Markdown" },
    { en: "Copy as text", zh: "复制为文本" },
    { en: "Copied!", zh: "已复制！" },
    { en: "Search game log", zh: "搜索对局日志" },
    { en: "Search log", zh: "搜索日志" },
    { en: "All matches", zh: "全部对局" },
    { en: "With replay", zh: "有回放" },
    { en: "Find a game", zh: "查找对局" },
    { en: "Open a replay file", zh: "打开回放文件" },
    { en: "Choose a file", zh: "选择文件" },
    { en: "Board menu", zh: "棋盘菜单", where: GAME },
    { en: "Area menu", zh: "区域菜单", where: GAME },
    { en: "More actions", zh: "更多操作", where: GAME },
    { en: "Whole log", zh: "完整日志" },
    { en: "No events yet", zh: "暂无事件" },
    { en: "No events yet", zh: "暂无事件", where: GAME },
    { en: "The battlefield is empty.", zh: "战场为空。", where: GAME },
    { en: "No matches", zh: "没有对局" },
    { en: "No result", zh: "无结果" },
    { en: "Match Record", zh: "对局记录" },
    { en: "Damage:", zh: "伤害：", where: GAME },
    { en: "Discarded:", zh: "已弃牌：", where: GAME },
    { en: "Revealed:", zh: "已展示：", where: GAME },
    { en: "Revealed", zh: "已展示", where: GAME },
    { en: "Library", zh: "牌库" },
    { en: "Close", zh: "关闭" },
    { en: "Open", zh: "打开" },
    { en: "Back", zh: "返回" },
    { en: "Next", zh: "下一步" },
    { en: "Previous", zh: "上一步" },
    { en: "Continue", zh: "继续" },
    { en: "Save", zh: "保存" },
    { en: "Delete", zh: "删除" },
    { en: "Edit", zh: "编辑" },
    { en: "Change", zh: "更改" },
    { en: "View", zh: "查看" },
    { en: "Copy", zh: "复制" },
    { en: "Apply", zh: "应用" },
    { en: "Clear", zh: "清除" },
    { en: "Clear all", zh: "全部清除" },
    { en: "Select all", zh: "全选" },
    { en: "Discard changes", zh: "放弃更改" },
    { en: "Discard unsaved changes?", zh: "放弃未保存的更改？" },
    { en: "loyalty:", zh: "忠诚：" },
    { en: "Yes", zh: "是" },
    { en: "No", zh: "否" },
    { en: "Save changes", zh: "保存更改" },
    { en: "Sort by", zh: "排序方式" },
    { en: "Filter", zh: "筛选" },
    { en: "Filters", zh: "筛选条件" },
    { en: "None", zh: "无" },
    { en: "Default", zh: "默认" },
    { en: "Custom", zh: "自定义" },
    { en: "Search cards by name or type", zh: "按牌名或类别搜索卡牌" },
    { en: "Search cards", zh: "搜索卡牌" },
    { en: "Search", zh: "搜索" },
    // ── Shared labels for generated interface text ────────────────────────────
    { en: "Name", zh: "名称" },
    { en: "Art", zh: "插画" },
    { en: "Type", zh: "类别" },
    { en: "Ability", zh: "异能" },
    { en: "Activated ability", zh: "起动式异能" },
    { en: "Activated Ability", zh: "起动式异能" },
    { en: "Triggered ability", zh: "触发式异能" },
    { en: "Triggered Ability", zh: "触发式异能" },
    { en: "Mana ability", zh: "法术力异能" },
    { en: "Mana Ability", zh: "法术力异能" },
    { en: "Replacement", zh: "替代性效应", where: "[data-stack-item-id], [data-ability-preview], .wr-game-root" },
    { en: "Replacement effect", zh: "替代性效应" },
    { en: "Mana", zh: "法术力" },
    { en: "Spell", zh: "咒语" },
    { en: "Spells", zh: "咒语" },
    { en: "Total mana value", zh: "总法术力值" },
    { en: "No ability text", zh: "无异能文本" },
    { en: "No card highlighted", zh: "未高亮任何牌" },
    { en: "No place further", zh: "无法再移动" },
    { en: "Close", zh: "关闭" },
    { en: "Show", zh: "显示" },
    { en: "Hide", zh: "隐藏" },
    { en: "Help", zh: "帮助" },
    { en: "About", zh: "关于" },
    { en: "Copy", zh: "复制" },
    { en: "Share", zh: "分享" },
    { en: "Install", zh: "安装" },
    { en: "Installed", zh: "已安装" },
    { en: "Add to Home Screen", zh: "添加到主屏幕" },
    { en: "How to install", zh: "安装方法" },
    { en: "Download", zh: "下载" },
    { en: "Upload", zh: "上传" },
    { en: "Name", zh: "名称" },
    // ── Supplemental labels found in live-page audits ─────────────────────────
    { en: "More", zh: "更多", where: ".es-nav-more" },
    { en: "More pages", zh: "更多页面" },
    { en: "Announcements", zh: "公告" },
    { en: "What's happening now", zh: "当前动态" },
    { en: "Play", zh: "对战", where: PLAY },
    { en: "other", zh: "其他" },
    { en: "Tick at least one format.", zh: "请至少选择一个赛制。" },
    { en: "Casual games only — ranked uses the ladder's clock.", zh: "仅限休闲对局；排位对局使用天梯计时。" },
    { en: "No constructed tables open.", zh: "当前没有开放的构筑牌桌。" },
    { en: "No tables open.", zh: "当前没有开放的牌桌。" },
    { en: "limited table not shown", zh: "张牌桌未显示" },
    { en: "limited tables not shown", zh: "张牌桌未显示" },
    // This paragraph is assembled from several adjacent text nodes. The word
    // "limited" here means "only some tables are shown", not the Limited format.
    { en: "limited", zh: "张牌桌未显示", where: ".es-play-hidden" },
    { en: "tables", zh: "", where: ".es-play-hidden" },
    { en: "table", zh: "", where: ".es-play-hidden" },
    { en: "not shown", zh: "", where: ".es-play-hidden" },
    { en: "Edited", zh: "已编辑" },
    { en: "Your decks", zh: "你的套牌" },
    { en: "Change cover art", zh: "更换封面插画" },
    { en: "View and sort: in folders, Last edited", zh: "查看与排序：文件夹中，最近编辑" },
    { en: "Add to", zh: "加入" },
    { en: "Stacks", zh: "牌堆" },
    { en: "by mana value", zh: "按法术力值" },
    { en: "creatures", zh: "生物" },
    { en: "spells", zh: "咒语" },
    { en: "lands", zh: "地" },
    { en: "Colour of its mana symbols", zh: "法术力符号的颜色" },
    { en: "Layout: Stacks", zh: "布局：牌堆" },
    { en: "Group: by mana value", zh: "分组：按法术力值" },
    // The site footer is split across several link text nodes. These fragments
    // keep the linked proper names intact while translating the surrounding copy.
    { en: "Endstep is unofficial Fan Content permitted under the", zh: "根据" },
    {
      en: ". Not approved, endorsed, or affiliated with Wizards. Magic: The Gathering and all related properties are © Wizards of the Coast LLC.",
      zh: "，Endstep 作为非官方粉丝内容发布。未获威世智认可、背书或关联。Magic: The Gathering 及其相关财产均为 © Wizards of the Coast LLC。"
    },
    { en: "Rules engine by", zh: "规则引擎由" },
    { en: ". Card data and images from", zh: "。卡牌数据和图片来自" },
    { en: ". Symbols, badge art, sounds and fonts:", zh: "。符号、徽章美术、声音和字体：" },
    // ── Settings help text and game-control descriptions ─────────────────────
    { en: "3 to 32 characters", zh: "3 至 32 个字符" },
    { en: "Not set.", zh: "未设置。" },
    { en: "Not linked. Link it to sign in with Discord.", zh: "未关联。关联后可使用 Discord 登录。" },
    { en: "Not linked. Link it to wear your supporter mark.", zh: "未关联。关联后可显示支持者徽章。" },
    { en: "You haven't blocked anyone.", zh: "你还没有屏蔽任何人。" },
    { en: "What Endstep keeps about you, and for how long.", zh: "Endstep 会保存你的哪些信息，以及保存多久。" },
    { en: "The rules for using Endstep.", zh: "使用 Endstep 的规则。" },
    { en: "A copy of your data", zh: "你的数据副本" },
    { en: "Ask through Report a problem.", zh: "请通过“报告问题”提出请求。" },
    { en: "Removes your account for good. Other players keep their match history with you.", zh: "永久删除你的账户。其他玩家仍会保留与你对局的记录。" },
    { en: "Blocked players", zh: "已屏蔽玩家" },
    { en: "Not installed", zh: "未安装" },
    { en: "Allowed", zh: "已允许" },
    { en: "Blocked", zh: "已阻止" },
    { en: "Unblock", zh: "取消屏蔽" },
    { en: "Off keeps your own music playing on a phone.", zh: "关闭时，手机上仍会播放你自己的音乐。" },
    { en: "Scales every level below.", zh: "统一调整下方所有音量级别。" },
    { en: "Clicks and menus.", zh: "点击和菜单音效。" },
    { en: "Casts, combat, triggers.", zh: "施放、战斗和触发式异能音效。" },
    { en: "Tables, drafts, deck building.", zh: "牌桌、轮抽和组牌音效。" },
    { en: "How quickly effects play in a game.", zh: "对局中特效的播放速度。" },
    { en: "Glows, trails and impacts in a game.", zh: "对局中的辉光、拖尾与冲击特效。" },
    { en: "The size of the words in the Decision Surface and the menus at a card.", zh: "决策面板与卡牌菜单中文字的大小。" },
    { en: "What each step of the horizontal phase tracker shows.", zh: "横向阶段条每一步显示的内容。" },
    { en: "On every card, in every zone.", zh: "所有区域中的每张卡牌。" },
    { en: "Reset animation speed", zh: "重置动画速度" },
    { en: "When a game needs your move, someone joins your table, or a game starts.", zh: "当对局需要你行动、有人加入你的牌桌，或对局开始时。" },
    { en: "Pop-ups on other tabs", zh: "其他标签页中的弹出通知" },
    { en: "Blocked in this browser's settings. Alerts still show inside Endstep.", zh: "已被浏览器设置阻止；Endstep 页面内仍会显示提醒。" },
    { en: "Install Endstep", zh: "安装 Endstep" },
    { en: "Use your browser's menu: Install, or Add to Home Screen.", zh: "使用浏览器菜单中的“安装”或“添加到主屏幕”。" },
    { en: "Action", zh: "操作" },
    { en: "Key", zh: "按键" },
    { en: "Priority & turn", zh: "优先权与回合" },
    { en: "Casting & prompts", zh: "施放与提示" },
    { en: "Cards & zones", zh: "卡牌与区域" },
    { en: "Does", zh: "作用" },
    { en: "Pass / Confirm", zh: "让过 / 确认" },
    {
      en: "The proceed key — passes priority, or confirms whatever the game is asking (blocks, damage, targets, selections).",
      zh: "推进键——让过优先权，或确认游戏当前询问的内容（阻挡、伤害、目标、选择等）。"
    },
    { en: "Pass until combat", zh: "让过直到战斗" },
    { en: "Auto-pass priority until your next combat. Can be pre-queued while waiting.", zh: "自动让过优先权，直到你的下一个战斗阶段。等待时也可以预先排队。" },
    { en: "Pass until end of turn", zh: "让过直到回合结束" },
    { en: "Auto-pass priority until the end of this turn.", zh: "自动让过优先权，直到本回合结束。" },
    { en: "Pass until my next turn", zh: "让过直到我的下个回合" },
    { en: "Auto-pass priority until the start of your next turn.", zh: "自动让过优先权，直到你的下个回合开始。" },
    { en: "Pass until before my turn", zh: "让过到我的回合前" },
    {
      en: "Auto-pass priority to the end step of the turn right before yours (the last window before your untap). Works in 2/3/4-player games.",
      zh: "自动让过优先权，直到你回合前那个回合的结束步骤（你重置前的最后一个窗口）。适用于 2/3/4 人对局。"
    },
    { en: "Pass until action or end step", zh: "让过直到有行动或结束步骤" },
    {
      en: "Auto-pass priority until an opponent casts a spell, activates or triggers an ability, attacks, or the nearest end step arrives, whichever comes first.",
      zh: "自动让过优先权，直到对手施放咒语、起动或触发异能、攻击，或最近的结束步骤到来，以先发生者为准。"
    },
    { en: "Undo", zh: "撤销" },
    { en: "Yield this turn", zh: "本回合让过" },
    { en: "Toggle auto-yield for the rest of the current turn.", zh: "切换本回合余下时间的自动让过。" },
    { en: "Yield continuously", zh: "持续让过" },
    { en: "Toggle continuous auto-yield until you cancel it.", zh: "切换持续自动让过，直到你取消。" },
    { en: "Yield to stack", zh: "对堆叠让过" },
    {
      en: "Pass priority repeatedly until the stack finishes resolving — stopping if an opponent adds to it, while your own triggers keep it going. Never skips a phase.",
      zh: "反复让过优先权，直到堆叠结算完毕；对手向堆叠中添加内容时停止，你自己的触发式异能使堆叠继续结算。绝不会跳过阶段。"
    },
    { en: "Alpha Strike", zh: "全员攻击" },
    {
      en: "Declare every eligible attacker while declaring attackers. With several things to attack and nobody attacking yet, it first asks which one; once someone attacks, it adds everyone else.",
      zh: "在宣告攻击者时，让所有符合条件的生物都进行攻击。若有多个可攻击对象且尚未有人攻击，会先询问攻击哪一个；一旦有人攻击，其余符合条件的生物也会加入。"
    },
    { en: "Clear attackers or blocks", zh: "清除攻击者或阻挡者" },
    { en: "Clear every attacker you have chosen while declaring attackers, or every block while declaring blockers.", zh: "在宣告攻击者时清除已选择的全部攻击者，或在宣告阻挡者时清除全部阻挡。" },
    { en: "Done (attack or blocks)", zh: "完成（攻击或阻挡）" },
    { en: "Auto-pay mana", zh: "自动支付法术力" },
    { en: "Let the engine pick a legal payment for the cost being paid.", zh: "让规则引擎为当前要支付的费用选择一种合法支付方式。" },
    { en: "Peek behind prompt", zh: "在提示后查看战场" },
    { en: "Collapse an open prompt window to peek at the battlefield; press again to restore.", zh: "收起已打开的提示窗口以查看战场；再次按下可恢复。" },
    { en: "Inspect hovered card", zh: "查看悬停卡牌" },
    { en: "Pin the card under the cursor to the detail panel (same as right-click).", zh: "将光标下的卡牌固定到详情面板（与右键单击相同）。" },
    { en: "Confirm (alias)", zh: "确认（别名）" },
    { en: "Same as your Pass / Confirm key — kept for form fields and habit.", zh: "与你的“让过 / 确认”键相同——为表单字段和操作习惯保留。" },
    { en: "Cancel / close", zh: "取消 / 关闭" },
    { en: "Universal dismiss — cancels prompts, closes menus and previews.", zh: "通用关闭——取消提示、关闭菜单和预览。" },
    { en: "Keyboard shortcuts", zh: "键盘快捷键" },
    { en: "Opens this cheat sheet of the keys the game listens for.", zh: "打开这份游戏所响应按键的速查表。" },
    { en: "SHIFT (+confirm)", zh: "SHIFT（+确认）" },
    { en: "OK & remember", zh: "确认并记住" },
    { en: "Pick listed option / hand card", zh: "选择列表选项 / 手牌" },
    { en: "Pick mana color", zh: "选择法术力颜色" },
    { en: "Mirrors the printed mana symbols.", zh: "对应牌面上印刷的法术力符号。" },
    { en: "Navigate / step values", zh: "导航 / 调整数值" },
    { en: "Native keyboard navigation.", zh: "使用原生键盘导航。" },
    { en: "Move focus", zh: "移动焦点" },
    { en: "Native keyboard navigation (WCAG).", zh: "原生键盘导航（符合 WCAG）。" },
    { en: "CTRL (hold)", zh: "CTRL（按住）" },
    { en: "Retain priority on cast", zh: "施放时保留优先权" },
    { en: "Modifier semantics — held, not pressed.", zh: "修饰键语义——按住，而不是按下。" },
    { en: "Toggle hold priority", zh: "切换保持优先权" },
    { en: "Modifier semantics.", zh: "修饰键语义。" },
    { en: "Assign damage", zh: "分配伤害" },
    { en: "Drag to move · Home puts it back", zh: "拖动以移动 · 按 Home 复位" },
    {
      en: "Move this panel (arrow keys; Home puts it back over the hand)",
      zh: "移动此面板（方向键；按 Home 将其放回手牌上方）"
    },
    {
      en: "Resize this panel (arrow keys; Home gives back its size)",
      zh: "调整此面板大小（方向键；按 Home 恢复原大小）"
    },
    { en: "Assign lethal", zh: "分配致命伤害" },
    { en: "Put all that is left here", zh: "将剩余伤害全部分配到这里" },
    { en: "after blockers", zh: "阻挡者之后", where: '[data-testid="damage-panel"]' },
    { en: "left of", zh: "/", where: '[data-testid="damage-panel"]' },
    { en: "of", zh: "/", where: '[data-testid="damage-pool"]' },
    { en: "Reset damage assignment", zh: "重置伤害分配" },
    { en: "Confirm damage assignment", zh: "确认伤害分配" },
    { en: "Scoped to the damage-assignment panel (Space or Enter confirms the split).", zh: "仅在伤害分配面板中生效（空格或 Enter 确认分配）。" },
    { en: "Confirm or pass (legacy)", zh: "确认或让过（旧版）" },
    { en: "Forge desktop muscle-memory alias.", zh: "Forge 桌面版的习惯键位别名。" },
    { en: "Ask before ending combat with no attackers when some could attack.", zh: "当有生物能攻击、你却要以未攻击状态结束战斗时，先进行确认。" },
    { en: "When several cards go to your graveyard at once. Holding priority always asks.", zh: "多张牌同时进入你的坟墓场时询问。保持优先权时总会询问。" },
    {
      en: "Show revealed cards over the board for this many seconds. 0 turns it off; the log keeps every reveal.",
      zh: "在战场上显示已展示卡牌的持续时间（秒）。设为 0 则关闭；对局日志仍会保留每次展示。"
    },
    {
      en: "The game stops and gives you priority in these steps. Your choices apply to every match and can still be changed in game.",
      zh: "游戏会在这些步骤停下并给予你优先权。你的选择适用于每场对局，也可以在局内更改。"
    },
    { en: "Step", zh: "步骤" },
    // Phase-name fallbacks for settings tables and non-game summaries.
    { en: "Untap", zh: "重置" },
    { en: "Upkeep", zh: "维持" },
    { en: "Main 1", zh: "主阶段一" },
    { en: "Begin Combat", zh: "战斗开始" },
    { en: "Attackers", zh: "宣告攻击者" },
    { en: "Blockers", zh: "宣告阻挡者" },
    { en: "1st Strike", zh: "先攻伤害" },
    { en: "Damage", zh: "伤害" },
    { en: "End Combat", zh: "战斗结束" },
    { en: "Main 2", zh: "主阶段二" },
    { en: "End Step", zh: "结束步骤" },
    { en: "Cleanup", zh: "清除步骤" },
    { en: "Combat", zh: "战斗" },
    { en: "Your turn", zh: "你的回合" },
    { en: "Opponent's turn", zh: "对手的回合" },
    { en: "Draw", zh: "抓牌", where: SETTINGS },
    // ── In-game labels and accessibility text ─────────────────────────────────
    { en: "Menu", zh: "菜单" },
    { en: "combat", zh: "战斗" },
    { en: "main", zh: "主阶段" },
    { en: "ending", zh: "结束阶段" },
    { en: "Drag to resize · double-click to reset", zh: "拖动调整大小 · 双击重置" },
    { en: "Drag to resize · double-tap to reset", zh: "拖动调整大小 · 双击重置" },
    { en: "Drag to resize hand cards", zh: "拖动调整手牌大小" },
    { en: "Phase tracker", zh: "阶段栏" },
    { en: "Resize battlefield split", zh: "调整战场分隔线" },
    { en: "Resize the opponent's plate and the log feed", zh: "调整对手信息栏与对局日志的宽度" },
    { en: "Resize the log feed and the decision surface", zh: "调整对局日志与决策面板的宽度" },
    { en: "Resize the decision surface and the auto-pass shortcuts", zh: "调整决策面板与自动让过快捷栏的宽度" },
    { en: "Resize the auto-pass shortcuts and your plate", zh: "调整自动让过快捷栏与你的信息栏的宽度" },
    { en: "Resize the column with the opponent's plate and the column with the board", zh: "调整对手信息栏所在列与战场所在列的宽度" },
    { en: "Resize the column with the board and the column with the phase tracker", zh: "调整战场所在列与阶段栏所在列的宽度" },
    { en: "Resize the phase tracker and the match controls", zh: "调整阶段栏与对局控制栏的宽度" },
    {
      en: "Menu — card size, decklist, settings, concede. Esc opens it, or right-click the board.",
      zh: "菜单——卡牌大小、牌表、设置、认输。按 Esc 或右键单击战场可打开。"
    },
    {
      en: "Hold priority — click or press Ctrl+Shift to keep priority after you cast, pause auto-yields and order every graveyard batch",
      zh: "保持优先权——点击或按 Ctrl+Shift，在施放后保留优先权、暂停自动让过，并对每一批进入坟墓场的牌进行排序。"
    },
    { en: "drag", zh: "拖动" },
    { en: "COMMAND", zh: "统帅区" },
    { en: "GRAVEYARD", zh: "坟墓场" },
    // ── Live-page audit: loading, status and shared dialogs ────────────────────
    { en: "Loading tables…", zh: "正在加载牌桌…" },
    { en: "Couldn't load the tables.", zh: "无法加载牌桌。" },
    { en: "Loading the table…", zh: "正在加载牌桌…" },
    { en: "Loading the ladder…", zh: "正在加载天梯…" },
    { en: "Loading the ladders", zh: "正在加载天梯…" },
    { en: "The ladders couldn't be read.", zh: "无法读取天梯列表。" },
    { en: "Loading the standings…", zh: "正在加载排名…" },
    { en: "Loading the results…", zh: "正在加载成绩…" },
    { en: "Loading your matches…", zh: "正在加载你的对局…" },
    { en: "Loading your replays…", zh: "正在加载你的回放…" },
    { en: "Reading the tournament list…", zh: "正在读取比赛列表…" },
    { en: "Reading formats…", zh: "正在读取赛制…" },
    { en: "Reading the event…", zh: "正在读取赛事…" },
    { en: "Opening practice table…", zh: "正在打开练习牌桌…" },
    { en: "Settings preview", zh: "设置预览" },
    { en: "Try your settings", zh: "试用你的设置" },
    {
      en: "A practice table: nothing here is a game. Every change is saved as you make it.",
      zh: "这是练习牌桌，不是真正的对局。每项更改都会立即保存。"
    },
    { en: "A question", zh: "问题" },
    { en: "Get notified", zh: "接收通知" },
    {
      en: "Know when a player joins your table or your game starts — even on another tab.",
      zh: "有玩家加入你的牌桌或对局开始时收到通知，即使你在其他标签页。"
    },
    { en: "Enable", zh: "开启" },
    { en: "Not now", zh: "暂不" },
    { en: "Enable notifications", zh: "启用通知" },
    { en: "Hide", zh: "隐藏", where: ".es-sp" },
    { en: "Show", zh: "显示", where: ".es-sp" },
    { en: "Go Home", zh: "返回首页" },
    { en: "Go to the home page", zh: "前往首页" },
    { en: "Reload", zh: "重新加载" },
    { en: "Clearing…", zh: "正在清除…" },
    { en: "Clear and reload", zh: "清除并重新加载" },
    { en: "optional", zh: "可选" },
    { en: "Write", zh: "编写" },
    { en: "Preview", zh: "预览" },
    { en: "Nothing to preview.", zh: "没有可预览的内容。" },
    { en: "Search emoji", zh: "搜索表情符号" },
    { en: "No emoji match.", zh: "没有匹配的表情符号。" },
    { en: "Emoji", zh: "表情符号" },
    // ── Live-page audit: leaderboards ──────────────────────────────────────────
    { en: "Previous page", zh: "上一页" },
    { en: "Next page", zh: "下一页" },
    { en: "First page", zh: "首页" },
    { en: "Last page", zh: "末页" },
    { en: "a page", zh: "每页" },
    { en: "Find a player or a rank", zh: "查找玩家或名次" },
    { en: "Go to rank", zh: "跳转到名次" },
    { en: "Clear search", zh: "清除搜索" },
    { en: "Ladder pages", zh: "天梯分页" },
    { en: "Jump to me", zh: "跳到我" },
    { en: "Play ranked", zh: "参与排位对局" },
    { en: "The top three", zh: "前三名" },
    { en: "Unplaced", zh: "未上榜" },
    { en: "Your standing", zh: "你的排名" },
    { en: "Your rank", zh: "你的名次" },
    { en: "You: provisional", zh: "你：暂定" },
    { en: "You: unranked", zh: "你：未上榜" },
    { en: "No ranked ladders are open right now. When a season starts, its formats appear here.", zh: "目前没有开放的天梯。赛季开始时，对应赛制会显示在这里。" },
    { en: "Ranked score", zh: "排位分" },
    { en: "Record · win rate", zh: "战绩 · 胜率" },
    { en: "Nobody has placed on this ladder yet. Ten rated matches against five different opponents with match history write the first name onto it.", zh: "还没有人登上这座天梯。与至少五名不同对手完成十场计分对局并留下对局记录后，第一名玩家才会出现。" },
    { en: "The ladder couldn't be read.", zh: "无法读取天梯。" },
    { en: "Season", zh: "赛季", where: ".es-lb" },
    { en: "Rank", zh: "名次", where: [".es-lb", ".es-pf"] },
    { en: "Record", zh: "战绩", where: [".es-lb", ".es-pf"] },
    { en: "Provisional", zh: "暂定", where: [".es-lb", ".es-pf"] },
    { en: "Your", zh: "你的", where: ".es-lb-you-h" },
    { en: "standing", zh: "排名", where: ".es-lb-you-h" },
    { en: "to", zh: "至", where: ".es-lb" },
    { en: "final", zh: "已结束", where: ".es-lb" },
    { en: "score", zh: "分", where: ".es-lb" },
    { en: "ranked", zh: "人排位", where: ".es-lb-meta" },
    { en: "over", zh: "共", where: ".es-lb" },
    { en: "rated matches", zh: "场计分对局", where: ".es-lb" },
    { en: "W", zh: "胜", where: [".es-lb", ".es-pf"] },
    { en: "L", zh: "负", where: [".es-lb", ".es-pf"] },
    { en: "D", zh: "平", where: [".es-lb", ".es-pf"] },
    { en: "wins", zh: "胜", where: ".es-lb" },
    { en: "losses", zh: "负", where: ".es-lb" },
    { en: "draws", zh: "平", where: ".es-lb" },
    // ── Live-page audit: tournaments, tournaments list ────────────────────────
    { en: "My events", zh: "我的赛事" },
    { en: "Page unavailable", zh: "页面不可用" },
    { en: "This page is unavailable.", zh: "此页面不可用。" },
    { en: "No tournaments yet.", zh: "暂无赛事。" },
    { en: "Your events", zh: "你的赛事" },
    { en: "Your events not started yet", zh: "你尚未开始的赛事" },
    { en: "In progress", zh: "进行中" },
    { en: "Finished", zh: "已结束" },
    { en: "Find a finished event", zh: "查找已结束的赛事" },
    { en: "Search finished events", zh: "搜索已结束的赛事" },
    { en: "Event or organizer", zh: "赛事或主办方" },
    { en: "Whose events", zh: "赛事范围" },
    { en: "Mine", zh: "我的" },
    { en: ": events you played in, ran or judged", zh: "：你参加过、主办或执裁的赛事" },
    { en: "Events you played in, ran or judged", zh: "你参加过、主办或执裁的赛事" },
    { en: "No finished events match.", zh: "没有匹配的已结束赛事。" },
    { en: "None of your events has finished yet.", zh: "你的赛事都尚未结束。" },
    { en: "No events ended yet.", zh: "暂无已结束的赛事。" },
    { en: "Show more", zh: "显示更多" },
    { en: "Any time", zh: "任意时间" },
    { en: "This month", zh: "本月" },
    { en: "Ended", zh: "已结束" },
    { en: "Order", zh: "排序" },
    { en: "Order and format of open events", zh: "开放赛事的排序与赛制" },
    { en: "Show all", zh: "显示全部" },
    { en: "Paused", zh: "已暂停" },
    { en: "Deck building", zh: "构筑阶段" },
    { en: "until", zh: "截止", where: [".tn-cards", ".tn-list", ".tn-pr", ".tn-ev"] },
    { en: "Not open yet", zh: "尚未开放" },
    { en: "No cap", zh: "不限人数" },
    { en: "places taken", zh: "名额已占" },
    { en: "series", zh: "系列赛", tight: true, where: [".tn-cards", ".tn-list", ".tn-ev"] },
    { en: "by", zh: "主办：", tight: true, where: [".tn-cards", ".tn-list", ".tn-ev"] },
    { en: "Cancelled", zh: "已取消" },
    { en: "Won by", zh: "冠军：" },
    { en: "Start not set", zh: "开始时间未定" },
    { en: "Players:", zh: "参赛人数：" },
    { en: "Joining…", zh: "正在加入…" },
    { en: "today", zh: "今天" },
    { en: "Tomorrow", zh: "明天" },
    { en: "Full", zh: "已满", where: [".tn-cards", ".tn-list"] },
    { en: "Player", zh: "玩家", where: ".es-lb" },
    { en: "Players", zh: "玩家", where: [".tn-cards", ".tn-list", ".tn-ev"] },
    { en: "Winner", zh: "冠军", where: ".tn-list" },
    { en: "Your result", zh: "你的成绩", where: ".tn-list" },
    { en: "players", zh: "名玩家", where: [".tn-cards", ".tn-list", ".tn-ev"] },
    { en: "player", zh: "玩家", where: [".tn-cards", ".tn-list", ".tn-ev"] },
    { en: "There is no ranked ladder for", zh: "没有排位天梯：" },
    { en: "See the ladders", zh: "查看天梯" },
    { en: "Joined", zh: "加入于", where: ".es-pf" },
    { en: "just now", zh: "刚刚", where: ".es-pf" },
    { en: "No ranked matches yet. Your record appears after your first rated match.", zh: "尚无排位对局。完成首场计分对局后会显示战绩。" },
    // ── Live-page audit: creating and editing an event ────────────────────────
    { en: "Players see it once you open registration.", zh: "开放报名后，玩家即可看到。" },
    { en: "On this page", zh: "本页内容", where: ".tn-fm" },
    { en: "Event", zh: "赛事" },
    { en: "When", zh: "时间", where: ".tn-fm" },
    { en: "Matches", zh: "对局", where: ".tn-fm" },
    { en: "Structure", zh: "赛制结构", where: ".tn-fm" },
    { en: "Running the rounds", zh: "轮次运行", where: ".tn-fm" },
    { en: "Who can enter", zh: "参赛资格", where: ".tn-fm" },
    { en: "Decklists", zh: "牌表", where: ".tn-fm" },
    { en: "Visibility", zh: "可见性", where: ".tn-fm" },
    { en: "Public", zh: "公开", where: [".tn-fm", ".es-tbl"] },
    { en: "Unlisted", zh: "不公开列出", where: ".tn-fm" },
    { en: "Private", zh: "私密", where: [".tn-fm", ".es-tbl"] },
    { en: "Cover", zh: "封面", where: ".tn-fm" },
    { en: "Format's art", zh: "赛制插画", where: ".tn-fm" },
    { en: "A card", zh: "指定卡牌", where: ".tn-fm" },
    { en: "The picture on the event's card in the list", zh: "赛事列表中赛事卡片显示的图片", where: ".tn-fm" },
    { en: "Description", zh: "描述", where: ".tn-fm" },
    { en: "Line breaks and web links are kept.", zh: "保留换行与网页链接。", where: ".tn-fm" },
    { en: "Rules", zh: "规则", where: ".tn-fm" },
    { en: "Prizes", zh: "奖励", where: ".tn-fm" },
    { en: "Series", zh: "系列赛", where: ".tn-fm" },
    { en: "Events with the same series name share a leaderboard.", zh: "系列赛名称相同的赛事共用一个排行榜。", where: ".tn-fm" },
    { en: "Starts", zh: "开始", where: ".tn-fm" },
    { en: "Starts on its own if enough players are ready", zh: "准备好的人数足够时自动开始", where: ".tn-fm" },
    { en: "Sign-ups open", zh: "开放报名", where: ".tn-fm" },
    { en: "Empty: you open them yourself", zh: "留空：由你手动开放报名", where: ".tn-fm" },
    { en: "Later", zh: "稍后", where: ".tn-fm" },
    { en: "Best of three, sideboarding between games", zh: "BO3，两局之间可替换备牌", where: ".tn-fm" },
    { en: "Clock, each player", zh: "每位牌手的计时", where: ".tn-fm" },
    { en: "A match can run as long as it takes", zh: "一场对局可以不限时长", where: ".tn-fm" },
    { en: "No clock", zh: "不计时", where: ".tn-fm" },
    { en: "One bank for the whole match", zh: "整场比赛共用一个时间池", where: ".tn-fm" },
    { en: "Seat grace", zh: "入座宽限", where: ".tn-fm" },
    { en: "Then an empty seat is a no-show", zh: "超过宽限仍未入座即判缺席", where: ".tn-fm" },
    { en: "No automatic no-shows", zh: "不自动判断缺席", where: ".tn-fm" },
    { en: "Unlimited", zh: "不限", where: ".tn-fm" },
    { en: "Longest a round runs", zh: "单轮最长时间", where: ".tn-fm" },
    { en: "No maximum", zh: "不设上限", where: ".tn-fm" },
    { en: "Unlimited grace: no automatic no-shows, so a round waits for every table", zh: "宽限不限：不会自动判缺席，因此本轮会等待所有牌桌结束", where: ".tn-fm" },
    { en: "Without a clock a match can run indefinitely, so a round waits for every table", zh: "不计时则对局可无限进行，因此本轮会等待所有牌桌结束", where: ".tn-fm" },
    { en: "Enter valid times above", zh: "请在上方填写有效时间", where: ".tn-fm" },
    { en: "Pairing", zh: "配对方式", where: ".tn-fm" },
    { en: "Swiss", zh: "瑞士轮", where: ".tn-fm" },
    { en: "Single elimination", zh: "单败淘汰" },
    { en: "Round robin", zh: "循环赛" },
    { en: "Swiss rounds, then an optional top cut.", zh: "先进行瑞士轮，之后可选择淘汰赛。", where: ".tn-fm" },
    { en: "Expected players", zh: "预计玩家人数", where: ".tn-fm" },
    { en: "Sets the suggested rounds and cut", zh: "用于给出建议轮数与淘汰赛人数", where: ".tn-fm" },
    { en: "Sign-ups close when full", zh: "满员后关闭报名", where: ".tn-fm" },
    { en: "Swiss rounds", zh: "瑞士轮轮数", where: ".tn-fm" },
    { en: "Sized to the players ready at the start", zh: "根据开局时准备好的玩家人数决定", where: ".tn-fm" },
    { en: "Top cut", zh: "淘汰赛", where: ".tn-fm" },
    { en: "No cut", zh: "无淘汰赛", where: ".tn-fm" },
    { en: "Suggested for 8 players", zh: "8 人时建议", where: ".tn-fm" },
    { en: "Seeding", zh: "种子排位", where: ".tn-fm" },
    { en: "Standings", zh: "排名", where: ".tn-fm" },
    { en: "Set by the standings", zh: "按排名决定", where: ".tn-fm" },
    { en: "Random", zh: "随机", where: ".tn-fm" },
    { en: "By rating", zh: "按评分", where: ".tn-fm" },
    { en: "Top-cut matches", zh: "淘汰赛对局", where: ".tn-fm" },
    { en: "Top-cut clock", zh: "淘汰赛计时", where: ".tn-fm" },
    { en: "Fewest players to start", zh: "最少开局人数", where: ".tn-fm" },
    { en: "Next round", zh: "下一轮", where: ".tn-fm" },
    { en: "After my review", zh: "经我审核后", where: ".tn-fm" },
    { en: "Pairs when every table is done", zh: "所有牌桌结束后配对", where: ".tn-fm" },
    { en: "Intentional draws", zh: "约和", where: ".tn-fm" },
    { en: "Late entry", zh: "中途加入", where: ".tn-fm" },
    { en: "Check-in", zh: "签到", where: ".tn-fm" },
    { en: "Drop after no-shows", zh: "缺席达次数后移除", where: ".tn-fm" },
    { en: "in a row", zh: "连续", where: ".tn-fm" },
    { en: "A dropped player keeps their results", zh: "被移除的玩家保留战绩", where: ".tn-fm" },
    { en: "Drop a disconnected player", zh: "移除断线玩家", where: ".tn-fm" },
    { en: "When reconnect grace runs out", zh: "重连宽限期结束时", where: ".tn-fm" },
    { en: "Entry code", zh: "入场码", where: ".tn-fm" },
    { en: "Required", zh: "必需", where: ".tn-fm" },
    { en: "Friends only", zh: "仅好友", where: ".tn-fm" },
    { en: "Anyone can join", zh: "任何人可加入", where: ".tn-fm" },
    { en: "Anyone who passes the gates", zh: "通过所有条件者可加入", where: ".tn-fm" },
    { en: "Minimum rating", zh: "最低评分", where: ".tn-fm" },
    { en: "Minimum rated matches", zh: "最少计分对局数", where: ".tn-fm" },
    { en: "Who reads decklists", zh: "谁可查看牌表", where: ".tn-fm" },
    { en: "Closed", zh: "不公开", where: ".tn-fm" },
    { en: "Shown when the event ends", zh: "赛事结束时显示", where: ".tn-fm" },
    { en: "Players read every list once it starts", zh: "赛事开始后所有牌表公开", where: ".tn-fm" },
    { en: "Only you and your staff", zh: "仅你和工作人员可见", where: ".tn-fm" },
    { en: "Only the cut's lists, when it ends (the top 8 with no cut, or in single elimination)", zh: "赛事结束时仅公开淘汰赛牌表（无淘汰赛时的前 8 名，或单败淘汰赛）", where: ".tn-fm" },
    { en: "Your card", zh: "你的卡牌", where: ".tn-fm" },
    { en: "Choose a card", zh: "选择卡牌", where: ".tn-fm" },
    { en: "Change card", zh: "更换卡牌", where: ".tn-fm" },
    { en: "Choose a format", zh: "选择赛制", where: ".tn-fm" },
    { en: "Loading page…", zh: "正在加载页面…" },
    { en: "Edit event", zh: "编辑赛事" },
    { en: "Settings copied from", zh: "设置复制自" },
    { en: "Settings are locked", zh: "设置已锁定" },
    { en: "This event is under way, so its settings can no longer be edited.", zh: "赛事已开始，因此无法再修改设置。" },
    { en: "Create tournament", zh: "创建赛事" },
    { en: "Name", zh: "名称", where: ".tn-fm" },
    { en: "Format", zh: "赛制", where: ".tn-fm" },
    { en: "One game", zh: "BO1", where: ".tn-fm" },
    { en: "Best of three", zh: "BO3", where: ".tn-fm" },
    { en: "Yes", zh: "是", where: ".tn-fm" },
    { en: "No", zh: "否", where: ".tn-fm" },
    { en: "players", zh: "名玩家", where: ".tn-fm" },
    { en: "Minutes", zh: "分钟", where: ".tn-fm" },
    { en: "player", zh: "玩家", where: ".tn-fm" },
    // ── Live-page audit: match history and replays ─────────────────────────────
    { en: "Loading your replays…", zh: "正在加载你的回放…" },
    { en: "Replays aren't available yet.", zh: "回放功能尚未开放。" },
    { en: "Replays couldn't be loaded.", zh: "无法加载回放。" },
    { en: "Your matches couldn't be read just now.", zh: "暂时无法读取你的对局。" },
    { en: "Your replays couldn't be read just now.", zh: "暂时无法读取你的回放。" },
    { en: "More couldn't be read. Try Show more again.", zh: "还有内容无法读取，请再次点击“显示更多”。" },
    { en: "No replays yet. Your next game is recorded here.", zh: "尚无回放。下一场对局会录制并显示在这里。" },
    { en: "No matches yet. Your results appear here once the first one ends.", zh: "尚无对局。首场对局结束后，结果会显示在这里。" },
    { en: "Find a game", zh: "寻找对局" },
    { en: "Drop an .esreplay file here, or", zh: "将 .esreplay 文件拖到此处，或" },
    { en: "It opens in your browser and is never uploaded.", zh: "文件会在浏览器中打开，绝不会上传。" },
    { en: "Drop the file to open the replay", zh: "松开文件以打开回放" },
    { en: "Replays of your last 15 games from the past 14 days (a best-of-three is two or three games).", zh: "保留你过去 14 天内最近 15 场对局的回放（三局两胜按两到三场计算）。" },
    { en: "Supporters keep 100 to 1,000 games, with no time limit.", zh: "支持者可保留 100 至 1,000 场对局，且无时间限制。" },
    { en: "Replays weren't available yet.", zh: "回放功能尚未开放。" },
    { en: "Unfinished", zh: "未完成" },
    { en: "Delete replay", zh: "删除回放" },
    { en: "Watch", zh: "观看" },
    { en: "Watching", zh: "正在观看" },
    { en: "Your supporter allowance has ended.", zh: "你的支持者回放额度已结束。" },
    { en: "Supporters keep", zh: "支持者可保留", where: ".es-hs" },
    { en: "games, with no time limit.", zh: "场对局，且无时间限制。", where: ".es-hs" },
    { en: "games kept", zh: "场对局已保留", where: ".es-hs" },
    { en: "games kept ·", zh: "场对局已保留 ·", where: ".es-hs" },
    { en: "after", zh: "之后", where: ".es-hs" },
    { en: "to", zh: "至", where: ".es-hs-quota-s" },
    { en: "of", zh: "/", where: ".es-hs-used" },
    { en: "Back to replays", zh: "返回回放列表" },
    { en: "Replay not found", zh: "未找到回放" },
    { en: "Couldn't load the replay", zh: "无法加载回放" },
    { en: "This replay can't be opened", zh: "无法打开此回放" },
    { en: "This replay is too large to open", zh: "此回放过大，无法打开" },
    { en: "This replay needs a newer version of Endstep", zh: "此回放需要较新版本的 Endstep" },
    { en: "This replay has nothing to show", zh: "此回放没有可显示的内容" },
    { en: "Open the file again", zh: "重新打开文件" },
    { en: "Choose file", zh: "选择文件" },
    { en: "Not recorded", zh: "未记录" },
    { en: "Replay position", zh: "回放进度" },
    { en: "Decisions", zh: "决策" },
    { en: "Download replay file", zh: "下载回放文件" },
    { en: "Leave replay", zh: "离开回放" },
    { en: "Leave the replay", zh: "离开回放" },
    { en: "Replay controls", zh: "回放控制" },
    { en: "Previous frame", zh: "上一帧" },
    { en: "Pause", zh: "暂停" },
    { en: "Next frame", zh: "下一帧" },
    { en: "Playback speed", zh: "播放速度" },
    { en: "About this recording", zh: "关于此录像" },
    { en: "Show passes", zh: "显示让过" },
    { en: "No decisions were recorded.", zh: "未记录任何决策。" },
    { en: "Undone", zh: "已撤销" },
    { en: "Priority · Passed", zh: "优先权 · 已让过" },
    { en: "Games", zh: "对局" },
    { en: "Final turn", zh: "最终回合" },
    { en: "Recorded", zh: "已记录" },
    { en: "Watch again", zh: "再次观看" },
    // ── Live-page audit: profiles, badges and achievements ─────────────────────
    { en: "Edit profile", zh: "编辑资料" },
    { en: "Last seen", zh: "上次在线" },
    { en: "Pin a badge", zh: "固定徽章" },
    { en: "Earn a badge to pin it here", zh: "获得徽章后可在此固定" },
    { en: "Pinned badges", zh: "已固定徽章" },
    { en: "Unpin", zh: "取消固定" },
    { en: "Earned", zh: "已获得" },
    { en: "Pin to your profile", zh: "固定到个人资料" },
    { en: "Stop wearing beside your name", zh: "不再显示在名字旁" },
    { en: "Wear beside your name", zh: "显示在名字旁" },
    { en: "Badges", zh: "徽章" },
    { en: "Earned badges", zh: "已获得徽章" },
    { en: "Pinned", zh: "已固定" },
    { en: "From events and seasons", zh: "来自赛事与赛季" },
    { en: "Given for a finish, not counted.", zh: "因取得成绩而授予，不计入计数。" },
    { en: "No longer awarded.", zh: "已停止发放。" },
    { en: "Which matches count", zh: "哪些对局计入" },
    { en: "Only counted matches are measured, as set out under “Which matches count”.", zh: "只统计符合“哪些对局计入”条件的对局。" },
    { en: "Founding Patron is open until", zh: "创始赞助人开放至" },
    { en: "Your supporter mark", zh: "你的支持者标记" },
    { en: "Beside your name", zh: "显示在名字旁" },
    { en: "This profile couldn't be read just now.", zh: "暂时无法读取此个人资料。" },
    { en: "No such player", zh: "找不到该玩家" },
    { en: "Back to Play", zh: "返回对战" },
    { en: "Administrator", zh: "管理员" },
    { en: "Report…", zh: "举报…" },
    { en: "Remove friend", zh: "移除好友" },
    { en: "Accept friend request", zh: "接受好友请求" },
    { en: "Message", zh: "发消息" },
    { en: "Rated matches", zh: "计分对局" },
    { en: "Win streak", zh: "连胜" },
    { en: "Record · win rate", zh: "战绩 · 胜率" },
    { en: "best", zh: "最高" },
    { en: "Loading the standings…", zh: "正在加载排名…" },
    { en: "The standings couldn't be read just now. The record above is unaffected.", zh: "暂时无法读取排名，但不影响上方战绩。" },
    { en: "No rated matches this season. Ten rated matches against five different opponents with match history place you on a ladder, and a rated match every 30 days keeps you there.", zh: "本赛季尚无计分对局。与至少五名不同对手完成十场计分对局并留下对局记录即可登上天梯；每 30 天进行一场计分对局即可留在天梯上。" },
    { en: "This player hasn't played a rated match this season.", zh: "此玩家本赛季尚未进行计分对局。" },
    { en: "Unranked", zh: "未上榜" },
    { en: "on the ladder", zh: "在天梯上" },
    { en: "this season", zh: "本赛季" },
    { en: "Peak", zh: "最高" },
    { en: "Recent matches", zh: "最近对局" },
    { en: "Your recent matches couldn't be read just now.", zh: "暂时无法读取你的最近对局。" },
    { en: "Tournament results", zh: "赛事成绩" },
    { en: "Loading the results…", zh: "正在加载成绩…" },
    { en: "Tournament results couldn't be read just now.", zh: "暂时无法读取赛事成绩。" },
    { en: "Your finishes appear here once you complete a tournament.", zh: "完成赛事后，你的最终成绩会显示在这里。" },
    { en: "This player hasn't finished a tournament yet.", zh: "此玩家尚未完成任何赛事。" },
    { en: "Your badges couldn't be read just now. The record above is unaffected.", zh: "暂时无法读取你的徽章，但不影响上方战绩。" },
    { en: "No rated matches yet. Your record appears after your first rated match.", zh: "尚无计分对局。完成首场计分对局后会显示战绩。" },
    // ── Live-page audit: tables, seats, bots and table talk ───────────────────
    { en: "Waiting for an opponent", zh: "等待对手" },
    { en: "Only the host begins", zh: "仅房主可以开始" },
    { en: "Waiting for the host to choose the bots' decks", zh: "等待房主选择机器人套牌" },
    { en: "Waiting for the host to choose the shared deck", zh: "等待房主选择共享套牌" },
    { en: "Choose the bots' decks", zh: "选择机器人套牌" },
    { en: "Choose the shared deck", zh: "选择共享套牌" },
    { en: "Choose the AI's deck", zh: "选择 AI 的套牌" },
    { en: "The bot plays it", zh: "机器人使用此套牌" },
    { en: "Balanced play", zh: "均衡打法" },
    { en: "Cautious", zh: "谨慎" },
    { en: "Prefers defence and card advantage", zh: "偏好防守与牌张优势" },
    { en: "Reckless", zh: "鲁莽" },
    { en: "Aggressive; attacks often", zh: "进攻性强，频繁攻击" },
    { en: "Experimental", zh: "试验性" },
    { en: "Unpredictable", zh: "难以预测" },
    { en: "Remove the bot", zh: "移除机器人" },
    { en: "Open seat", zh: "空座位" },
    { en: "Add a bot", zh: "添加机器人" },
    { en: "Link copied", zh: "链接已复制" },
    { en: "Copy invite link", zh: "复制邀请链接" },
    { en: "Watching this table", zh: "正在旁观此牌桌" },
    { en: "Choose a cube", zh: "选择 Cube" },
    { en: "Begin the draft", zh: "开始轮抽" },
    { en: "Begin sealed", zh: "开始现开" },
    { en: "You're in", zh: "你已入座" },
    { en: "Auto-pilot", zh: "自动操控" },
    { en: "Passes every turn · mirrors your deck", zh: "每个回合都让过 · 复制你的套牌" },
    { en: "Mirrors your deck", zh: "复制你的套牌" },
    { en: "No deck: the engine deals one", zh: "未选套牌：由引擎随机分配" },
    { en: "The AI can't pilot", zh: "AI 无法驾驭" },
    { en: "Decks are built from each player's sealed pool.", zh: "每位牌手用各自的开包牌池构筑套牌。" },
    { en: "Decks are drafted during play.", zh: "套牌在轮抽过程中形成。" },
    { en: "Bots take the seats the host gives them.", zh: "机器人会坐在房主指定的座位上。" },
    { en: "Booster", zh: "补充包" },
    { en: "Winston", zh: "温斯顿" },
    { en: "Rich Man's", zh: "富人轮抽" },
    { en: "Variant", zh: "变体" },
    { en: "Clock", zh: "计时", where: ".es-tbl" },
    { en: "Players", zh: "玩家人数", where: ".es-tbl" },
    { en: "Pick timer", zh: "选牌计时" },
    { en: "Change game", zh: "更换游戏" },
    { en: "The decks chosen at this table are cleared, and everyone chooses again.", zh: "此牌桌已选的套牌会被清除，所有人需要重新选择。" },
    { en: "House rules", zh: "自定义规则" },
    { en: "Official set", zh: "官方系列" },
    { en: "Sets", zh: "系列" },
    { en: "Chaos", zh: "混沌" },
    { en: "Your cubes", zh: "你的 Cube" },
    { en: "Random set", zh: "随机系列" },
    { en: "Recent", zh: "最近" },
    { en: "Packs from", zh: "补充包来源" },
    { en: "Search cubes", zh: "搜索 Cube" },
    { en: "You have no cube yet.", zh: "你还没有 Cube。" },
    { en: "Build a cube", zh: "创建 Cube" },
    { en: "Packs", zh: "补充包" },
    { en: "Search sets", zh: "搜索系列" },
    { en: "Same set for every pack", zh: "所有补充包使用同一系列" },
    { en: "A set per pack", zh: "每个补充包使用一个系列" },
    { en: "Anything goes", zh: "不限" },
    { en: "Chaos theme", zh: "混沌主题" },
    { en: "Cards per pack", zh: "每包牌数" },
    { en: "Cards per pick", zh: "每次选牌数" },
    { en: "Original booster size", zh: "原始补充包张数" },
    { en: "This table has custom draft settings. Reset them before starting.", zh: "此牌桌使用自定义轮抽设置。开始前请重置。" },
    { en: "Reset draft settings", zh: "重置轮抽设置" },
    { en: "Pick undo", zh: "允许撤销选牌" },
    { en: "Tournament after", zh: "之后进行比赛" },
    { en: "Then", zh: "然后" },
    { en: "Shared deck", zh: "共享套牌" },
    { en: "Only people with the invite link", zh: "仅持有邀请链接的人" },
    { en: "Your friends see it in the tables list", zh: "你的好友会在牌桌列表中看到" },
    { en: "Everyone sees it in the tables list", zh: "所有人都会在牌桌列表中看到" },
    { en: "Full profile", zh: "查看完整资料" },
    { en: "Rename table", zh: "重命名牌桌" },
    { en: "Close table", zh: "关闭牌桌" },
    { en: "Leave seat", zh: "离开座位" },
    { en: "Who can find this table", zh: "谁可以找到此牌桌" },
    { en: "Table name", zh: "牌桌名称" },
    { en: "Starting…", zh: "正在开始…" },
    { en: "The servers are busy — try again in", zh: "服务器繁忙，请稍后重试：" },
    { en: "Table talk messages", zh: "牌桌消息" },
    { en: "Message the table", zh: "向牌桌发消息" },
    { en: "No table talk yet.", zh: "尚无牌桌消息。" },
    { en: "Table talk", zh: "牌桌聊天" },
    { en: "Close this table?", zh: "关闭此牌桌？" },
    { en: "The other players go back to the tables list.", zh: "其他玩家会返回牌桌列表。" },
    { en: "One moment", zh: "稍候" },
    { en: "What a missed deadline costs", zh: "错过期限的代价" },
    { en: "Leaving early or missing the deadline pauses matchmaking: 1 minute at first, doubling with each repeat, up to 30 minutes.", zh: "提前离开或错过期限会暂停匹配：首次暂停 1 分钟，之后每次翻倍，最多 30 分钟。" },
    { en: "Waiting for your opponent · ", zh: "等待对手 · " },
    { en: "Press Begin within ", zh: "请在以下时间内点击“开始” " },
    { en: ", your table stays open and you keep hosting it", zh: "，你的牌桌会保持开放，你仍为房主" },
    { en: ", you keep your seat at this one", zh: "，你会保留此牌桌的座位" },
    { en: "Ready", zh: "已准备" },
    { en: "Not ready", zh: "未准备" },
    { en: "Copy your deck · pick another", zh: "复制你的套牌 · 另行选择" },
    // ── Live-page audit: shared notices, invites and friend panels ─────────────
    { en: "Your table is ready.", zh: "你的牌桌已就绪。" },
    { en: "Take your seat before the clock runs out.", zh: "请在计时结束前入座。" },
    { en: "Take your seat.", zh: "入座。" },
    { en: "Dismiss table notice", zh: "关闭牌桌提示" },
    { en: "Your game is starting", zh: "你的对局即将开始" },
    { en: "Your tournament table is open", zh: "你的比赛牌桌已开放" },
    { en: "Your draft seat went to a bot", zh: "你的轮抽座位已由机器人接管" },
    { en: "Pick in your draft soon, or your seat goes to a bot", zh: "请尽快在轮抽中选牌，否则你的座位会交给机器人" },
    { en: "No table matches that invite code", zh: "没有匹配该邀请码的牌桌" },
    { en: "That table has already started", zh: "该牌桌已经开始" },
    { en: "That table is full", zh: "该牌桌已满" },
    { en: "That is a practice table", zh: "那是练习牌桌" },
    { en: "You're still in another game", zh: "你仍在另一场对局中" },
    { en: "Could not join that table", zh: "无法加入该牌桌" },
    { en: "Code or invite link", zh: "邀请码或邀请链接" },
    { en: "Try another code", zh: "尝试其他邀请码" },
    { en: "Reading the invite", zh: "正在读取邀请" },
    { en: "You're already at this table", zh: "你已在此牌桌" },
    { en: "That invite is for a table you have already joined.", zh: "此邀请指向你已经加入的牌桌。" },
    { en: "Go to the table", zh: "前往牌桌" },
    { en: "Browse tables", zh: "浏览牌桌" },
    { en: "Take your seat", zh: "入座" },
    { en: "Searching", zh: "正在搜索" },
    { en: "Leave queue", zh: "离开队列" },
    { en: "Opponent found", zh: "已找到对手" },
    { en: "Opponent found:", zh: "已找到对手：" },
    { en: "Your deck:", zh: "你的套牌：" },
    { en: "Their name shows once the match starts.", zh: "对手的名字会在对局开始后显示。" },
    { en: "Your game", zh: "你的对局" },
    { en: "Back to game", zh: "返回对局" },
    { en: "Start another game", zh: "开始另一场对局" },
    { en: "Leave game", zh: "离开对局" },
    { en: "No formats pinned.", zh: "尚未固定任何赛制。" },
    { en: "No friends online.", zh: "没有好友在线。" },
    { en: "No games in progress.", zh: "没有进行中的对局。" },
    { en: "No open tables.", zh: "没有公开牌桌。" },
    { en: "No games match.", zh: "没有匹配的对局。" },
    { en: "No table talk yet.", zh: "尚无牌桌消息。" },
    { en: "An error occurred. Please try again.", zh: "发生错误，请重试。" },
    // ── Live-page audit: friends, chat, reports and sign-in dialogs ────────────
    { en: "Add by username", zh: "按用户名添加" },
    { en: "Send request", zh: "发送请求" },
    { en: "Your friend link", zh: "你的好友链接" },
    { en: "Waiting for them", zh: "等待对方" },
    { en: "Played recently", zh: "最近一起玩过" },
    { en: "Online now", zh: "当前在线" },
    { en: "No one else is online right now.", zh: "当前没有其他人在线。" },
    { en: "Friend request", zh: "好友请求" },
    { en: "Friend requests", zh: "好友请求" },
    { en: "Chats and friends", zh: "聊天与好友" },
    { en: "Conversations and friends", zh: "对话与好友" },
    { en: "No friends or messages yet.", zh: "尚无好友或消息。" },
    { en: "Find a friend or a conversation", zh: "查找好友或对话" },
    { en: "Open chat", zh: "打开聊天" },
    { en: "Delete conversation", zh: "删除对话" },
    { en: "Decline and block", zh: "拒绝并屏蔽" },
    { en: "Remove from my list", zh: "从我的列表中移除" },
    { en: "Message a player from the Friends rail or their profile.", zh: "可以在好友栏或玩家个人资料中给他们发消息。" },
    { en: "Load older conversations", zh: "加载更早的对话" },
    { en: "Load older", zh: "加载更早" },
    { en: "Load earlier", zh: "加载更早" },
    { en: "Loading conversations…", zh: "正在加载对话…" },
    { en: "No conversations yet.", zh: "尚无对话。" },
    { en: "No messages yet.", zh: "尚无消息。" },
    { en: "New message", zh: "新消息" },
    { en: "Message not sent.", zh: "消息未发送。" },
    { en: "Replying to", zh: "回复" },
    { en: "yourself", zh: "你自己" },
    { en: "Cancel reply", zh: "取消回复" },
    { en: "Your message", zh: "你的消息" },
    { en: "Reply", zh: "回复" },
    { en: "Copy text", zh: "复制文本" },
    { en: "Remove friend", zh: "移除好友" },
    { en: "Show password", zh: "显示密码" },
    { en: "Hide password", zh: "隐藏密码" },
    { en: "Type your username.", zh: "请输入用户名。" },
    { en: "Type your password.", zh: "请输入密码。" },
    { en: "A username is 3 to 32 characters.", zh: "用户名长度为 3 至 32 个字符。" },
    { en: "A username is at most 64 characters.", zh: "用户名最多 64 个字符。" },
    { en: "The password needs 8 or more characters.", zh: "密码至少需要 8 个字符。" },
    { en: "Long enough.", zh: "长度足够。" },
    { en: "3 to 32 characters. Other players see it.", zh: "3 至 32 个字符，其他玩家可以看到。" },
    { en: "Validating session", zh: "正在验证登录状态" },
    { en: "This account is banned permanently.", zh: "此账户已被永久封禁。" },
    { en: "Reason:", zh: "原因：" },
    { en: "Creating…", zh: "正在创建…" },
    { en: "Signing in…", zh: "正在登录…" },
    { en: "Continue with Discord", zh: "使用 Discord 继续" },
    { en: "Signing you in with Discord", zh: "正在使用 Discord 登录" },
    { en: "Sign in with your username. Email addresses cannot be used to sign in, and Endstep does not send password reset emails.", zh: "请使用用户名登录。不能使用电子邮件地址登录，Endstep 也不会发送重置密码邮件。" },
    { en: "If you already linked Discord, use Sign in with Discord above. In Settings → Account, choose Change beside Password, then Forgot it? Confirm with Discord instead to verify Discord and set a new password.", zh: "如果已关联 Discord，请使用上方的“使用 Discord 登录”。在“设置 → 账户”中点击密码旁的“更改”，再选择“忘记了？”，改用 Discord 确认身份并设置新密码。" },
    { en: "An account without linked Discord has no password recovery method. Signing in with a different Discord account creates a separate account.", zh: "未关联 Discord 的账户无法找回密码。使用另一个 Discord 账户登录会创建一个独立账户。" },
    { en: "Have an account?", zh: "已有账户？" },
    { en: "Hide bot games", zh: "隐藏机器人对局" },
    { en: "Sort and filter live games", zh: "排序与筛选进行中的对局" },
    { en: "Sort and filter tables", zh: "排序与筛选牌桌" },
    { en: "Nobody in the queue.", zh: "队列中无人。" },
    { en: "Nobody matches.", zh: "没有匹配的玩家。" },
    { en: "Anonymous", zh: "匿名" },
    { en: "Queue for this", zh: "加入此队列" },
    { en: "watching", zh: "旁观中" },
    { en: "Closed to watchers", zh: "关闭旁观" },
    { en: "Watch from a side", zh: "以旁观席观看" },
    { en: "vs AI", zh: "对战 AI" },
    { en: "Nothing of yours is in progress.", zh: "你没有进行中的内容。" },
    { en: "Nothing of yours matches.", zh: "没有匹配你的内容。" },
    { en: "Nothing of yours is in progress.", zh: "你没有进行中的内容。" },
    { en: "Nothing of yours matches.", zh: "没有匹配你的内容。" },
    { en: "Tick to queue a format now. Pin it to keep it on Play.", zh: "勾选即可加入该赛制的队列，固定后它会一直显示在对战页。" },
    { en: "Same as the others:", zh: "与其他赛制相同：" },
    { en: "Length and stakes for this format", zh: "此赛制的用时与计分方式" },
    { en: "Counted from your ladder score in each ticked format:", zh: "按每个已勾选赛制的天梯分计算：" },
    { en: "You're queued for Casual instead of Ranked. Nothing is at stake.", zh: "你已加入休闲队列而非排位队列，不影响分数。" },
    { en: "Matchmaking opens again in", zh: "匹配将在以下时间后恢复：" },
    { en: "No format matches", zh: "没有匹配的赛制" },
    { en: "Your table", zh: "你的牌桌" },
    { en: "Conceding…", zh: "正在认输…" },
    { en: "Conceding forfeits the whole match and takes the rated loss.", zh: "认输会输掉整场比赛，并计为排位负场。" },
    { en: "Conceding forfeits the whole match, not just the current game.", zh: "认输会输掉整场比赛，而不只是当前这一局。" },
    { en: "Concede and continue", zh: "认输并继续" },
    { en: "We couldn't confirm that game ended, so nothing new was started.", zh: "无法确认上一场对局已结束，因此没有开始新对局。" },
    { en: "We couldn't reach the server, so nothing new was started.", zh: "无法连接服务器，因此没有开始新对局。" },
    { en: "Still in a game", zh: "仍在对局中" },
    { en: "Leave game", zh: "离开对局" },
    { en: "request", zh: "个请求" },
    { en: "requests", zh: "个请求" },
    { en: "Watch game", zh: "观看对局" },
    { en: "What happened", zh: "发生了什么" },
    { en: "Related match", zh: "相关对局" },
    { en: "Anything a moderator should know", zh: "需要管理员了解的情况" },
    { en: "Add screenshots", zh: "添加截图" },
    { en: "(current)", zh: "（当前）" },
    { en: "No recent matches found. You can still send this report.", zh: "未找到最近的对局，仍可发送举报。" },
    { en: "Choose the match…", zh: "选择对局…" },
    { en: "Not about a specific match", zh: "与具体对局无关" },
    { en: "No match", zh: "不对应某场对局" },
    { en: "Recent matches could not be loaded. You can still send this report.", zh: "无法加载最近的对局，仍可发送举报。" },
    { en: "This report could not be loaded.", zh: "无法加载此举报。" },
    { en: "Add details for the moderators", zh: "为管理员补充详情" },
    { en: "You wrote:", zh: "你填写的内容：" },
    { en: "Screenshots to send", zh: "要发送的截图" },
    { en: "Sent", zh: "已发送" },
    { en: "Your recent reports", zh: "你的近期举报" },
    { en: "Hide your recent reports", zh: "隐藏你的近期举报" },
    { en: "No limited tables open.", zh: "当前没有开放的限制赛牌桌。" },
    { en: "You have no rating on this ladder", zh: "你在本天梯还没有评分", tight: true, where: [".es-lb-you .es-lb-none", ".es-lb-you-sheet .es-lb-none"] },
    { en: "yet", zh: "（尚未参与）", where: [".es-lb-you .es-lb-none", ".es-lb-you-sheet .es-lb-none"] },
    { en: "for this season", zh: "（本赛季）", where: [".es-lb-you .es-lb-none", ".es-lb-you-sheet .es-lb-none"] },
    { en: ".", zh: "。", where: [".es-lb-you .es-lb-none", ".es-lb-you-sheet .es-lb-none"] },
    { en: "Listed for everyone", zh: "所有人均可看到" },
    { en: "No top cut", zh: "不设淘汰赛" },
    { en: "Fewer ready at the start: it stays open", zh: "开局时准备好的人数不足：赛事保持开放" },
    { en: "No one joins once it starts", zh: "开始后不可加入" },
    { en: "Everyone signed up plays", zh: "所有报名者都可参赛" },
    { en: "Shown when the event ends. You and your staff always see every list.", zh: "赛事结束时公开。你和工作人员始终可以看到全部牌表。" },
    { en: ". Players see them in theirs.", zh: "。其他玩家会看到自己时区的当地时间。" },
    { en: "A rated match counts when both players were already established on that ladder this season: at least 10 rated matches, not counting agreed draws, against at least 5 different opponents, and on a season using the original rating rules, a settled rating as well. It is the leaderboard's earlier placement bar, which counted every opponent rather than only established ones, without its requirement to have played recently.", zh: "双方都已在本赛季该天梯上建立资格时，这场计分对局才会计入：双方各自完成至少 10 场计分对局（不含双方约和）、对阵至少 5 名不同对手；如果赛季使用原始评分规则，还需已获得稳定评分。这是排行榜此前采用的入榜门槛：计入所有对手，而不只限于已建立资格的对手，同时不要求近期进行过对局。" },
    { en: "Your message", zh: "你的消息" },
    { en: "Reply", zh: "回复" },
    // ── Live-page audit: settings help and device permissions ──────────────────
    { en: "Allow pop-ups", zh: "允许弹出窗口" },
    { en: "Alerts show inside Endstep. Allow pop-ups to get them on another tab too.", zh: "提醒会在 Endstep 内显示。允许弹出窗口后，其他标签页也能收到提醒。" },
    {
      en: "Take back your last action — a land drop, an activation, a cast — whenever the engine says it is still reversible. Works mid-cast too: from a targeting, mode or payment prompt it rewinds the whole cast.",
      zh: "撤销上一个动作（放置地、起动异能、施放咒语），只要引擎仍判定可以撤销。施放过程中也可撤销：在目标、模式或支付提示中，会撤回整个施放过程。"
    },
    {
      en: "Finish declaring attackers or blockers. Unset, the Pass / Confirm key does it. Set, this key does, and Pass / Confirm and F2 no longer do (Enter still does), so passing priority can never end your attack or your blocks by accident.",
      zh: "结束宣告攻击者或阻挡者。未设置时由“让过 / 确认”键完成；设置后由该键完成，且“让过 / 确认”和 F2 不再结束宣告（Enter 仍可），以免让过优先权时误结束攻击或阻挡。"
    },
    {
      en: "The number is printed on the option itself, and answers only an option that shows one (1 / 2 answer yes-no prompts). With priority, 1–7 play the hand card at that position. On an ordering prompt it moves that tile to first.",
      zh: "数字印在选项本身，只会选择显示了数字的选项（1 / 2 用于是非提示）。拥有优先权时，1–7 可使用对应位置的手牌。排序提示中，会把该牌移到最前。"
    },
    {
      en: "Held with your Pass / Confirm key on an ordering prompt that offers it: keeps that order for the rest of this game (forget it under Auto-yields). Not offered while you have bound that chord to another action.",
      zh: "在提供此选项的排序提示中与“让过 / 确认”键同时按住：本局余下时间沿用该顺序（可在“自动让过”中忘记）。如果该组合键已绑定其他操作，则不会提供。"
    },
    { en: "Forge desktop's familiar alias for pass and confirm.", zh: "Forge 桌面版常用的让过与确认别名。" },
    // ── Live-page audit: in-game panels, stack, prompts and connection ────────
    { en: "The stack is empty.", zh: "堆叠为空。" },
    { en: "Pop out", zh: "弹出" },
    { en: "Showing top-of-library cards", zh: "显示牌库顶牌" },
    { en: "Showing top-of-library cards revealed to you.", zh: "正在显示对你公开的牌库顶牌。" },
    { en: "Cast permission isn't currently active.", zh: "当前没有施放许可。" },
    { en: "— click to play.", zh: "— 点击以使用。" },
    { en: "Answer it in the dock instead", zh: "改在操作栏中回答" },
    { en: "Answer it on the Decision Surface instead (Esc)", zh: "改在决策面板中回答（Esc）" },
    { en: "To dock", zh: "移到操作栏" },
    { en: "To Surface", zh: "移到决策面板" },
    { en: "Zones", zh: "区域" },
    { en: "Misc", zh: "其他" },
    { en: "Notices", zh: "提示" },
    { en: "Filter events", zh: "筛选事件" },
    { en: "Essentials", zh: "精简" },
    { en: "Turns, damage, life, outcomes", zh: "回合、伤害、生命与结果" },
    { en: "+ spells, combat, choices", zh: "+ 咒语、战斗与选择" },
    { en: "Verbose", zh: "详细" },
    { en: "+ phases, shuffles, all chatter", zh: "+ 阶段、洗牌与全部细节" },
    { en: "Log actions", zh: "记录动作" },
    { en: "Detail", zh: "详细程度" },
    { en: "Toggle search", zh: "切换搜索" },
    { en: "Scroll to newest events", zh: "滚动到最新事件" },
    { en: "↓ New events", zh: "↓ 新事件" },
    { en: "Reveals", zh: "展示" },
    { en: "Log view", zh: "日志视图" },
    { en: "Search events…", zh: "搜索事件…" },
    { en: ", open the log", zh: "，打开日志" },
    { en: "to hand", zh: "到手牌" },
    { en: "Face down", zh: "背面朝下" },
    { en: "Zone card size range", zh: "区域卡牌尺寸范围" },
    { en: "Shared across all zone pop-outs & the reveal tracker.", zh: "适用于所有区域弹出面板与展示追踪器。" },
    { en: "Zone card size", zh: "区域卡牌尺寸" },
    { en: "Connection interrupted — reconnecting… your seat is held for the grace period.", zh: "连接中断，正在重连…你的座位会在宽限期内保留。" },
    { en: "lost connection", zh: "连接中断" },
    { en: "— waiting for them to reconnect", zh: "— 等待其重新连接" },
    { en: "— concedes in", zh: "— 认输倒计时" },
    { en: "Revealed cards tracker", zh: "已展示卡牌追踪器" },
    { en: "You've been eliminated", zh: "你已被淘汰" },
    { en: "You finished", zh: "你的最终名次" },
    { en: "— watch the rest of the pod play out, or leave now.", zh: "— 可以观看其余玩家打完，也可以现在离开。" },
    { en: "Collapse the stack", zh: "收起堆叠" },
    { en: "Float", zh: "浮动" },
    { en: "Smaller", zh: "更小" },
    { en: "As chat", zh: "作为聊天" },
    { en: "As button", zh: "作为按钮" },
    { en: "Put back", zh: "放回" },
    { en: "Arrange the layout", zh: "调整布局" },
    { en: "Choose rail shortcuts…", zh: "选择侧栏快捷操作…" },
    { en: "Day", zh: "白天" },
    { en: "Night", zh: "夜晚" },
    { en: "Asked", zh: "已询问" },
    { en: "Ask", zh: "询问" },
    { en: "Stop spectating and leave this game", zh: "停止旁观并离开此对局" },
    { en: "You chose", zh: "你选择了" },
    { en: "Answer the loop shortcut proposal.", zh: "回应循环捷径提议。" },
    { en: "Go to proposal", zh: "前往提议" },
    { en: "Recorded decision", zh: "已记录的决定" },
    { en: "Floating mana empties if you pass.", zh: "让过时，浮动的法术力会清空。" },
    { en: "Remove all revealed cards from panel", zh: "从面板中移除所有已展示的牌" },
    { en: "Close reveals panel", zh: "关闭展示面板" },
    { en: "No cards revealed yet.", zh: "尚未展示任何牌。" },
    { en: "Track", zh: "追踪" },
    { en: "Mute chat", zh: "将聊天静音" },
    { en: "Unmute", zh: "取消静音" },
    { en: "Won vs", zh: "战胜" },
    { en: "turns.", zh: "回合。" },
    { en: "Won the match after", zh: "赢得比赛，用时" },
    { en: "The game froze, so this match isn't counted.", zh: "游戏卡死，因此此场对局不计入。" },
    { en: "drew after", zh: "战平，用时" },
    { en: "The match was drawn after", zh: "比赛战平，用时" },
    { en: "Final turn", zh: "最终回合" },
    { en: "You and", zh: "你和" },
    { en: "You wrest the match from", zh: "你夺走了比赛的胜利，对手是" },
    { en: "You take the match after", zh: "你赢得比赛，用时" },
    { en: "You yield the match to", zh: "你认输，对手是" },
    { en: "takes the match after", zh: "赢得比赛，用时" },
    { en: "wants a rematch.", zh: "想要再战一场。" },
    { en: "Waiting for your opponents to accept…", zh: "等待对手接受…" },
    { en: "to accept…", zh: "尚未接受…" },
    { en: "The rematch was declined.", zh: "再战请求已被拒绝。" },
    { en: "declined the rematch.", zh: "拒绝了再战请求。" },
    { en: "The rematch request was withdrawn.", zh: "再战请求已撤回。" },
    { en: "canceled the rematch request.", zh: "撤回了再战请求。" },
    { en: "Dismiss", zh: "关闭" },
    { en: "Watch replay", zh: "观看回放" },
    { en: "Close preview", zh: "关闭预览" },
    { en: "Turn your phone upright", zh: "请将手机转为竖屏" },
    { en: "The table is laid out for a phone held upright. The game keeps going meanwhile.", zh: "此牌桌为竖屏手机布局。对局期间仍会继续进行。" },
    { en: "Play sideways anyway", zh: "仍然横屏游玩" },
    { en: "Prompt for", zh: "提示：" },
    { en: "Hide recorded prompt to see the board", zh: "隐藏已记录的提示以查看战场" },
    { en: "Preview of the highlighted name", zh: "高亮名称的预览" },
    { en: "Top", zh: "牌库顶" },
    { en: "Bottom", zh: "牌库底" },
    { en: "1st", zh: "最前" },
    { en: "Nothing on top", zh: "牌库顶没有牌" },
    { en: "Click a card to send it", zh: "点击一张牌将其发送" },
    { en: "There are no cards to arrange.", zh: "没有可排序的牌。" },
    { en: "First", zh: "最前" },
    { en: "Last", zh: "最后" },
    { en: "Not applied", zh: "未应用" },
    { en: "Applies", zh: "应用" },
    { en: "You'll auto-pass through the rest of this turn. Cancel anytime with Esc.", zh: "你将在本回合余下时间自动让过。可随时按 Esc 取消。" },
    { en: "loading", zh: "加载中", where: ".wr-game-root" },
    { en: "ready", zh: "就绪", where: ".wr-game-root" },
    { en: "error", zh: "错误", where: ".wr-game-root" },
    { en: "Active effects", zh: "生效中的效应" },
    { en: "Active Effects", zh: "生效中的效应" },
    { en: "Close active effects", zh: "关闭生效中的效应" },
    { en: "Activate", zh: "起动" },
    { en: "Monarch", zh: "君主" },
    { en: "Initiative", zh: "先制" },
    { en: "City's Blessing", zh: "城市祝福" },
    { en: "The Ring", zh: "魔戒" },
    { en: "Energy", zh: "能量" },
    { en: "Experience", zh: "经验" },
    { en: "Poison", zh: "中毒" },
    { en: "life", zh: "生命" },
    { en: "Commander damage", zh: "指挥官伤害" },
    { en: "life unknown", zh: "生命值未知" },
    { en: "hand count", zh: "手牌数" },
    { en: "The initiative", zh: "先制" },
    { en: "The city's blessing", zh: "城市祝福" },
    { en: "Names unavailable.", zh: "无法显示名称。" },
    { en: "Allow", zh: "允许" },
    { en: "Watching ·", zh: "旁观 ·" },
    { en: "Turn order", zh: "回合顺序" },
    { en: "Follow a player", zh: "跟随一名玩家" },
    { en: "Follow", zh: "跟随" },
    { en: "Swap with", zh: "交换位置" },
    { en: "Decrease", zh: "减少" },
    { en: "Increase", zh: "增加" },
    { en: "Choose a number", zh: "选择一个数字" },
    { en: "Cancel — abandon this before anything is paid", zh: "取消 — 在支付前放弃" },
    { en: "Back — spend none of this mana and return to paying", zh: "返回 — 不支付这些法术力，回到支付阶段" },
    { en: "Auto Pay", zh: "自动支付" },
    { en: "Don't Pay — decline this cost", zh: "不支付 — 拒绝此项费用" },
    { en: "Cancel mana payment and return spell", zh: "取消法术力支付并返回咒语" },
    { en: "Don't Pay", zh: "不支付" },
    { en: "Forced cast — must pay", zh: "强制施放 — 必须支付" },
    { en: "already spent — backing out won't undo that.", zh: "已经支付 — 返回不会撤销这些支付。" },
    { en: "Other sources", zh: "其他来源" },
    { en: "Pool", zh: "法术力池" },
    { en: "over budget", zh: "超出上限" },
    { en: "Already chosen", zh: "已选择" },
    { en: "none", zh: "无" },
    { en: "Chosen", zh: "已选" },
    { en: "Tap a highlighted target", zh: "点击高亮的目标" },
    { en: "Alpha strike at", zh: "全体攻击 →" },
    { en: "Skipping to", zh: "跳至" },
    { en: "Auto-passing until", zh: "自动让过至" },
    { en: "Auto-passing to", zh: "自动让过到" },
    { en: "Cancel pass-until", zh: "取消持续让过" },
    { en: "Yield until", zh: "让过至" },
    { en: "You're already on this step", zh: "你已经处于此步骤" },
    { en: "Agree", zh: "同意" },
    { en: "Refuse", zh: "拒绝" },
    { en: "Whatever was played this turn stays seen.", zh: "本回合已经打出的牌仍会保持公开。" },
    { en: "Rewinding the turn…", zh: "正在倒回回合…" },
    { en: "Waiting for the table to answer.", zh: "等待牌桌回应。" },
    { en: "Loop shortcut", zh: "循环捷径" },
    { en: "times", zh: "次" },
    { en: "Back to sideboarding", zh: "返回备牌替换" },
    { en: "Retry now", zh: "立即重试" },
    { en: "Connected", zh: "已连接" },
    { en: "Connecting...", zh: "正在连接..." },
    { en: "Server updating — reconnecting shortly…", zh: "服务器正在更新，稍后重连…" },
    { en: "Disconnected", zh: "已断开" },
    { en: "Session expired", zh: "登录已过期" },
    { en: "Joining game", zh: "正在加入对局" },
    { en: "— done", zh: "— 已完成" },
    { en: "— in progress", zh: "— 进行中" },
    { en: "This is taking longer than it should.", zh: "耗时比预期更久。" },
    { en: "Copied", zh: "已复制" },
    { en: "Copy diagnostics", zh: "复制诊断信息" },
    { en: "Return to lobby", zh: "返回牌桌" },
    { en: "Pass until end of turn. Long-press for more skip options.", zh: "让过直到回合结束。长按查看更多让过选项。" },
    { en: "To EOT", zh: "至回合结束" },
    { en: "Hold priority", zh: "保持优先权" },
    { en: "No shortcuts are starred. Star them in Settings → Controls.", zh: "尚未收藏任何快捷操作。可以在“设置 → 操作”中添加。" },
    { en: "Empty.", zh: "空。" },
    { en: "Opponent seats", zh: "对手座位" },
    // ── Live-page audit: remaining page labels and incremental details ────────
    { en: "Remove from table", zh: "从牌桌移除" },
    { en: "Not legal in", zh: "不合法赛制：" },
    { en: "Picked for", zh: "已选择" },
    { en: "Keep it for", zh: "保留至" },
    { en: "Fix it in the editor", zh: "在编辑器中修正" },
    { en: "to draft from one.", zh: "即可用 Cube 进行轮抽。" },
    { en: "This table", zh: "此牌桌" },
    { en: "Chat", zh: "聊天" },
    { en: "Your match is waiting", zh: "你的对局正在等待" },
    { en: "Go to your match", zh: "前往你的对局" },
    { en: "No one goes by", zh: "没有名为" },
    { en: "supporter", zh: "支持者" },
    { en: "Your matches with", zh: "你对阵" },
    { en: "Ladders", zh: "天梯" },
    { en: "No player matching", zh: "没有匹配的玩家" },
    { en: "on this ladder this season.", zh: "（本赛季天梯）。" },
    { en: "Not rated on", zh: "未参与排位：" },
    { en: "(you)", zh: "（你）" },
    { en: ", pinned", zh: "，已固定" },
    { en: ", the computer opponent", zh: "，电脑对手" },
    { en: "Replays beyond your last", zh: "超出最近" },
    { en: "games are removed after", zh: "场对局的部分会在以下时间后删除：" },
    { en: "This replay file is damaged and can't be opened.", zh: "此回放文件已损坏，无法打开。" },
    { en: "Replay", zh: "回放" },
    { en: "Home", zh: "首页", where: [".wr-replay-bar", ".wr-replay-endcard"] },
    { en: "The format's art", zh: "赛制插画" },
    { en: "Thursday night Legacy", zh: "周四晚薪传赛" },
    { en: "Friday Pauper, five rounds. Questions on our Discord: https://…", zh: "周五纯铁赛，共五轮。如有疑问请到我们的 Discord：https://…" },
    { en: "Decklists are final at the start.", zh: "牌表在赛事开始时锁定。" },
    { en: "Bragging rights.", zh: "荣誉之争。" },
    { en: "Friday Pauper", zh: "周五纯铁赛" },
    { en: "Times are in your time zone", zh: "时间以你的时区为准" },
    { en: "After deck building", zh: "构筑结束后" },
    { en: "Choose a date", zh: "选择日期" },
    { en: "One per opponent", zh: "每名对手一次" },
    { en: "Whole field", zh: "全部玩家" },
    { en: "Same as the rounds", zh: "与轮次相同" },
    { en: "Never in a bracket", zh: "淘汰赛不允许" },
    { en: "Arrange layout", zh: "调整布局" },
    { en: "Or hold Alt and drag any area", zh: "或按住 Alt 拖动任意区域" },
    { en: "Undo layout change", zh: "撤销布局更改" },
    { en: "Reset layout", zh: "重置布局" },
    { en: "Import layout from file…", zh: "从文件导入布局…" },
    { en: "Show decklist", zh: "显示牌表" },
    { en: "Auto-yields", zh: "自动让过" },
    { en: "Report stalling", zh: "举报拖延" },
    { en: "Ask to rewind the turn", zh: "请求倒回回合" },
    { en: "Refused", zh: "已拒绝" },
    { en: "Must attack", zh: "必须攻击" },
    { en: "Command", zh: "指挥区" },
    { en: "The Ring has tempted them", zh: "魔戒已诱惑他们" },
    { en: "Keep pulling to tuck the hand", zh: "继续下拉以收起手牌" },
    { en: "Resize hand cards", zh: "调整手牌大小" },
    { en: "Whole question", zh: "完整问题" },
    { en: "Resize the action dock", zh: "调整操作栏大小" },
    { en: "Drag down to shrink. Drag up to grow. Double-tap to reset. Use arrow keys to resize or Home to reset.", zh: "向下拖动缩小，向上拖动放大。双击重置。可用方向键调整大小，按 Home 重置。" },
    { en: "Priority options — hold priority and pass-until", zh: "优先权选项 — 保持优先权与持续让过" },
    { en: "Go to it", zh: "前往" },
    { en: "mana pool", zh: "法术力池" },
    { en: "Keep priority after you cast, and pause auto-yields", zh: "施放后保留优先权，并暂停自动让过" },
    { en: "Yours differ from the defaults, so the game passes through steps it would otherwise stop at. Set them per step on the phase strip — swipe a step up for the opponent's turn, down for yours.", zh: "你的设置与默认值不同，因此游戏会跳过原本会停下的步骤。可在阶段栏中逐步设置：向上滑动设置对手回合，向下滑动设置你的回合。" },
    { en: "Reset phase stops", zh: "重置阶段停顿" },
    { en: "Priority options", zh: "优先权选项" },
    { en: "No standings yet.", zh: "尚无排名。" },
    { en: "Ties break on OMW%, then GW%, then OGW%, each opponent counted as at least 33%.", zh: "同分时依次比较 OMW%、GW%、OGW%，每位对手按至少 33% 计算。" },
    { en: "Bracket", zh: "淘汰赛对阵" },
    { en: "Champion", zh: "冠军" },
    { en: "Hide your recent reports", zh: "隐藏你的近期举报" },
    { en: "Can’t reach the live game connection. A browser extension, ad-blocker, or network proxy may be blocking WebSockets — or the server may be briefly unavailable.", zh: "无法连接实时对局服务。浏览器扩展、广告拦截器或网络代理可能拦截了 WebSocket，也可能只是服务器暂时不可用。" },
    { en: "Try disabling shields for endstep.cc, or a different browser or network.", zh: "可以尝试关闭 endstep.cc 的防护，或换用其他浏览器或网络。" },
    { en: "Too many Endstep tabs are connected. Close another tab to make room. This tab will retry automatically.", zh: "连接的 Endstep 标签页过多。请关闭另一个标签页以腾出位置，此标签页会自动重试。" },
    { en: "Reconnecting (attempt", zh: "正在重连（第" },
    { en: "A rated match counts when both players were already established on that ladder this season: at least 10 rated matches, not counting agreed draws, against at least 5 different opponents, and on a season using the original rating rules, a settled rating as well.", zh: "双方都已在本赛季该天梯上建立资格时，这场计分对局才会计入：双方各自完成至少 10 场计分对局（不含双方约和）、对阵至少 5 名不同对手；如果赛季使用原始评分规则，还需已获得稳定评分。" },
    { en: "Rated win streak", zh: "排位连胜" },
    { en: "Play rated matches against established opponents.", zh: "与符合资格的对手进行计分对局。" },
    { en: "Win in a row. A loss or a draw ends the run; a match that does not count neither adds to it nor ends it, so it can differ from the win streak in your record. It counts rated matches against established opponents.", zh: "连续获胜。一场失败或平局会中断连胜；不计入的对局既不会增加也不会中断连胜，因此可能与战绩中的连胜数不同。只统计对符合资格对手的计分对局。" },
    { en: "Five in a Row", zh: "五连胜" },
    { en: "Ten in a Row", zh: "十连胜" },
    { en: "Mull to four", zh: "调度到四张" },
    { en: "Win games after keeping four or fewer cards, in rated matches against established opponents.", zh: "在计分对局中，保留四张或更少手牌后赢下一局。" },
    { en: "Mull to Four", zh: "调度到四张" },
    { en: "Hours played", zh: "游玩时长" },
    { en: "Time spent in games of any kind.", zh: "参加各类对局的总时长。" },
    { en: "No player matching", zh: "没有匹配的玩家" },
    { en: "Can’t reach the live game connection. A browser extension, ad-blocker, or network proxy may be blocking WebSockets — or the server may be briefly unavailable.", zh: "无法连接实时对局服务。浏览器扩展、广告拦截器或网络代理可能拦截了 WebSocket，也可能是服务器暂时不可用。" },
    { en: "Report stalling", zh: "举报拖延" },
    { en: "No card matches “", zh: "没有匹配“" },
    { en: "This client can’t show this question yet (", zh: "此客户端暂时无法显示此问题（" },
    { en: "of", zh: "/", where: [".es-pf-h-n", ".es-pf-pinned-key"] },
    { en: "The game froze, so this match isn't counted: no rating change, and it won't appear in match history.", zh: "游戏卡死，因此此场对局不计入：不会改变评分，也不会出现在对局记录中。" },
    { en: "Best of", zh: "共" },
    { en: "No ranked matches yet. Your record appears after your first rated match.", zh: "尚无排位对局。完成首场计分对局后会显示战绩。" },
    { en: "Thinking, long turns and using your clock are allowed. Report stalling only when a player deliberately runs out the clock or refuses to act.", zh: "思考、长回合和使用计时都是允许的。只有当玩家故意耗尽计时或拒绝行动时，才应举报拖延。" },
    { en: "I understand that slow play is not stalling", zh: "我明白慢不代表拖延" },
    { en: "no format", zh: "无赛制" },
    { en: "Clear selection", zh: "清除选择" },
    { en: "Build a new deck", zh: "新建套牌" },
    { en: "Search your decks", zh: "搜索你的套牌" },
    { en: "Against you", zh: "针对你" },
    { en: "Request sent", zh: "请求已发送" },
    { en: "You:", zh: "你：" },
    { en: "Send", zh: "发送" },
    { en: "quiet", zh: "安静" },
    { en: "Go →", zh: "前往 →" },
    { en: "Endstep Moderation", zh: "Endstep 管理" },
    { en: "Messages", zh: "消息" },
    { en: "blocked", zh: "已屏蔽" },
    { en: "Back to conversations", zh: "返回对话" },
    { en: "You've blocked", zh: "你已屏蔽" },
    { en: "They won't be able to send you messages. You can unblock them anytime — from this conversation or Settings.", zh: "对方将无法给你发消息。你可以随时从此对话或设置中取消屏蔽。" },
    { en: "Loading recent matches…", zh: "正在加载最近的对局…" },
    { en: "Choose the match this happened in, or Not about a specific match. Its recording can be kept for staff review.", zh: "选择发生此事时的对局，或选择“与具体对局无关”。对局录像会保留给工作人员审核。" },
    { en: "Choose the match this happened in. Available recordings can be kept for staff review.", zh: "选择发生此事时的对局。可用的录像会保留给工作人员审核。" },
    { en: "Patreon and Discord", zh: "Patreon 与 Discord" },
    { en: "View picture", zh: "查看图片" },
    { en: "Profile", zh: "个人资料" },
    { en: "Admin", zh: "管理" },
    { en: "You blocked", zh: "你已屏蔽" },
    { en: "Message a player from their card, or", zh: "可以在玩家卡片上给他们发消息，或" },
    { en: "add a friend", zh: "添加好友" },
    { en: "as a friend", zh: "为好友" },
    { en: "Wants to be friends", zh: "想加你为好友" },
    { en: "Thank you.", zh: "谢谢。" },
    { en: "Manage on Patreon", zh: "在 Patreon 上管理" },
    { en: "a month", zh: "每月" },
    { en: "All tiers include a custom profile picture and the option to display an achievement badge beside your name.", zh: "所有档位都包含自定义头像，并可在名字旁显示一枚成就徽章。" },
    { en: "Find a game, report a bug, talk Magic.", zh: "寻找对局、报告问题、畅聊万智牌。" },
    { en: "Join the Discord", zh: "加入 Discord" },
    { en: "Security check", zh: "安全检查" },
    { en: "Sign in to take your seat at table", zh: "登录后入座牌桌" },
    { en: "Create account", zh: "创建账户" },
    { en: "It can't be left until it has started. Give it a moment and try again.", zh: "对局开始前无法离开，请稍候再试。" },
    { en: "Leaving ends the match. The cards you were dealt for it are saved to your decks.", zh: "离开将结束整场比赛。此局发给你的牌会保存到套牌中。" },
    { en: "Your Limited run", zh: "你的限制赛进程" },
    { en: "Full platform announcement details.", zh: "查看完整平台公告详情。" },
    { en: "Tournament", zh: "比赛" },
    { en: "Status", zh: "状态" },
    { en: "All updates", zh: "全部更新" },
    { en: "No updates yet.", zh: "暂无更新。" },
    { en: "more since your last visit", zh: "条自你上次访问后的更新" },
    { en: "Also in the log", zh: "日志中还有" },
    { en: "Earlier", zh: "更早" },
    { en: "Add Endstep to your home screen for a full-screen, app-like table.", zh: "将 Endstep 添加到主屏幕，以全屏、类似应用的界面游玩。" },
    { en: "Add it to your home screen for a full-screen table.", zh: "将其添加到主屏幕，以全屏方式游玩。" },
    { en: "— Endstep now lives on your home screen, full-screen.", zh: "— Endstep 现在可以从主屏幕全屏打开。" },
    { en: "calls you back to the table.", zh: "会将你带回牌桌。" },
    { en: "Warnings don't restrict play. Repeated conduct can lead to a matchmaking timeout or a ban.", zh: "警告不会限制游玩。但重复违规可能导致匹配冷却或封禁。" },
    { en: "That did not go through. Press “", zh: "操作未成功。请再次按下“" },
    { en: "” again.", zh: "”。" },
    { en: "I understand", zh: "我明白" },
    { en: "more", zh: "更多" },
    { en: "new", zh: "新" },
    { en: ", full", zh: "，已满员" },
    { en: "vs", zh: "对战" },
    { en: "ladder", zh: "天梯" },
    { en: "game", zh: "对局" },
    // ── Live-page audit: account, profile picture and linked accounts ──────────
    { en: "What is kept, and for how long", zh: "保留哪些信息及保留多久" },
    { en: "Your password", zh: "你的密码" },
    { en: "Keep my account", zh: "保留我的账户" },
    { en: "Delete your account?", zh: "删除你的账户？" },
    { en: "This can't be undone.", zh: "此操作无法撤销。" },
    { en: "Drag the picture to place it.", zh: "拖动图片以调整位置。" },
    { en: "Any card's art, or a picture of your own.", zh: "任意卡牌的插画，或你自己的图片。" },
    { en: "Any card's art.", zh: "任意卡牌的插画。" },
    { en: "At the table, in lists, in chat.", zh: "显示在牌桌、列表和聊天中。" },
    { en: "Save picture", zh: "保存图片" },
    { en: "Upload a picture", zh: "上传图片" },
    { en: "PNG, JPEG or WebP.", zh: "支持 PNG、JPEG 或 WebP。" },
    { en: "Choosing card art replaces your uploaded picture, and uploading is a supporter benefit: you would need to", zh: "选择卡牌插画会替换你上传的图片，上传图片是支持者权益：你需要" },
    { en: "again to put it back.", zh: "后才能恢复图片。" },
    { en: "support Endstep", zh: "支持 Endstep" },
    { en: "Supporters can upload a picture of their own.", zh: "支持者可以上传自己的图片。" },
    { en: "No printings found.", zh: "未找到印刷版本。" },
    { en: "Your picture, framed. Drag or use the arrow keys to move it, plus and minus to zoom.", zh: "已裁剪你的图片。可拖动或使用方向键移动，按加号、减号缩放。" },
    { en: "Linked.", zh: "已关联。" },
    { en: "Patreon linked. We don't see a pledge on this account yet. If you just pledged, it can take a moment.", zh: "已关联 Patreon。我们还没有看到此账户的赞助记录。如果你刚完成赞助，可能需要稍候片刻。" },
    { en: "That Patreon account is already linked to another Endstep account.", zh: "该 Patreon 账户已关联另一个 Endstep 账户。" },
    { en: "This account already has a different Discord linked. Unlink that one first, then link this.", zh: "此账户已关联另一个 Discord。请先解除原有绑定，再关联此账户。" },
    { en: "Patreon linking isn't available right now.", zh: "Patreon 关联功能目前不可用。" },
    { en: "That link attempt expired. Try again.", zh: "该关联请求已过期，请重试。" },
    { en: "That account is no longer available. Sign in again.", zh: "该账户已不可用，请重新登录。" },
    { en: "Link cancelled.", zh: "已取消关联。" },
    { en: "Something went wrong linking that account. Try again.", zh: "关联该账户时出错，请重试。" },
    { en: "Could not load your account. Reload the page to try again.", zh: "无法加载你的账户。请刷新页面后重试。" },
    { en: "Unlink", zh: "解除关联" },
    { en: "Set a password first, or you'd have no way in.", zh: "请先设置密码，否则之后将无法登录。" },
    { en: "Open Patreon", zh: "打开 Patreon" },
    { en: "Adjust framing", zh: "调整裁剪" },
    { en: "Linked. You can sign in with Discord or your password.", zh: "已关联。你可以使用 Discord 或密码登录。" },
    { en: "Linked. Set a password before you unlink it.", zh: "已关联。解除关联前请先设置密码。" },
    { en: "Your mark:", zh: "你的标记：" },
    { en: "Linked. No pledge showing yet.", zh: "已关联，但尚未显示赞助记录。" },
    { en: "Check pledge", zh: "检查赞助" },
    { en: "Discord and Patreon", zh: "Discord 与 Patreon" },
    { en: "Couldn't load your linked accounts.", zh: "无法加载已关联的账户。" },
    { en: "Delete account…", zh: "删除账户…" },
    { en: "Not available", zh: "不可用" },
    { en: "On an iPhone or iPad, from Safari.", zh: "在 iPhone 或 iPad 上，可通过 Safari 操作。" },
    { en: "in Safari's toolbar.", zh: "Safari 的工具栏中。" },
    { en: "Choosing a name for a guest account runs the same quick check as creating an account.", zh: "为访客账户设置名称时，会执行与创建账户相同的快速检查。" },
    { en: "Take this name", zh: "使用此名称" },
    { en: "Your other devices are signed out.", zh: "你的其他设备已退出登录。" },
    { en: "Then you can also sign in with your name.", zh: "之后也可以使用该名称登录。" },
    { en: "Forgot it? Confirm with Discord instead", zh: "忘记了？改用 Discord 确认身份" },
    { en: "Could not load your account. Close Settings and open it again to try again.", zh: "无法加载你的账户。请关闭设置后重新打开并重试。" },
    { en: "Press a key…", zh: "请按键…" },
    { en: "Esc cancels", zh: "Esc 取消" },
    { en: "On an iPhone or iPad, silent mode silences Endstep too.", zh: "在 iPhone 或 iPad 上，静音模式也会让 Endstep 没有声音。" },
    // ── Live-page audit: deck building, deck editor and deck picker ────────────
    { en: "Loading pool…", zh: "正在加载牌池…" },
    { en: "No pool found. Deck building opens after a completed draft or a sealed pool.", zh: "未找到牌池。完成轮抽或获得现开牌池后才能构筑套牌。" },
    { en: "Waiting for your opponent. The game starts as soon as they submit theirs.", zh: "正在等待对手。对手提交套牌后，对局会立即开始。" },
    { en: "To the tables", zh: "前往牌桌" },
    { en: "This table is gone", zh: "此牌桌已不存在" },
    { en: "to register", zh: "登记", where: ".es-bd" },
    { en: "time is up", zh: "时间到", where: ".es-bd" },
    { en: "In your sideboard", zh: "在你的备牌中" },
    { en: "In your deck", zh: "在你的套牌中" },
    { en: "Use this printing in future decks", zh: "今后的套牌使用此印刷版本" },
    { en: "Remove the preferred printing", zh: "取消偏好的印刷版本" },
    { en: "other spells", zh: "其他咒语" },
    { en: "Nothing in your deck yet. Move cards in from the sideboard.", zh: "你的套牌中还没有牌。请将牌从备牌移入。" },
    { en: "Every card of your pool is in the deck.", zh: "你牌池中的每张牌都已在套牌中。" },
    { en: "out of this deck", zh: "移出此套牌" },
    { en: "Show it", zh: "显示它" },
    { en: "Build a deck of at least 40 cards from your pool and save it, then find your matches from Limited. There is no clock.", zh: "从牌池中构筑至少 40 张牌的套牌并保存，然后在“限制赛”中寻找对局。此处不限时。" },
    { en: "Draft complete.", zh: "轮抽已完成。" },
    { en: "Close the draft complete note", zh: "关闭轮抽完成提示" },
    { en: "in your original", zh: "在你的原始", where: ".es-bd" },
    { en: "left out of this deck.", zh: "未放入此套牌。", where: ".es-bd" },
    { en: "Keep this build in your decks; every card comes with it.", zh: "请将此构筑保存在套牌中；所有卡牌都会一并保存。" },
    { en: "Tournament registration is closed.", zh: "赛事登记已关闭。" },
    { en: "Your deck", zh: "你的套牌", where: [".es-bd", ".es-rd"] },
    { en: "40 or more", zh: "至少 40 张" },
    { en: "Colours", zh: "颜色" },
    { en: "Search by name — pick the card to seat it on the throne.", zh: "按牌名搜索，然后选择卡牌放到王座上。" },
    { en: "Throne empty", zh: "王座为空" },
    { en: "Choose ·", zh: "选择 ·" },
    { en: "or drag a card here", zh: "或将卡牌拖到这里" },
    { en: "Done →", zh: "完成 →" },
    { en: "Add card", zh: "添加卡牌" },
    { en: "Use default art", zh: "使用默认插画" },
    { en: "Previous card", zh: "上一张牌" },
    { en: "Next card", zh: "下一张牌" },
    { en: "Not the companion", zh: "不作为行侣" },
    { en: "was not found. It may have been deleted.", zh: "未找到。它可能已被删除。" },
    { en: "Fix it", zh: "修正" },
    { en: "Replace it", zh: "替换" },
    { en: "Remove it", zh: "移除" },
    { en: "Choose one", zh: "选择一项" },
    { en: "Not implemented yet", zh: "尚未实现" },
    { en: "could not be checked: Scryfall may be down for a moment. Nothing was removed from your list.", zh: "无法检查：Scryfall 可能暂时不可用。你的牌表没有被移除任何牌。" },
    { en: "Trying…", zh: "正在尝试…" },
    { en: "is empty.", zh: "为空。" },
    { en: "is empty. Add a card above to put it here.", zh: "为空。请在上方添加卡牌。" },
    { en: "This was not found. It may have been deleted.", zh: "未找到。它可能已被删除。" },
    { en: "Empty. Choose", zh: "为空。请选择" },
    { en: "beside Add to, or move a card here.", zh: "旁的“添加到”，或将一张牌移到这里。" },
    { en: "No card here matches “", zh: "这里没有匹配“" },
    { en: "In this cube", zh: "在此 Cube 中" },
    { en: "Points in", zh: "点数：" },
    { en: "Base", zh: "基础" },
    { en: "Replace the", zh: "替换", where: ".es-ed-page" },
    { en: "Importing puts the", zh: "导入会将", where: ".es-ed-page" },
    { en: "in place of the", zh: "替换原先的", where: ".es-ed-page" },
    { en: "Choose your deck.", zh: "选择你的套牌。" },
    { en: "Gathering your library…", zh: "正在整理你的牌库…" },
    { en: "Submit Deck", zh: "提交套牌" },
    { en: "updated", zh: "已更新" },
    { en: "Awaiting opponent…", zh: "等待对手…" },
    { en: "Your deck is submitted. The duel begins when your opponent picks theirs.", zh: "你的套牌已提交。对手选好套牌后即开始对局。" },
    { en: "Which deck", zh: "哪个套牌" },
    { en: "Now", zh: "当前" },
    { en: "As you sideboarded it", zh: "按你换备后的版本" },
    { en: "Registered", zh: "已登记" },
    { en: "As you submitted it", zh: "按你提交的版本" },
    { en: "Commanders", zh: "指挥官" },
    { en: "No main deck.", zh: "没有主牌。" },
    { en: "Copied to the clipboard.", zh: "已复制到剪贴板。" },
    { en: "Couldn’t copy. Check clipboard access and try again.", zh: "无法复制。请检查剪贴板权限后重试。" },
    { en: "Copy list", zh: "复制牌表" },
    // ── Live-page audit: ranked draft and sealed runs ─────────────────────────
    { en: "Every seat is a player", zh: "每个座位都是真人牌手" },
    { en: "Your sealed pool", zh: "你的现开牌池" },
    { en: "Build", zh: "构筑", where: ".es-rd" },
    { en: "After the draft, at your own pace", zh: "轮抽结束后，按自己的节奏构筑" },
    { en: "At your own pace", zh: "按自己的节奏" },
    { en: "Confirm now", zh: "立即确认" },
    { en: "Starting", zh: "正在开始" },
    { en: "The pod is full", zh: "牌桌已满" },
    { en: "At your pod's table", zh: "在你的牌桌" },
    { en: "From your pool, no time limit", zh: "从你的牌池构筑，不限时" },
    { en: "Played", zh: "已游玩" },
    { en: "Confirm to start", zh: "确认开始" },
    { en: "Looking", zh: "正在寻找" },
    { en: "Closest rating first, then wider", zh: "优先同分，其次扩大范围" },
    { en: "Up next", zh: "下一场" },
    { en: "Starts when you find a match", zh: "找到对手后开始" },
    { en: "Not played", zh: "未游玩" },
    { en: "Your Limited rating moves once, when the run ends.", zh: "限制赛评分只会在整轮结束时变动一次。" },
    { en: "Your Limited rating moves once, when the run ends. Leaving a run early can cost rating.", zh: "限制赛评分只会在整轮结束时变动一次。提前离开可能导致扣分。" },
    { en: "Leaving the pod is free. Once the draft starts, quitting it ends the run and can hold you out of the pod queue for a while.", zh: "在轮抽开始前离开牌桌不扣分。轮抽开始后退出会结束整轮，并可能让你暂时无法加入牌桌队列。" },
    { en: "Quitting the draft ends the run, prices its matches like leaving, and can hold you out of the pod queue for a while.", zh: "退出轮抽会结束整轮，对局按离开处理，并可能让你暂时无法加入牌桌队列。" },
    { en: "A match in progress always finishes, even past the deadline or if you leave the run.", zh: "进行中的对局总会打完，即使超过期限或你已离开此轮。" },
    { en: "When the rating is in, this run moves to Recent runs and you can start another.", zh: "评分结算后，此轮会移到“近期挑战”，你也可以开始新一轮。" },
    { en: "Play your matches by", zh: "请在此时间前完成对局：" },
    { en: "Matches not played by the deadline cost the same as leaving.", zh: "逾期未完成的对局会按离开处理。" },
    { en: "See your pool", zh: "查看你的牌池" },
    { en: "See the cards", zh: "查看卡牌" },
    { en: "Leave the pod", zh: "离开牌桌" },
    { en: "Leave run", zh: "离开此次挑战" },
    { en: "Your pool", zh: "你的牌池" },
    { en: "You can join a pod again in", zh: "你可以再次加入牌桌的时间：" },
    { en: "Join the draft", zh: "加入轮抽" },
    { en: "Start sealed", zh: "开始现开" },
    { en: "Opens your packs and starts your run.", zh: "打开你的补充包并开始此次挑战。" },
    { en: "Back to the draft", zh: "返回轮抽" },
    { en: "Stop looking", zh: "停止寻找" },
    { en: "This run ends after this match.", zh: "此轮会在本场对局后结束。" },
    { en: "Return to the match", zh: "返回对局" },
    { en: "I’m ready", zh: "我准备好了" },
    { en: "Anyone who doesn’t confirm in time loses their place.", zh: "未按时确认的牌手会失去座位。" },
    { en: "If you don’t confirm in time, you stop looking. It costs nothing.", zh: "如果你未按时确认，会停止寻找对手，不扣分。" },
    { en: "(now)", zh: "（现在）" },
    { en: "Search the cards", zh: "搜索卡牌" },
    { en: "No card matches.", zh: "没有匹配的卡牌。" },
    { en: "No ranked cube or set is open right now", zh: "当前没有开放的排位 Cube 或系列" },
    { en: "See open tables", zh: "查看公开牌桌" },
    { en: "When one opens, it will be here. Open tables are still running draft and sealed.", zh: "有新的开放后会显示在这里。公开牌桌仍在进行轮抽和现开。" },
    { en: "from your last run", zh: "来自上一次挑战" },
    { en: "rated", zh: "计分" },
    { en: "Recent runs", zh: "近期挑战" },
    { en: "Did not count", zh: "未计入" },
    { en: "Ranked run", zh: "排位挑战" },
    { en: "Keep playing", zh: "继续游玩" },
    { en: "Your run ends when the match in progress finishes.", zh: "当前对局结束后，此次挑战即结束。" },
    { en: "How leaving is rated has not been decided yet.", zh: "提前离开的评分方式尚未确定。" },
    { en: "Leave this run?", zh: "离开此次挑战？" },
    // ── Live-page audit: metagame field and deck statistics ──────────────────
    { en: "Sort decks by", zh: "套牌排序方式" },
    { en: "A to Z", zh: "按名称 A–Z" },
    { en: "Z to A", zh: "按名称 Z–A" },
    { en: "Highest first", zh: "从高到低" },
    { en: "Lowest first", zh: "从低到高" },
    { en: "No ranked season is open, so there is no season to show. Pick another window.", zh: "当前没有开放的排位赛季，因此没有可显示的赛季。请选择其他时间范围。" },
    { en: "The decks could not be loaded. The graph is still current.", zh: "无法加载套牌列表，图表仍是最新数据。" },
    { en: "Loading decks", zh: "正在加载套牌" },
    { en: "Clear filters", zh: "清除筛选" },
    { en: "Clear the search", zh: "清除搜索" },
    { en: "No decks match these filters in", zh: "在以下范围内没有符合筛选的套牌：" },
    { en: "No deck or card matches", zh: "没有匹配的套牌或卡牌" },
    { en: "No decks were played in", zh: "没有套牌出现在" },
    { en: "The next decks could not be loaded.", zh: "无法加载更多套牌。" },
    { en: "Loading more decks…", zh: "正在加载更多套牌…" },
    { en: "decks are shown.", zh: "副套牌已显示。" },
    { en: "Show decks as", zh: "套牌显示方式" },
    { en: "Meta share over time", zh: "环境占比变化" },
    { en: "Loading the graph", zh: "正在加载图表" },
    { en: "Open deck page", zh: "打开套牌页面" },
    { en: "Remove from graph", zh: "从图表中移除" },
    { en: "Add a deck", zh: "添加套牌" },
    { en: "Add a deck to the graph", zh: "将套牌添加到图表" },
    { en: "On the list", zh: "在列表中" },
    { en: "Find a deck", zh: "查找套牌" },
    { en: "played by", zh: "使用者：" },
    { en: "Formats", zh: "赛制" },
    { en: "Back to the metagame formats", zh: "返回环境赛制" },
    { en: "There is no metagame for", zh: "没有环境数据：" },
    { en: "Card type", zh: "牌张类别" },
    { en: "All types", zh: "全部类别" },
    { en: "Average game length", zh: "平均对局长度" },
    { en: "Opening hand", zh: "起始手牌" },
    { en: "Mulligan rate", zh: "调度率" },
    { en: "Average copies", zh: "平均张数" },
    { en: "In lists", zh: "入牌表率" },
    { en: "Which cards", zh: "牌张筛选" },
    { en: "Numbers", zh: "数据" },
    { en: "Who plays it", zh: "谁在使用" },
    { en: "Current window", zh: "当前时间范围" },
    { en: "Matchups", zh: "对局分布" },
    { en: "Sample list", zh: "示例牌表" },
    { en: "Brought by", zh: "使用者" },
    { en: "like the deck’s average list", zh: "与这套牌的平均牌表相近" },
    { en: "See the card table", zh: "查看牌张表格" },
    { en: "Copy main deck", zh: "复制主牌" },
    { en: "Copy decklist", zh: "复制牌表" },
    { en: "Copy captured cards", zh: "复制记录的卡牌" },
    { en: "Loading the deck", zh: "正在加载套牌" },
    { en: "Match win rate", zh: "对局胜率" },
    { en: "The deck could not be loaded.", zh: "无法加载套牌。" },
    { en: "Loading the sample list", zh: "正在加载示例牌表" },
    { en: "Loading the numbers", zh: "正在加载数据" },
    { en: "Texture", zh: "牌表构成" },
    { en: "Average game", zh: "平均对局" },
    { en: "turns", zh: "回合" },
    { en: "Mulligans", zh: "调度次数" },
    { en: "Total", zh: "总计" },
    { en: "All games", zh: "全部对局" },
    { en: "Game 1", zh: "第一局" },
    { en: "Game 2 after winning game 1", zh: "第一局获胜后的第二局" },
    { en: "Game 2 after losing game 1", zh: "第一局落败后的第二局" },
    { en: "Game 3", zh: "第三局" },
    { en: "Won the toss", zh: "赢得先后手选择" },
    { en: "Lost the toss", zh: "输掉先后手选择" },
    { en: "No cards match these filters.", zh: "没有符合筛选条件的牌。" },
    { en: "No sideboard cards in this window.", zh: "此时间范围内没有备牌。" },
    { en: "No cards in this window.", zh: "此时间范围内没有牌。" },
    { en: "copies", zh: "张" },
    { en: "With vs without", zh: "携带与未携带对比" },
    { en: "Loading more cards…", zh: "正在加载更多牌…" },
    { en: "The next cards could not be loaded.", zh: "无法加载更多牌。" },
    { en: "The cards could not be loaded.", zh: "无法加载牌张数据。" },
    { en: "Loading cards", zh: "正在加载牌张" },
    { en: "The matchups could not be loaded. The rest of the page is current.", zh: "无法加载对局分布，页面其余内容仍是最新数据。" },
    { en: "Loading matchups", zh: "正在加载对局分布" },
    { en: "Loading more archetypes…", zh: "正在加载更多套牌类型…" },
    { en: "The next archetypes could not be loaded.", zh: "无法加载更多套牌类型。" },
    { en: "Sort matchups by", zh: "对局分布排序" },
    { en: "Checking reference windows…", zh: "正在检查参考时间范围…" },
    { en: "No different public sample lists are available from these windows.", zh: "这些时间范围内没有其他公开示例牌表。" },
    { en: "Choose an example to view or copy.", zh: "选择一个示例查看或复制。" },
    { en: "Some reference windows could not be loaded.", zh: "部分参考时间范围无法加载。" },
    { en: "The clipboard is blocked. Select and copy the list.", zh: "剪贴板访问被拦截，请手动选择并复制牌表。" },
    { en: "List to show", zh: "显示的牌表" },
    { en: "These examples were released in their own windows; they do not describe this window’s most popular list.", zh: "这些示例来自各自发布的时间范围，并不代表本时间范围内最流行的牌表。" },
    { en: "This deck isn’t in the", zh: "此套牌不在" },
    { en: "It may have been merged into another deck when decks were last worked out, or the link is mistyped.", zh: "上次整理套牌时，此套牌可能已被合并到其他套牌中，或者链接有误。" },
    { en: "Back to the", zh: "返回" },
    { en: "Rating bins", zh: "评分区间" },
    { en: "Bar width", zh: "柱宽" },
    { en: "Narrower", zh: "更窄" },
    { en: "Smaller rating ranges", zh: "更小的评分区间" },
    { en: "Wider", zh: "更宽" },
    { en: "Larger rating ranges", zh: "更大的评分区间" },
    { en: "Ratings exist only on the ladder.", zh: "只有天梯对局才有评分。" },
    { en: "See rated play", zh: "查看计分对局" },
    { en: "The ratings could not be loaded.", zh: "无法加载评分。" },
    { en: "Loading ratings", zh: "正在加载评分" },
    { en: "Each player once, at their average rating before their matches in this window.", zh: "每位玩家只计一次，取其在当前时间范围内对局前的平均评分。" },
    { en: "Show ratings as", zh: "评分显示方式" },
    { en: "Chart", zh: "图表" },
    { en: "Bars", zh: "柱状图" },
    { en: "Legend", zh: "图例" },
    { en: "Lines show the likely range of each bar. Sparse ranges are combined to protect players.", zh: "线条显示各柱的估计范围。为避免暴露玩家信息，样本过少的区间会合并。" },
    { en: "Sort matchups by", zh: "对局分布排序" },
    { en: "Clear filters", zh: "清除筛选" },
    // ── Live-page audit: ordering triggered abilities and replacement effects ──
    { en: "Choose the order to resolve these abilities (first resolves first)", zh: "选择这些异能的结算顺序（排在前面的先结算）" },
    { en: "resolves first", zh: "最先结算" },
    { en: "resolves last", zh: "最后结算" },
    { en: "applies first", zh: "最先生效" },
    { en: "applies last if it still applies", zh: "若仍适用，最后生效" },
    { en: "Resolve earlier (move left)", zh: "提前结算（左移）" },
    { en: "Resolve later (move right)", zh: "延后结算（右移）" },
    { en: "Apply earlier (move left)", zh: "提前生效（左移）" },
    { en: "Apply later (move right)", zh: "延后生效（右移）" },
    { en: "Earlier (move left)", zh: "提前（左移）" },
    { en: "Later (move right)", zh: "延后（右移）" },
    { en: "is dealt damage first", zh: "最先受到伤害" },
    { en: "is dealt damage last", zh: "最后受到伤害" },
    { en: "Order Abilities", zh: "异能排序" },
    { en: "Replacement Effects", zh: "替代性效应" },
    { en: "Order Cards", zh: "卡牌排序" },
    { en: "Use this order without asking whenever these same effects meet again this game. Forget it under Auto-yields.", zh: "本局中再次遇到这些相同的效应时，沿用此顺序并不再询问。可在“自动让过”中忘记。" },
    { en: "Drag a tile or use", zh: "拖动牌块，或使用", where: "[data-order-hint]" },
    { en: "lifts it. Click, right-click", zh: "可拿起该牌块。单击、右键", where: "[data-order-hint]" },
    { en: "or", zh: "或按", where: "[data-order-hint]" },
    { en: "to read it.", zh: "查看它。", where: "[data-order-hint]" },
    { en: "Drag a tile by its grip, or use", zh: "拖动牌块的握柄，或使用其下方的", where: "[data-order-hint]" },
    { en: "under it. Tap a tile to read it.", zh: "移动牌块。点击牌块可查看它。", where: "[data-order-hint]" },
    ...formatRules,
    // ── Patterns for a few phrases that contain live numbers or names ─────────
    {
      re: /^([\d,]+) online · ([\d,]+) games$/,
      zh: (match) => `${match[1]} 人在线 · ${match[2]} 场对局`,
      where: HEAD
    },
    {
      re: /^([\d,]+) online, ([\d,]+) games in progress$/,
      zh: (match) => `${match[1]} 人在线，${match[2]} 场对局进行中`,
      where: HEAD
    },
    {
      re: /^Seats (\d+) of (\d+)$/,
      zh: (match) => `座位 ${match[1]} / ${match[2]}`
    },
    {
      re: /^(.*), no deck chosen$/,
      zh: (match) => `${formatName(match[1])}，未选择套牌`,
      where: PLAY
    },
    {
      re: /^No (.+) deck$/,
      zh: (match) => `未选择${formatName(match[1])}套牌`
    },
    {
      re: /^Find match · (\d+) formats?$/,
      zh: (match) => `开始匹配 · ${match[1]} 个赛制`
    },
    {
      re: /^(\d+) formats?$/,
      zh: (match) => `${match[1]} 个赛制`
    },
    {
      re: /^· (\d+) formats?$/,
      zh: (match) => `· ${match[1]} 个赛制`,
      where: PLAY
    },
    {
      re: /^games? matching (these|your) settings in the last (\d+) hours?$/,
      zh: (match) => `场对局在最近 ${match[2]} 小时内符合${match[1] === "these" ? "这些" : "你的"}设置`,
      where: PLAY
    },
    {
      re: /^matching (these|your) settings in the last (\d+) hours?$/,
      zh: (match) => `在最近 ${match[2]} 小时内符合${match[1] === "these" ? "这些" : "你的"}设置`,
      where: ".es-play-avail"
    },
    {
      re: /^No games? matching (these|your) settings in the last (\d+) hours?$/,
      zh: (match) => `最近 ${match[2]} 小时内没有符合${match[1] === "these" ? "这些" : "你的"}设置的对局`,
      where: PLAY
    },
    {
      re: /^(.+) terms: (.+)\. Change$/,
      zh: (match) => `${formatName(match[1])}条件：${formatTermNames(match[2])}。更改`,
      where: PLAY
    },
    {
      re: /^·\s*(?!\s*(?:ends in \d+ days?|final standings|in \d+ (?:d|h|min)\b))(.+)$/,
      zh: (match) => `· ${formatName(match[1])}`
    },
    {
      re: /^Choose a (.+) deck$/,
      zh: (match) => `选择${formatName(match[1])}套牌`,
      where: PLAY
    },
    {
      re: /^Pin (.+) to Play$/,
      zh: (match) => `将${formatName(match[1])}固定到“对战”`,
      where: PLAY
    },
    {
      re: /^(.+), rated, ([\d,]+) decks played$/,
      zh: (match) => `${formatName(match[1])}，排位，已进行 ${match[2]} 场对局`,
      where: MG
    },
    {
      re: /^(.+), ([\d,]+) decks played$/,
      zh: (match) => `${formatName(match[1])}，已进行 ${match[2]} 场对局`,
      where: MG
    },
    {
      re: /^The last 30 days · (\d+) formats, most played first$/,
      zh: (match) => `近 30 天 · ${match[1]} 种赛制，按对局数排序`,
      where: MG
    },
    {
      re: /^Friends (\d+) online$/,
      zh: (match) => `好友 ${match[1]} 人在线`,
      where: PLAY
    },
    {
      re: /^(\d+) online$/,
      zh: (match) => `${match[1]} 人在线`
    },
    {
      re: /^Sideboarding for game (\d+)$/,
      zh: (match) => `正在为第 ${match[1]} 局调整备牌`,
      where: GAME
    },
    {
      re: /^Turn (\d+)$/,
      zh: (match) => `第 ${match[1]} 回合`,
      where: GAME
    },
    {
      re: /^Stop (.+) \((your|opponent's) turn\)$/,
      zh: (match) => `设置停顿：${match[2] === "your" ? "我的回合" : "对手回合"} · ${phaseName(match[1])}`,
      where: GAME
    },
    {
      re: /^(Untap|Upkeep|Draw|Main 1|Begin Combat|Attackers|Blockers|1st Strike|Damage|End Combat|Main 2|End Step|Cleanup) on (your|the opponent's) turn$/,
      zh: (match) => `${match[2] === "your" ? "我的回合" : "对手回合"} · ${phaseName(match[1])}`
    },
    {
      re: /^(\d+) cards in deck$/,
      zh: (match) => `${match[1]} 张牌在牌库`,
      where: GAME
    },
    {
      re: /^(\d+) cards in hand$/,
      zh: (match) => `${match[1]} 张手牌`,
      where: GAME
    },
    {
      re: /^Keep (\d+)$/,
      zh: (match) => `保留 ${match[1]} 张`,
      where: GAME
    },
    {
      re: /^Keep this (\d+)-card hand, or mulligan\?$/,
      zh: (match) => `保留这 ${match[1]} 张起手牌，还是调度？`,
      where: GAME
    },
    {
      re: /^Mana value (\d+)\+?$/,
      zh: (match) => `法术力值 ${match[1]}${match[0].includes("+") ? " 或以上" : ""}`
    },
    {
      re: /^Mana value (\d+) or more$/,
      zh: (match) => `法术力值 ${match[1]} 或以上`
    },
    {
      re: /^No (.+) tables open\.$/,
      zh: (match) => `当前没有开放的${formatName(match[1])}牌桌。`,
      where: PLAY
    },
    {
      re: /^(\d+) mana$/,
      zh: (match) => `${match[1]} 点法术力`
    },
    {
      re: /^Remove one .+$/,
      zh: () => "移除一张牌",
      where: DECK
    },
    {
      re: /^Add one .+$/,
      zh: () => "添加一张牌",
      where: DECK
    },
    {
      re: /^Change printing of .+$/,
      zh: () => "更改印刷版本",
      where: DECK
    },
    {
      re: /^Double-click to move to “(.+)”$/,
      zh: (match) => `双击移到“${zoneName(match[1])}”`,
      where: DECK
    },
    {
      re: /^Create custom stack (before|after) (.+)$/,
      zh: (match) => `在${stackLabel(match[2])}${match[1] === "before" ? "前" : "后"}创建自定义分组`,
      where: DECK
    },
    {
      re: /^Mana cost: (.+)$/,
      zh: (match) => `法术力费用：${colorName(match[1])}`
    },
    {
      re: /^Set format for (.+)$/,
      zh: (match) => `为 ${deckName(match[1])} 设置赛制`,
      where: ".es-lib-setfmt, .es-dp-set"
    },
    {
      re: /^Open (.+), (.+)$/,
      zh: (match) => `打开 ${deckName(match[1])}，${match[2] === "no format" ? "未设置赛制" : formatName(match[2])}`,
      where: ".es-lib-go"
    },
    {
      re: /^More for (.+)$/,
      zh: (match) => `${deckName(match[1])} 的更多操作`,
      where: ".es-lib-dots"
    },
    {
      re: /^Every (deck|cube), its folder named on each$/i,
      zh: (match) => match[1].toLowerCase() === "deck" ? "每个套牌名称后标出所属文件夹" : "每个 Cube 名称后标出所属文件夹"
    },
    {
      re: /^New (deck|cube) here$/i,
      zh: (match) => match[1].toLowerCase() === "deck" ? "在此新建套牌" : "在此新建 Cube"
    },
    {
      re: /^View and sort: (in folders|one list), (.+)$/,
      zh: (match) => `查看与排序：${match[1] === "in folders" ? "文件夹中" : "单列表"}，${sortOrderName(match[2])}`
    },
    {
      re: /^Show (\d+) more in (.+)$/,
      zh: (match) => `在“${match[2]}”中再显示 ${match[1]} 个`,
      where: ".es-lib-more"
    },
    {
      re: /^Show (\d+) more$/,
      zh: (match) => `再显示 ${match[1]} 个`,
      where: ".es-lib-more"
    },
    {
      re: /^Not legal in (.+) · (\d+) issues?$/,
      zh: (match) => `在${formatName(match[1])}中不合法 · ${match[2]} 个问题`
    },
    {
      re: /^(\d+) issues?$/,
      zh: (match) => `${match[1]} 个问题`
    },
    {
      re: /^No (deck|cube) or card matches [“"](.+)[”"]\.$/,
      zh: (match) => {
        const noun = match[1].toLowerCase() === "deck" ? "套牌" : " Cube ";
        return `没有匹配“${match[2]}”的${noun}或卡牌。`;
      }
    },
    {
      re: /^No (deck|cube) is called [“"](.+)[”"], and the search inside your \1s did not answer\. Try again in a moment\.$/i,
      zh: (match) => {
        if (match[1].toLowerCase() === "deck") {
          return `没有名为“${match[2]}”的套牌，且搜索你的套牌内容没有响应。请稍后重试。`;
        }
        return `没有名为“${match[2]}”的 Cube，且搜索你的 Cube 内容没有响应。请稍后重试。`;
      }
    },
    {
      re: /^No card matches [“"](.+)[”"]\.$/,
      zh: (match) => `没有匹配“${match[1]}”的卡牌。`
    },
    {
      re: /^Export (.+)$/,
      zh: (match) => `导出 ${match[1]}`
    },
    {
      re: /^This deck is empty\.$/,
      zh: () => "此套牌为空。"
    },
    {
      re: /^This cube is empty\.$/,
      zh: () => "此 Cube 为空。"
    },
    {
      re: /^It replaces the ([\d,]+) cards? in this cube\.$/,
      zh: (match) => `这会替换此 Cube 中的 ${match[1]} 张牌。`
    },
    {
      re: /^Replaces the ([\d,]+) cards? in this cube$/,
      zh: (match) => `替换此 Cube 中的 ${match[1]} 张牌`
    },
    {
      re: /^The (.+) deck came through empty\.$/,
      zh: (match) => `读取到的 ${match[1]} 套牌为空。`
    },
    {
      re: /^Nothing here reads as a card list: one card per line, like [“"](.+)[”"]\.$/,
      zh: (match) => `这里没有可识别的牌表：每行一张牌，例如“${match[1]}”。`
    },
    {
      re: /^One card per line, like [“"](.+)[”"]\. A line saying [“"]Sideboard[”"] starts the sideboard\.$/,
      zh: (match) => `每行一张牌，例如“${match[1]}”。以“Sideboard”开头的一行表示备牌。`
    },
    {
      re: /^One card per line, like [“"](.+)[”"]\.$/,
      zh: (match) => `每行一张牌，例如“${match[1]}”。`
    },
    {
      re: /^Move 1 to the (sideboard|main deck)$/i,
      zh: (match) => `将 1 张移到${match[1].toLowerCase() === "sideboard" ? "备牌" : "主牌"}`
    },
    {
      re: /^Move all (\d+) to the (sideboard|main deck)$/i,
      zh: (match) => `将全部 ${match[1]} 张移到${match[2].toLowerCase() === "sideboard" ? "备牌" : "主牌"}`
    },
    {
      re: /^Move 1 to (side|main)$/i,
      zh: (match) => `移 1 张到${match[1].toLowerCase() === "side" ? "备牌" : "主牌"}`
    },
    {
      re: /^All (\d+) to (side|main)$/i,
      zh: (match) => `全部 ${match[1]} 张到${match[2].toLowerCase() === "side" ? "备牌" : "主牌"}`
    },
    {
      re: /^Remove from the (deck|sideboard|cube)$/i,
      zh: (match) => `从${match[1].toLowerCase() === "deck" ? "套牌" : match[1].toLowerCase() === "sideboard" ? "备牌" : " Cube"}中移除`
    },
    {
      re: /^Remove all (\d+) from the cube$/i,
      zh: (match) => `从 Cube 中移除全部 ${match[1]} 张`
    },
    {
      re: /^Remove all (\d+) from the (deck|sideboard)$/i,
      zh: (match) => `从${match[2].toLowerCase() === "deck" ? "套牌" : "备牌"}中移除全部 ${match[1]} 张`
    },
    {
      re: /^Remove all (\d+)$/,
      zh: (match) => `全部移除 ${match[1]} 张`
    },
    {
      re: /^(\d+) in the (main deck|sideboard|cube)$/i,
      zh: (match) => {
        const area = match[2].toLowerCase();
        if (area === "main deck") return `${match[1]} 张在主牌中`;
        if (area === "sideboard") return `${match[1]} 张在备牌中`;
        return `${match[1]} 张在 Cube 中`;
      }
    },
    {
      re: /^Copies of (.+)$/,
      zh: (match) => `${match[1]} 的张数`
    },
    {
      re: /^Renamed to (.+)\.$/,
      zh: (match) => `已重命名为 ${match[1]}。`,
      where: ".es-toast-m"
    },
    {
      re: /^Duplicated (.+)\.$/,
      zh: (match) => `已创建 ${match[1]} 的副本。`,
      where: ".es-toast-m"
    },
    {
      re: /^Deleted (.+)\.$/,
      zh: (match) => `已删除 ${match[1]}。`,
      where: ".es-toast-m"
    },
    {
      re: /^Moved (\d+ )?(.+) to the (sideboard|deck)\. Undo with (.+)\.$/,
      zh: (match) => `已将 ${match[1] ? `${match[1].trim()} 张 ` : ""}${match[2]} 移到${moveDestination(match[3])}。可按 ${match[4]} 撤销。`,
      where: TOAST
    },
    {
      re: /^Moved (\d+ )?(.+) to the (sideboard|deck)\.$/,
      zh: (match) => `已将 ${match[1] ? `${match[1].trim()} 张 ` : ""}${match[2]} 移到${moveDestination(match[3])}。`,
      where: TOAST
    },
    {
      re: /^Moved (.+) to (.+)\. Undo with (.+)\.$/,
      zh: (match) => `已将 ${match[1]} 移到 ${moveDestination(match[2])}。可按 ${match[3]} 撤销。`,
      where: TOAST
    },
    {
      re: /^Moved (.+) to (.+)\.$/,
      zh: (match) => `已将 ${match[1]} 移到 ${moveDestination(match[2])}。`,
      where: TOAST
    },
    {
      re: /^Moved (.+)\. Undo with (.+)\.$/,
      zh: (match) => `已移动 ${match[1]}。可按 ${match[2]} 撤销。`,
      where: TOAST
    },
    {
      re: /^Moved (.+)\.$/,
      zh: (match) => `已移动 ${match[1]}。`,
      where: TOAST
    },
    {
      re: /^(.+) could not be moved\.$/,
      zh: (match) => `无法移动 ${match[1]}。`,
      where: ".es-toast-m"
    },
    {
      re: /^(.+) could not be renamed\.$/,
      zh: (match) => `无法重命名 ${match[1]}。`,
      where: ".es-toast-m"
    },
    {
      re: /^(.+) could not be duplicated\.$/,
      zh: (match) => `无法创建 ${match[1]} 的副本。`,
      where: ".es-toast-m"
    },
    {
      re: /^(.+) could not be read\.$/,
      zh: (match) => `无法读取 ${match[1]}。`,
      where: ".es-toast-m"
    },
    {
      re: /^The format of (.+) could not be set\.$/,
      zh: (match) => `无法为 ${match[1]} 设置赛制。`,
      where: ".es-toast-m"
    },
    {
      re: /^Imported ([\d,]+) cards? from Cube Cobra\.$/,
      zh: (match) => `已从 Cube Cobra 导入 ${match[1]} 张牌。`,
      where: ".es-toast-m"
    },
    {
      re: /^(.+) is now (.+)\.$/,
      zh: (match) => {
        const format = formatName(match[2]);
        const separator = /^[A-Za-z0-9]/.test(format) ? " " : "";
        return `已将 ${match[1]} 的赛制设为${separator}${format}。`;
      },
      where: ".es-toast-m"
    },
    {
      re: /^(.+) has no format\.$/,
      zh: (match) => `已清除 ${match[1]} 的赛制标签。`,
      where: ".es-toast-m"
    },
    {
      re: /^Options for (.+)$/,
      zh: (match) => `${match[1]} 的选项`
    },
    {
      re: /^Folder (.+)$/,
      zh: (match) => `文件夹 ${match[1]}`
    },
    {
      re: /^Move (.+) to$/,
      zh: (match) => `将 ${match[1]} 移到`
    },
    {
      re: /^Move (.+) into$/,
      zh: (match) => `将 ${match[1]} 移到`
    },
    {
      re: /^Move (.+)$/,
      zh: (match) => `移动 ${match[1]}`
    },
    {
      re: /^Format of (.+)$/,
      zh: (match) => `${match[1]} 的赛制`
    },
    {
      re: /^Cover for (.+)$/,
      zh: (match) => `${match[1]} 的封面`
    },
    {
      re: /^(.+), rename$/,
      zh: (match) => `重命名 ${deckName(match[1])}`,
      where: ".es-name-btn"
    },
    {
      re: /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2}), (\d{4})$/i,
      zh: (match) => `${match[3]}年${MONTH_NAMES.get(match[1].toLowerCase())}月${match[2]}日`
    },
    {
      re: /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})$/i,
      zh: (match) => `${MONTH_NAMES.get(match[1].toLowerCase())}月${match[2]}日`
    },
    {
      re: /^(\d+) min clock · (\d+) free mulligans?$/,
      zh: (match) => `${match[1]} 分钟计时 · ${match[2]} 次免费调度`
    },
    {
      re: /^no clock · (\d+) free mulligans?$/,
      zh: (match) => `不设计时 · ${match[1]} 次免费调度`
    },
    {
      re: /^(\d+) of (\d+) seats taken\.?$/,
      zh: (match) => `${match[2]} 个座位中已占用 ${match[1]} 个`
    },
    {
      re: /^Add a card, e\.g\. .+$/,
      zh: () => "按英文牌名添加牌，例如：4 张牌"
    },
    {
      re: /^No card is called “(.+)”\. Which one is it\?$/,
      zh: (match) => `没有名为“${match[1]}”的牌。你指的是哪一张？`
    },
    {
      re: /^Fix unresolved card (.+)$/,
      zh: (match) => `修正无法解析的牌：${match[1]}`
    },
    {
      re: /^You have won the coin toss, (.+)\. Would you like to play or draw\?$/,
      zh: (match) => `你赢得了抛硬币，${match[1]}。你想先手还是后手？`
    },
    {
      re: /^Game started\. (.+) goes first\.$/,
      zh: (match) => `对局开始。${match[1]} 先手。`
    },
    {
      re: /^(.+): Kept (\d+)$/,
      zh: (match) => `${match[1]}：保留 ${match[2]} 张`
    },
    {
      re: /^(.+) has kept a hand of (\d+) cards$/,
      zh: (match) => `${match[1]} 保留了 ${match[2]} 张手牌`
    },
    {
      re: /^(\d+) life$/,
      zh: (match) => `${match[1]} 点生命`
    },
    {
      re: /^Graveyard \((\d+)\)$/,
      zh: (match) => `坟墓场（${match[1]}）`
    },
    {
      re: /^Exile \((\d+)\)$/,
      zh: (match) => `放逐区（${match[1]}）`
    },
    {
      re: /^Open library \((\d+) cards?\)$/,
      zh: (match) => `打开牌库（${match[1]} 张牌）`
    },
    {
      re: /^View (.+)'s profile$/,
      zh: (match) => `查看 ${match[1]} 的个人资料`
    },
    {
      re: /^Current phase: (.+)$/,
      zh: (match) => `当前阶段：${phaseName(match[1])}`
    },
    {
      re: /^Turn (\d+), your turn$/,
      zh: (match) => `第 ${match[1]} 回合，你的回合`
    },
    {
      re: /^Opponent's turn, turn (\d+)$/,
      zh: (match) => `对手回合，第 ${match[1]} 回合`
    },
    {
      re: /^Your turn, turn (\d+), active player (.+)$/,
      zh: (match) => `第 ${match[1]} 回合，你的回合，${activePlayerLabel(match[2])}`
    },
    {
      re: /^Auto-pass priority until your next combat\. Can be pre-queued while waiting\. \(([^,]+), Esc to cancel\)$/,
      zh: (match) => `自动让过优先权，直到你的下一个战斗阶段。等待时也可以预先排队。（${match[1]}，Esc 取消）`
    },
    {
      re: /^Auto-pass priority until the end of this turn\. \(([^,]+), Esc to cancel\)$/,
      zh: (match) => `自动让过优先权，直到本回合结束。（${match[1]}，Esc 取消）`
    },
    {
      re: /^Auto-pass priority until the start of your next turn\. \(([^,]+), Esc to cancel\)$/,
      zh: (match) => `自动让过优先权，直到你的下个回合开始。（${match[1]}，Esc 取消）`
    },
    {
      re: /^Auto-pass priority to the end step of the turn right before yours \(the last window before your untap\)\. Works in 2\/3\/4-player games\. \(([^,]+), Esc to cancel\)$/,
      zh: (match) => `自动让过优先权，直到你回合前那个回合的结束步骤（你重置前的最后一个窗口）。适用于 2/3/4 人对局。（${match[1]}，Esc 取消）`
    },
    {
      re: /^Auto-pass priority until an opponent casts a spell, activates or triggers an ability, attacks, or the nearest end step arrives, whichever comes first\. \(([^,]+), Esc to cancel\)$/,
      zh: (match) => `自动让过优先权，直到对手施放咒语、起动或触发异能、攻击，或最近的结束步骤到来，以先发生者为准。（${match[1]}，Esc 取消）`
    },
    // ── Live-page audit: dynamic counts, ranks, dates and ranges ──────────────
    {
      re: /^(\d+) of (\d+)$/,
      zh: (match) => `${match[1]} / ${match[2]}`
    },
    {
      re: /^([\d,]+) cards?$/,
      zh: (match) => `${match[1]} 张牌`
    },
    {
      re: /^([\d,]+) decks?$/,
      zh: (match) => `${match[1]} 副套牌`
    },
    {
      re: /^(.+) · (\d+) decks?$/,
      zh: (match) => `${formatName(match[1])} · ${match[2]} 副套牌`
    },
    {
      re: /^Begin with (.+)$/,
      zh: (match) => `以 ${deckName(match[1])} 开始`
    },
    {
      re: /^([\d,]+) players?$/,
      zh: (match) => `${match[1]} 名玩家`
    },
    {
      re: /^([\d,]+) left$/,
      zh: (match) => `剩余 ${match[1]} 个名额`,
      where: [".tn-cards", ".tn-list", ".tn-ev"]
    },
    {
      re: /^(\d+) of (\d+) places taken$/,
      zh: (match) => `已占 ${match[1]}/${match[2]} 个名额`,
      where: [".tn-cards", ".tn-list", ".tn-ev"]
    },
    {
      re: /^Finished (\d+)$/,
      zh: (match) => `已结束 ${match[1]}`,
      where: [".tn-cards", ".tn-list", ".tn-more"]
    },
    {
      re: /^Round (\d+)$/,
      zh: (match) => `第 ${match[1]} 轮`,
      where: [".tn-cards", ".tn-list", ".tn-ev", ".es-tbl"]
    },
    {
      re: /^Round (\d+) of (\d+)$/,
      zh: (match) => `第 ${match[1]} 轮，共 ${match[2]} 轮`,
      where: [".tn-cards", ".tn-list", ".tn-ev", ".es-tbl"]
    },
    {
      re: /^Not on (.+)'s friends list$/,
      zh: (match) => `不在 ${match[1]} 的好友列表中`,
      where: [".tn-cards", ".tn-list", ".tn-ev"]
    },
    {
      re: /^Not on (.+)’s friends list$/,
      zh: (match) => `不在 ${match[1]} 的好友列表中`,
      where: [".tn-cards", ".tn-list", ".tn-ev"]
    },
    {
      re: /^Swiss rounds by turnout(?:, top (\d+))?$/,
      zh: (match) => `按人数决定瑞士轮轮数${match[1] ? `，取前 ${match[1]} 名` : ""}`,
      where: [".tn-cards", ".tn-list", ".tn-ev"]
    },
    {
      re: /^(\d+) Swiss rounds(?:, top (\d+))?$/,
      zh: (match) => `${match[1]} 轮瑞士轮${match[2] ? `，取前 ${match[2]} 名` : ""}`,
      where: [".tn-cards", ".tn-list", ".tn-ev"]
    },
    {
      re: /^Bo(\d) · (\d+) Swiss rounds(?:, top (\d+))?$/,
      zh: (match) => `BO${match[1]} · ${match[2]} 轮瑞士轮${match[3] ? `，取前 ${match[3]} 名` : ""}`
    },
    {
      re: /^Bo(\d) · Swiss rounds by turnout(?:, top (\d+))?$/,
      zh: (match) => `BO${match[1]} · 按人数决定瑞士轮轮数${match[2] ? `，取前 ${match[2]} 名` : ""}`
    },
    {
      re: /^(\d+) rated (.+) matches of (\d+)$/,
      zh: (match) => `已完成 ${match[1]}/${match[3]} 场${formatName(match[2])}计分对局`,
      where: [".tn-cards", ".tn-list", ".tn-ev"]
    },
    {
      re: /^(.+) ladder$/,
      zh: (match) => `${formatName(match[1])}天梯`,
      where: ".es-lb-title"
    },
    {
      re: /^There is no ranked ladder for (.+)\.$/,
      zh: (match) => `没有排位天梯：${formatName(match[1])}。`
    },
    {
      re: /^There is no metagame for (.+)\.$/,
      zh: (match) => `没有${formatName(match[1])}的环境数据。`
    },
    {
      re: /^Season (\d+)$/,
      zh: (match) => `第 ${match[1]} 赛季`,
      where: [".es-lb", ".es-pf"]
    },
    {
      re: /^(?:· )?ends in (\d+) days?$/,
      zh: (match) => `还剩 ${match[1]} 天`,
      where: [".es-lb", ".es-pf"]
    },
    {
      re: /^(?:· )?final standings$/,
      zh: () => " · 最终排名",
      where: ".es-lb"
    },
    {
      re: /^(?:· )?final standings$/,
      zh: () => " · 最终排名",
      where: ".es-pf"
    },
    {
      re: /^Season (\d+) · placed players by rank, then provisional players by (.+) score$/,
      zh: (match) => `第 ${match[1]} 赛季 · 已上榜玩家按名次排列，暂定玩家按${match[2] === "ranked" ? "排位" : "天梯"}分排列`,
      where: ".es-lb"
    },
    {
      re: /^Season (\d+) · highest (.+) first$/,
      zh: (match) => `第 ${match[1]} 赛季 · 按${match[2] === "ranked" ? "排位" : "天梯"}分从高到低排列`,
      where: ".es-lb"
    },
    {
      re: /^(\d+) wins?, (\d+) losses?(?:, (\d+) draws?)?$/,
      zh: (match) => `${match[1]} 胜，${match[2]} 负${match[3] ? `，${match[3]} 平` : ""}`,
      where: [".es-lb", ".es-pf", ".tn-ev"]
    },
    {
      re: /^Last (\d+)$/,
      zh: (match) => `最近 ${match[1]} 场`,
      where: [".es-lb", ".es-pf"]
    },
    {
      re: /^([\d,]+)–([\d,]+) of ([\d,]+)$/,
      zh: (match) => `第 ${match[1]}–${match[2]} 名，共 ${match[3]} 名`,
      where: ".es-lb"
    },
    {
      re: /^Season (\d+) · (.+) to (.+) · ends in (\d+) days(?: · ([\d,]+) ranked)?$/,
      zh: (match) => `第 ${match[1]} 赛季 · ${match[2]} 至 ${match[3]} · 还剩 ${match[4]} 天${match[5] ? ` · ${match[5]} 人排位` : ""}`,
      where: ".es-lb"
    },
    {
      re: /^Season (\d+) · (.+) to (.+) · final(?: · ([\d,]+) ranked)?$/,
      zh: (match) => `第 ${match[1]} 赛季 · ${match[2]} 至 ${match[3]} · 已结束${match[4] ? ` · ${match[4]} 人排位` : ""}`,
      where: ".es-lb"
    },
    {
      re: /^Rank (\d+):$/,
      zh: (match) => `第 ${match[1]} 名：`,
      where: [".es-lb", ".es-pf"]
    },
    {
      re: /^Last (\d+), oldest first: ((?:win|loss|draw)(?:, (?:win|loss|draw))*)$/,
      zh: (match) => {
        const names = { win: "胜", loss: "负", draw: "平" };
        return `最近 ${match[1]} 场（由远到近）：${match[2].split(", ").map((item) => names[item] ?? item).join("、")}`;
      },
      where: [".es-lb", ".es-pf"]
    },
    {
      re: /^([\d,]+)–([\d,]+) of ([\d,]+) · (\d+) a page$/,
      zh: (match) => `第 ${match[1]}–${match[2]} 名，共 ${match[3]} 名 · 每页 ${match[4]} 名`,
      where: ".es-lb"
    },
    {
      re: /^([\d,]+) of ([\d,]+) games kept$/,
      zh: (match) => `已保留 ${match[1]}/${match[2]} 场对局`,
      where: ".es-hs"
    },
    {
      re: /^(\d+) Rated Matches$/,
      zh: (match) => `完成 ${match[1]} 场计分对局`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) of (\d+) counted matches$/,
      zh: (match) => `已计入 ${match[1]}/${match[2]} 场`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) \/ (\d+) counted matches$/,
      zh: (match) => `已计入 ${match[1]}/${match[2]} 场`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) of (\d+) counted wins$/,
      zh: (match) => `已计入 ${match[1]}/${match[2]} 场胜利`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) \/ (\d+) counted wins$/,
      zh: (match) => `已计入 ${match[1]}/${match[2]} 场胜利`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) of (\d+) counted games$/,
      zh: (match) => `已计入 ${match[1]}/${match[2]} 局`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) \/ (\d+) counted games$/,
      zh: (match) => `已计入 ${match[1]}/${match[2]} 局`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) of (\d+) hours$/,
      zh: (match) => `已游玩 ${match[1]}/${match[2]} 小时`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) \/ (\d+) hours$/,
      zh: (match) => `已游玩 ${match[1]}/${match[2]} 小时`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) Hours Played$/,
      zh: (match) => `游玩 ${match[1]} 小时`,
      where: ".es-pf"
    },
    {
      re: /^(.+) to (.+) · ends in (\d+) days$/,
      zh: (match) => `${match[1]} 至 ${match[2]} · 还剩 ${match[3]} 天`,
      where: ".es-lb"
    },
    {
      re: /^(.+) to (.+) · final$/,
      zh: (match) => `${match[1]} 至 ${match[2]} · 已结束`,
      where: ".es-lb"
    },
    {
      re: /^Best of (\d+)$/,
      zh: (match) => {
        return `BO${match[1]}`;
      }
    },
    {
      re: /^(.+)'s profile$/,
      zh: (match) => `${match[1]} 的个人资料`,
      where: GAME
    },
    {
      re: /^(.+)’s profile$/,
      zh: (match) => `${match[1]} 的个人资料`,
      where: GAME
    },
    {
      re: /^Replays of your last ([\d,]+) games from the past (\d+) days \(a best-of-three is two or three games\)\.$/,
      zh: (match) => `保留你过去 ${match[2]} 天内最近 ${match[1]} 场对局的回放（三局两胜按两到三场计算）。`,
      where: ".es-hs"
    },
    {
      re: /^Replays of your last ([\d,]+) games \(a best-of-three is two or three games\)\.$/,
      zh: (match) => `保留你最近 ${match[1]} 场对局的回放（三局两胜按两到三场计算）。`,
      where: ".es-hs"
    },
    {
      re: /^(\d+) to (\d+), or empty for no clock$/,
      zh: (match) => `${match[1]} 至 ${match[2]}，留空则不计时`,
      where: ".tn-fm"
    },
    {
      re: /^(\d+) to (\d+), or empty for unlimited$/,
      zh: (match) => `${match[1]} 至 ${match[2]}，留空则不限时`,
      where: ".tn-fm"
    },
    {
      re: /^(\d+) to (\d+) rounds?, or empty for auto · (\d+)$/,
      zh: (match) => `${match[1]} 至 ${match[2]} 轮，留空则自动（${match[3]} 轮）`,
      where: ".tn-fm"
    },
    {
      re: /^(\d+) to (\d+), or empty for off$/,
      zh: (match) => `${match[1]} 至 ${match[2]}，留空则关闭`,
      where: ".tn-fm"
    },
    {
      re: /^(.+)'s art$/,
      zh: (match) => `${formatName(match[1])}的插画`,
      where: ".tn-fm"
    },
    {
      re: /^On the (.+) ladder$/,
      zh: (match) => `在${formatName(match[1])}天梯上`,
      where: ".tn-fm"
    },
    {
      re: /^Also on the (.+) ladder$/,
      zh: (match) => `也在${formatName(match[1])}天梯上`,
      where: ".tn-fm"
    },
    {
      re: /^Auto · (\d+)$/,
      zh: (match) => `自动 · ${match[1]}`,
      where: ".tn-fm"
    },
    {
      re: /^(\d+) to (\d+) min, or empty for off$/,
      zh: (match) => `${match[1]} 至 ${match[2]} 分钟，留空则关闭`,
      where: ".tn-fm"
    },
    {
      re: /^(\d+) to (\d+) no-shows, or empty for never$/,
      zh: (match) => `连续缺席 ${match[1]} 至 ${match[2]} 次，留空则不移除`,
      where: ".tn-fm"
    },
    {
      re: /^(\d+) to (\d+) matches, or empty for none$/,
      zh: (match) => `${match[1]} 至 ${match[2]} 场，留空则无要求`,
      where: ".tn-fm"
    },
    {
      re: /^(\d+) to (\d+), or empty for none$/,
      zh: (match) => `${match[1]} 至 ${match[2]}，留空则无要求`,
      where: ".tn-fm"
    },
    {
      re: /^(\d+) to (\d+) players$/,
      zh: (match) => `${match[1]} 至 ${match[2]} 名玩家`,
      where: ".tn-fm"
    },
    {
      re: /^Times are in your time zone \((.+)\)\. Players see them in theirs\.$/,
      zh: (match) => `时间以你的时区（${match[1]}）为准，其他玩家会看到自己时区的当地时间。`,
      where: ".tn-fm"
    },
    {
      re: /^(\d+) h (\d+) m$/,
      zh: (match) => `${match[1]} 小时 ${match[2]} 分钟`,
      where: ".tn-fm"
    },
    {
      re: /^(\d+) m to take your seat · (\d+) m each on the clock · (\d+) × (\d+) min to sideboard$/,
      zh: (match) => `入座宽限 ${match[1]} 分钟 · 双方各 ${match[2]} 分钟计时 · ${match[3]} 次各 ${match[4]} 分钟换备牌`,
      where: ".tn-fm"
    },
    {
      re: /^(\d+) to (\d+) s, or empty for off$/,
      zh: (match) => `${match[1]} 至 ${match[2]} 秒，留空则关闭`
    },
    {
      re: /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4})$/,
      zh: (match) => `${match[2]}年${MONTH_NAMES.get(match[1].toLowerCase())}月`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) min ago$/,
      zh: (match) => `${match[1]} 分钟前`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) hrs? ago$/,
      zh: (match) => `${match[1]} 小时前`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) days? ago$/,
      zh: (match) => `${match[1]} 天前`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) mo ago$/,
      zh: (match) => `${match[1]} 个月前`,
      where: ".es-pf"
    },
    {
      re: /^(\d+) yrs? ago$/,
      zh: (match) => `${match[1]} 年前`,
      where: ".es-pf"
    },
    {
      re: /^No one goes by (.+)$/,
      zh: (match) => `没有名为 ${match[1]} 的玩家`,
      where: ".es-pf"
    },
    {
      re: /^Last seen (just now|\d+ min ago|\d+ hrs? ago|\d+ days? ago|\d+ mo ago|\d+ yrs? ago)$/,
      zh: (match) => {
        const value = match[1].replace("just now", "刚刚").replace(/(\d+) min ago/, "$1 分钟前").replace(/(\d+) hrs? ago/, "$1 小时前").replace(/(\d+) days? ago/, "$1 天前").replace(/(\d+) mo ago/, "$1 个月前").replace(/(\d+) yrs? ago/, "$1 年前");
        return `上次在线：${value}`;
      },
      where: ".es-pf"
    },
    {
      re: /^\. A tile[’']s number key moves it first;$/,
      zh: () => "。按牌块对应的数字键可将其移到最前；",
      where: "[data-order-hint]"
    },
    {
      re: /^Resolution order, (\d+) abilities\. The leftmost resolves first\.$/,
      zh: (match) => `结算顺序：${match[1]} 个异能。最左侧的先结算。`
    },
    {
      re: /^Damage order, (\d+) creatures?\. The leftmost is dealt damage first\.$/,
      zh: (match) => `伤害分配顺序：${match[1]} 个生物。最左侧的最先受到伤害。`
    },
    {
      re: /^Application order, (\d+) replacement (?:effect|effects)(?: to apply, (\d+) not applied)?\. The leftmost applies first; each later one applies only if it still can\.$/,
      zh: (match) => match[2] ? `替代性效应的生效顺序：${match[1]} 个待生效，${match[2]} 个未生效。最左侧的最先生效；之后每个仅在仍适用时生效。` : `替代性效应的生效顺序：共 ${match[1]} 个。最左侧的最先生效；之后每个仅在仍适用时生效。`
    },
    {
      re: /^(.+) is deciding\.$/,
      zh: (match) => `${match[1]}正在决策。`
    },
    {
      re: /^Choose (\d+) (?:card|cards|card\(s\)) to discard to hand size$/,
      zh: (match) => `选择 ${match[1]} 张牌弃掉，直到手牌上限`
    },
    {
      re: /^(\d+) picked of (\d+), (\d+) more needed$/,
      zh: (match) => `已选 ${match[1]} 张，共需 ${match[2]} 张，还差 ${match[3]} 张`
    },
    {
      re: /^(\d+) picked of (\d+)$/,
      zh: (match) => `已选 ${match[1]} 张，共需 ${match[2]} 张`
    },
    {
      re: /^(\d+) attacking$/,
      zh: (match) => `${match[1]} 个正在攻击`
    },
    {
      re: /^(.+) has$/,
      zh: (match) => `${match[1]} 还有`,
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      re: /^(.+) stepped away\. They forfeit if the timer ends\.$/,
      zh: (match) => `${match[1]}已离席。若计时结束，该牌手将被判负。`,
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      re: /^Waiting for (.+) to act\. They forfeit if the timer ends\.$/,
      zh: (match) => `正在等待${match[1]}行动。若计时结束，该牌手将被判负。`,
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      re: /^(.+) must act now or forfeit the match\.$/,
      zh: (match) => `${match[1]}必须立即行动，否则将被判负。`,
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      re: /^You have (\d+:\d+) left (to act|to return) before forfeiting the match$/,
      zh: (match) => `你还有 ${match[1]} ${match[2] === "to act" ? "可以行动" : "可以返回"}，否则将因超时被判负。`,
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      re: /^(.+?) has (\d+:\d+) left (to act|to return) before forfeiting the match$/,
      zh: (match) => {
        const subject = match[1] === "That player" ? "该牌手" : match[1] === "Your opponent" ? "你的对手" : match[1];
        return `${subject} 还有 ${match[2]} ${match[3] === "to act" ? "可以行动" : "可以返回"}，否则将因超时被判负。`;
      },
      where: '[data-testid="idle-timeout-banner"]'
    },
    {
      re: /^All damage assigned\. Ready to confirm\.$/,
      zh: () => "所有伤害已分配，可以确认。",
      where: '[data-testid="damage-panel"]'
    },
    {
      re: /^(\d+) of (\d+) damage left to assign\.$/,
      zh: (match) => `还需分配 ${match[1]} 点伤害，共 ${match[2]} 点。`,
      where: '[data-testid="damage-panel"]'
    },
    {
      re: /^All assigned\. Ready to confirm\.$/,
      zh: () => "所有伤害已分配，可以确认。",
      where: '[data-testid="damage-panel"]'
    },
    {
      re: /^(\d+) of (\d+) left to assign\.$/,
      zh: (match) => `还需分配 ${match[1]} 点，共 ${match[2]} 点。`,
      where: '[data-testid="damage-panel"]'
    },
    // ── Text-audit regressions: result screen, dialogs, help, logs ───────────
    { en: "after", zh: "用时", where: ".match-record__caption" },
    { en: "You'll lose. This can't be undone.", zh: "你将会输掉。此操作无法撤销。" },
    {
      en: "Lose this game. The match continues. This can't be undone.",
      zh: "你将输掉本局，比赛仍会继续。此操作无法撤销。"
    },
    {
      en: "Forfeit the series. Your opponent wins the match. This can't be undone.",
      zh: "放弃整个系列赛，你的对手将赢得比赛。此操作无法撤销。"
    },
    { en: "Enter fullscreen", zh: "进入全屏" },
    { en: "Exit fullscreen", zh: "退出全屏" },
    {
      en: "The keys the game listens for. Rebind the accelerators under Settings → Controls.",
      zh: "游戏会响应的按键。可在“设置 → 操作”中重新绑定快捷键。"
    },
    { en: "Press", zh: "按", where: '[data-testid="shortcuts-overlay"] p' },
    {
      en: "any time to open this sheet.",
      zh: "可随时打开此速查表。",
      where: '[data-testid="shortcuts-overlay"] p'
    },
    { en: "Rebind keys", zh: "重新绑定按键", where: '[data-testid="shortcuts-open-settings"]' },
    { en: "(+confirm)", zh: "（+确认）", where: '[data-testid="shortcuts-overlay"]' },
    { en: "(hold)", zh: "（按住）", where: '[data-testid="shortcuts-overlay"]' },
    { en: "Events", zh: "事件", where: '[data-testid="log-view-events"]' },
    { en: "Seen cards", zh: "已见卡牌", where: '[data-testid="log-view-cards"]' },
    { en: "Close chat", zh: "关闭聊天", where: '[data-testid="chat-toggle"]' },
    // ── Follow-up audit: game-over prompt, attack button, import/leave dialogs ─
    { en: "Alpha strike", zh: "全员攻击" },
    { en: "Alpha strike…", zh: "全员攻击…" },
    { en: "Replace the deck?", zh: "替换套牌？" },
    { en: "Replace the deck", zh: "替换套牌" },
    { en: "Back to my game", zh: "返回我的对局" },
    // Fixed engine-log phrases only; mixed engine lines stay English.
    { en: "Game over", zh: "对局结束" },
    { en: "Game finished", zh: "对局已结束" },
    // ── Text-audit regressions: tournament timing, deck editor, errors ───────
    { en: "Today", zh: "今天", where: ".tn-cd-d, .tn-cd-when" },
    // The tournament format is rendered as adjacent "Bo" and "3" text nodes.
    { en: "Bo", zh: "BO", where: ".tn-nw" },
    { en: "Opening the deck…", zh: "正在打开套牌…" },
    { en: "This deck", zh: "此套牌", where: ".es-ed-empty", tight: true },
    {
      en: "The code may be mistyped, or the table may have closed.",
      zh: "邀请码可能输入有误，或牌桌已关闭。"
    },
    { en: "Lobby not found", zh: "未找到牌桌", where: ".es-tbl-go-err" },
    {
      en: "Replay files aren't kept after the page reloads. Choose it again to keep watching.",
      zh: "页面重新加载后不会保留回放文件。请重新选择文件以继续观看。",
      where: ".empty-ornament"
    },
    {
      en: ". They may have changed their name, or the link is mistaken.",
      zh: "。对方可能已改名，或链接有误。",
      where: ".es-pf-missing"
    },
    {
      en: "They may have changed their name, or the link is mistaken.",
      zh: "对方可能已改名，或链接有误。",
      where: ".es-pf-missing"
    },
    // ── Text-audit regressions: accessible names and announcements ───────────
    { en: "Choose a date and time", zh: "选择日期和时间" },
    { en: "Not set", zh: "未设置" },
    { en: "More for this table", zh: "此牌桌的更多操作", where: ".es-tbl-dots" },
    { en: "Fan out", zh: "展开", where: "[data-stack-count-chip]" },
    { en: "Active keyword abilities", zh: "生效的关键词异能", where: ".wr-sigil-col" },
    {
      en: "Move the settings panel: arrow keys, Shift for bigger steps",
      zh: "移动设置面板：方向键，Shift 加大步长",
      where: ".es-sp-grip"
    },
    // ── Text-audit regressions: achievements ─────────────────────────────────
    { en: "Founding Patron", zh: "创始赞助人" },
    { en: "Founding Patron Acolyte", zh: "创始赞助人·学徒" },
    { en: "Founding Patron Mage", zh: "创始赞助人·法师" },
    { en: "Founding Patron Archmage", zh: "创始赞助人·大法师" },
    {
      re: /^(\d+) min clock$/,
      zh: (match) => `${match[1]} 分钟计时`,
      where: ".es-play-facts"
    },
    {
      re: /^· in (\d+) d$/,
      zh: (match) => `· ${match[1]} 天后`,
      where: ".tn-cd-d"
    },
    {
      re: /^· in (\d+) h(?: (\d+) min)?$/,
      zh: (match) => `· ${match[1]} 小时${match[2] ? ` ${match[2]} 分钟` : ""}后`,
      where: ".tn-cd-d"
    },
    {
      re: /^· in (\d+) min$/,
      zh: (match) => `· ${match[1]} 分钟后`,
      where: ".tn-cd-d"
    },
    {
      re: /^([\d,]+) cards? imported from your list\.$/,
      zh: (match) => `已从你的牌表导入 ${match[1]} 张牌。`
    },
    {
      re: /^(Open|Close) chat\. (\d+) unread messages?\.$/,
      zh: (match) => `${match[1] === "Open" ? "打开" : "关闭"}聊天。${match[2]} 条未读消息。`,
      where: '[data-testid="chat-toggle"]'
    },
    {
      re: /^Added (\d+) min to (.+)'s clock at table (\d+)\. Undo with (.+)\.$/,
      zh: (match) => `已在 ${match[3]} 号牌桌为 ${match[2]} 的计时增加 ${match[1]} 分钟。可按 ${match[4]} 撤销。`,
      where: TOAST
    },
    {
      re: /^Added (\d+) min to (.+)'s clock at table (\d+)\.$/,
      zh: (match) => `已在 ${match[3]} 号牌桌为 ${match[2]} 的计时增加 ${match[1]} 分钟。`,
      where: TOAST
    },
    {
      re: /^Added (\d+) (.+) to the sideboard\. Undo with (.+)\.$/,
      zh: (match) => `已添加 ${match[1]} 张 ${match[2]} 到备牌。可按 ${match[3]} 撤销。`,
      where: TOAST
    },
    {
      re: /^Added (\d+) (.+) to the sideboard\.$/,
      zh: (match) => `已添加 ${match[1]} 张 ${match[2]} 到备牌。`,
      where: TOAST
    },
    {
      re: /^Added (\d+) (.+)\. Undo with (.+)\.$/,
      zh: (match) => {
        if (/\bmin to\b|clock at table/.test(match[2])) return match[0];
        return `已添加 ${match[1]} 张 ${match[2]}。可按 ${match[3]} 撤销。`;
      },
      where: TOAST
    },
    {
      re: /^Added (\d+) (.+)\.$/,
      zh: (match) => {
        if (/\bmin to\b|clock at table/.test(match[2])) return match[0];
        return `已添加 ${match[1]} 张 ${match[2]}。`;
      },
      where: TOAST
    },
    {
      re: /^Removed (.+)\. Add the card that replaces it\. Undo with (.+)\.$/,
      zh: (match) => `已移除 ${match[1]}。请添加替换它的牌。可按 ${match[2]} 撤销。`,
      where: TOAST
    },
    {
      re: /^Removed (.+)\. Add the card that replaces it\.$/,
      zh: (match) => `已移除 ${match[1]}。请添加替换它的牌。`,
      where: TOAST
    },
    {
      re: /^Removed (\d+) (.+)\. Undo with (.+)\.$/,
      zh: (match) => `已移除 ${match[1]} 张 ${match[2]}。可按 ${match[3]} 撤销。`,
      where: TOAST
    },
    {
      re: /^Removed (\d+) (.+)\.$/,
      zh: (match) => `已移除 ${match[1]} 张 ${match[2]}。`,
      where: TOAST
    },
    {
      re: /^Changed the cover\. Undo with (.+)\.$/,
      zh: (match) => `已更换封面。可按 ${match[1]} 撤销。`,
      where: TOAST
    },
    {
      re: /^Changed the cover\.$/,
      zh: () => "已更换封面。",
      where: TOAST
    },
    {
      re: /^Changed the cover of (.+)\. Undo with (.+)\.$/,
      zh: (match) => `已更换 ${match[1]} 的封面。可按 ${match[2]} 撤销。`,
      where: TOAST
    },
    {
      re: /^Changed the cover of (.+)\.$/,
      zh: (match) => `已更换 ${match[1]} 的封面。`,
      where: TOAST
    },
    {
      re: /^The cover of (.+) could not be changed\.$/,
      zh: (match) => `无法更换 ${match[1]} 的封面。`,
      where: TOAST
    },
    {
      re: /^The cover could not be put back\.$/,
      zh: () => "无法恢复原来的封面。",
      where: TOAST
    },
    {
      re: /^The cover could not be changed\. Try again in a moment\.$/,
      zh: () => "无法更换封面，请稍后重试。",
      where: TOAST
    },
    {
      re: /^Preferred printing removed for (.+)\. Undo with (.+)\.$/,
      zh: (match) => `已取消 ${match[1]} 的偏好印刷版本。可按 ${match[2]} 撤销。`,
      where: TOAST
    },
    {
      re: /^Preferred printing removed for (.+)\.$/,
      zh: (match) => `已取消 ${match[1]} 的偏好印刷版本。`,
      where: TOAST
    },
    {
      re: /^(.+) will use this printing in future decks\. Undo with (.+)\.$/,
      zh: (match) => `今后的套牌将使用 ${match[1]} 的这个印刷版本。可按 ${match[2]} 撤销。`,
      where: TOAST
    },
    {
      re: /^(.+) will use this printing in future decks\.$/,
      zh: (match) => `今后的套牌将使用 ${match[1]} 的这个印刷版本。`,
      where: TOAST
    },
    {
      re: /^Couldn[’']t save the preferred printing\. Try again\.$/,
      zh: () => "无法保存偏好印刷版本，请重试。",
      where: TOAST
    },
    {
      re: /^Couldn[’']t remove the preferred printing\. Try again\.$/,
      zh: () => "无法取消偏好印刷版本，请重试。",
      where: TOAST
    },
    {
      re: /^(.+) is your companion\. Undo with (.+)\.$/,
      zh: (match) => `${match[1]} 是你的行侣。可按 ${match[2]} 撤销。`,
      where: TOAST
    },
    {
      re: /^(.+) is your companion\.$/,
      zh: (match) => `${match[1]} 是你的行侣。`,
      where: TOAST
    },
    {
      re: /^(.+) is no longer your companion\. Undo with (.+)\.$/,
      zh: (match) => `${match[1]} 不再是你的行侣。可按 ${match[2]} 撤销。`,
      where: TOAST
    },
    {
      re: /^(.+) is no longer your companion\.$/,
      zh: (match) => `${match[1]} 不再是你的行侣。`,
      where: TOAST
    },
    {
      re: /^Confirm: You have won the coin toss, (.+)\. Would you like to play or draw\?$/,
      zh: (match) => `确认：你赢得了抛硬币，${match[1]}。你想先手还是后手？`,
      where: '[data-testid="decision-spoken"]'
    },
    {
      re: /^Opening Hand: Keep this (\d+)-card hand, or mulligan\?$/,
      zh: (match) => `起手牌：保留这 ${match[1]} 张手牌，还是重新调度？`,
      where: '[data-testid="decision-spoken"]'
    },
    {
      re: /^You lost the last game, (.+)\. Would you like to play or draw\?$/,
      zh: (match) => `你输掉了上一局，${match[1]}。你想先手还是后手？`
    },
    {
      // Some renderers put the label and the keycap in one text node.
      re: /^(?:ALPHA STRIKE|Alpha strike) ([A-Za-z0-9+⇧⌘⌥⌃]+)$/,
      zh: (match) => `全员攻击 ${match[1]}`
    },
    {
      re: /^Confirm: You lost the last game, (.+)\. Would you like to play or draw\?$/,
      zh: (match) => `确认：你输掉了上一局，${match[1]}。你想先手还是后手？`,
      where: '[data-testid="decision-spoken"]'
    },
    {
      re: /^Decision: (.+)$/,
      zh: (match) => `决策：${match[1]}`,
      where: '[data-testid="decision-spoken"]'
    },
    {
      re: /^You're still in a game against (.+), and it is just starting\.$/,
      zh: (match) => `你还在与 ${match[1]} 的对局中，而且对局即将开始。`
    },
    {
      re: /^You're still in another game, and it is just starting\.$/,
      zh: () => "你还在另一场对局中，而且对局即将开始。"
    },
    {
      re: /^You're still in a game against (.+)\. Concede it to start a new one\?$/,
      zh: (match) => `你还在与 ${match[1]} 的对局中。要认输并开始新对局吗？`
    },
    {
      re: /^You're still in another game\. Concede it to start a new one\?$/,
      zh: () => "你还在另一场对局中。要认输并开始新对局吗？"
    },
    {
      re: /^You're still in another game\. Finish it before starting a new one\.$/,
      zh: () => "你还在另一场对局中。请先完成它再开始新对局。"
    },
    {
      re: /^Your account: (.+?)(?:, (\d+) updates? since your last visit)?$/,
      zh: (match) => `你的账户：${match[1]}${match[2] ? `，自上次访问以来有 ${match[2]} 条更新` : ""}`,
      where: ".es-av-btn"
    },
    {
      re: /^Join (.+?), (Casual|Ranked), (.+?)(?:, hosted by (.+?))?, (\d+) of (\d+) seated(?:, (.+))?$/,
      zh: playRowAria,
      where: ".es-play-rowbtn"
    },
    {
      re: /^Opponent's turn, turn (\d+), active player (.+)$/,
      zh: (match) => `对手回合，第 ${match[1]} 回合，${activePlayerLabel(match[2])}`,
      where: ".wr-turn-chip"
    },
    {
      re: /^Turn (\d+), (.+)'s turn$/,
      zh: (match) => `第 ${match[1]} 回合，${match[2]} 的回合`,
      where: ".gl-turn"
    },
    {
      re: /^Turn (\d+), (.+)’s turn$/,
      zh: (match) => `第 ${match[1]} 回合，${match[2]} 的回合`,
      where: ".gl-turn"
    },
    {
      re: /^(.+), not rated yet(?:, best of (\d+))?$/,
      zh: (match) => `${formatName(match[1])}，尚无评分${match[2] ? `，BO${match[2]}` : ""}`,
      where: ".es-fx"
    },
    {
      re: /^(.+), you are (provisional|unranked)(?:, best of (\d+))?$/,
      zh: (match) => `${formatName(match[1])}，你${match[2] === "provisional" ? "暂定" : "未上榜"}${match[3] ? `，BO${match[3]}` : ""}`,
      where: ".es-fx"
    },
    {
      re: /^(.+), your rank ([\d,]+)(?: of ([\d,]+))?(?:, best of (\d+))?$/,
      zh: (match) => `${formatName(match[1])}，你的排名 ${match[2]}${match[3] ? `（共 ${match[3]} 人）` : ""}${match[4] ? `，BO${match[4]}` : ""}`,
      where: ".es-fx"
    },
    {
      re: /^Page (\d+)$/,
      zh: (match) => `第 ${match[1]} 页`,
      where: ".es-pg"
    },
    {
      re: /^Join (.+)$/,
      zh: (match) => `加入 ${match[1]}`,
      where: ".tn-cd-go, .tn-ev-go"
    },
    {
      re: /^Enter the code to join (.+)$/,
      zh: (match) => `输入邀请码加入 ${match[1]}`,
      where: ".tn-cd-go"
    },
    {
      re: /^Your deck: (.+)\. Change$/,
      zh: (match) => `你的套牌：${deckName(match[1])}。更改`,
      where: ".es-tbl-deck"
    },
    {
      re: /^Opponent: (.+), (.+)\. Change$/,
      zh: (match) => `对手：${opponentName(match[1])}，${match[2] === "mirrors your deck" ? "镜像你的套牌" : botStyleName(match[2])}。更改`,
      where: ".es-tbl-tbtn"
    },
    {
      re: /^Change the key for (.+), now (.+)$/,
      zh: (match) => `更改“${hotkeyActionName(match[1])}”的按键，当前为 ${match[2]}`,
      where: ".es-st-key"
    },
    {
      re: /^Press a key for (.+?)\. Escape cancels, Backspace restores the default\.$/,
      zh: (match) => `请为“${hotkeyActionName(match[1])}”按下新按键。按 Esc 取消，按 Backspace 恢复默认。`,
      where: ".es-st-key, .es-st-cap"
    },
    {
      re: /^Press a key for (.+?)\. Escape cancels\.$/,
      zh: (match) => `请为“${hotkeyActionName(match[1])}”按下新按键。按 Esc 取消。`,
      where: ".es-st-key, .es-st-cap"
    },
    {
      re: /^Resize the (.+) and the (.+)$/,
      zh: (match) => resizeBoundaryLabel(match[1], match[2]) ?? match[0],
      where: ".wr-grip"
    },
    {
      re: /^Fan out (\d+) (.+)$/,
      zh: (match) => `展开 ${match[1]} 张 ${match[2]}`,
      where: "[data-stack-count-chip]"
    },
    {
      re: /^Stack (\d+) (.+)$/,
      zh: (match) => `堆叠 ${match[1]} 张 ${match[2]}`,
      where: "[data-stack-count-chip]"
    },
    {
      re: /^(.+) \((\d+)(?:, (\d+) tapped)?(?:, phased out)?\)$/,
      zh: (match) => `${match[1]}（共 ${match[2]} 张${match[3] ? `，${match[3]} 张已横置` : ""}${/phased out/.test(match[0]) ? "，已跃离" : ""}）`,
      where: '[data-stack="true"]'
    },
    {
      re: /^(.+) \(tapped\)$/,
      zh: (match) => `${match[1]}（已横置）`,
      where: "[data-stack-slot]"
    }
  ];
  var UI_RULES = rules;

  // src/ui/settings-panel.js
  var SETTINGS_CSS = `
:host {
  all: initial;
  color-scheme: light;
}
:host([data-es-theme="dark"]) { color-scheme: dark; }
[hidden] { display: none !important; }
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(7, 6, 4, 0.72);
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
}
.dialog {
  --background: #fffdf8;
  --panel: #f6f0e4;
  --foreground: #261e14;
  --muted: #695d4e;
  --quiet: #877a68;
  --border: #d8cbb5;
  --accent: #875610;
  --accent-strong: #6e4509;
  --accent-soft: #f5e7c9;
  --danger: #9f3125;
  box-sizing: border-box;
  width: min(580px, 100%);
  max-height: calc(100vh - 40px);
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--background);
  color: var(--foreground);
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.48);
  font-family: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.6;
  text-align: left;
}
:host([data-es-theme="dark"]) .dialog {
  --background: #1c1915;
  --panel: #25211b;
  --foreground: #f2e8d7;
  --muted: #c5b7a1;
  --quiet: #9d8f7d;
  --border: #4a4034;
  --accent: #e4b25b;
  --accent-strong: #f3c670;
  --accent-soft: #32281b;
  --danger: #f09182;
}
.header {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 20px 22px 14px;
  border-bottom: 1px solid var(--border);
}
.header-copy { flex: 1; min-width: 0; }
.kicker {
  color: var(--accent);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.09em;
}
h2 {
  margin: 2px 0 0;
  font-size: 23px;
  line-height: 1.3;
}
.lede {
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 13px;
}
.body { padding: 16px 22px 20px; }
fieldset {
  margin: 0;
  padding: 12px 14px 6px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel);
}
legend {
  padding: 0 6px;
  color: var(--muted);
  font-size: 12px;
  font-weight: 700;
}
.option {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 0 10px;
  cursor: pointer;
}
.option + .option { border-top: 1px dashed var(--border); }
.option input {
  width: 16px;
  height: 16px;
  margin: 3px 0 0;
  accent-color: var(--accent-strong);
  flex-shrink: 0;
}
.option-copy { display: block; min-width: 0; }
.option-title { display: block; font-weight: 600; }
.option-help { display: block; color: var(--muted); font-size: 12px; }
.option.is-disabled { opacity: 0.55; }
button {
  box-sizing: border-box;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: transparent;
  color: var(--foreground);
  font: inherit;
  font-size: 13px;
  line-height: 1.4;
  padding: 7px 12px;
  cursor: pointer;
}
button:hover, button:focus-visible {
  border-color: var(--accent);
  outline: none;
}
button:focus-visible, .option input:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
button.primary {
  background: var(--accent-strong);
  border-color: var(--accent-strong);
  color: #fffaf0;
}
button:disabled { opacity: 0.55; cursor: default; }
.close { flex-shrink: 0; }
.status {
  margin-top: 16px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel);
}
h3 {
  margin: 0 0 4px;
  font-size: 13px;
}
.status-text {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  white-space: pre-line;
}
.action-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}
.action-note {
  min-height: 1.4em;
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 12px;
}
.privacy, .limits {
  margin: 12px 0 0;
  color: var(--quiet);
  font-size: 12px;
}
.privacy strong, .limits strong { color: var(--muted); }
.error { color: var(--danger) !important; }
.dialog a { color: var(--accent); }
`;
  function element2(document2, tag, className, text) {
    const node = document2.createElement(tag);
    if (className) node.className = className;
    if (text !== void 0) node.textContent = text;
    return node;
  }
  var ERROR_LABELS = {
    network: "无法连接 mtgch",
    rate_limited: "mtgch 请求达到频率限制",
    server: "mtgch 服务暂时不可用",
    invalid_response: "mtgch 返回格式异常",
    gm_unavailable: "当前油猴管理器未提供跨域请求 API",
    http: "mtgch 拒绝了请求",
    internal: "脚本内部请求异常",
    unknown: "未知错误"
  };
  var SettingsPanel = class {
    constructor({
      document: document2,
      window: window2,
      getSettings,
      onChange,
      onRefresh,
      getStatus
    }) {
      this.document = document2;
      this.window = window2;
      this.getSettings = getSettings;
      this.onChange = onChange;
      this.onRefresh = onRefresh;
      this.getStatus = getStatus;
      this.opened = false;
      this.previousFocus = null;
      this.host = null;
      this.shadow = null;
      this.backdrop = null;
      this.dialog = null;
      this.controls = {};
      this.options = {};
      this.statusText = null;
      this.actionNote = null;
      this.refreshButton = null;
      this.handleKeyDown = (event) => this.#onKeyDown(event);
      this.#build();
    }
    open() {
      if (this.opened) return;
      this.opened = true;
      this.previousFocus = this.document.activeElement;
      this.#syncControls();
      this.host.style.display = "block";
      this.backdrop.hidden = false;
      this.document.addEventListener("keydown", this.handleKeyDown, true);
      this.#updateStatus(this.getStatus?.() ?? {});
      this.actionNote.textContent = "";
      this.window.setTimeout?.(() => {
        this.controls.enabled?.focus();
      }, 0);
    }
    setTheme(theme) {
      this.host.setAttribute("data-es-theme", theme === "dark" ? "dark" : "light");
    }
    close() {
      if (!this.opened) return;
      this.opened = false;
      this.backdrop.hidden = true;
      this.host.style.display = "none";
      this.document.removeEventListener("keydown", this.handleKeyDown, true);
      const previous = this.previousFocus;
      this.previousFocus = null;
      if (previous?.isConnected && typeof previous.focus === "function") {
        previous.focus({ preventScroll: true });
      }
    }
    updateStatus(status) {
      this.#updateStatus(status);
    }
    #build() {
      this.host = this.document.createElement("div");
      this.host.setAttribute("data-es-zh-owned", "");
      this.host.setAttribute("data-es-zh-settings", "");
      this.host.style.cssText = "all: initial; position: fixed; inset: 0; z-index: 2147483647; display: none;";
      this.shadow = this.host.attachShadow({ mode: "open" });
      const style = element2(this.document, "style");
      style.textContent = SETTINGS_CSS;
      this.shadow.append(style);
      this.backdrop = element2(this.document, "div", "backdrop");
      this.backdrop.hidden = true;
      this.dialog = element2(this.document, "section", "dialog");
      this.dialog.setAttribute("role", "dialog");
      this.dialog.setAttribute("aria-modal", "true");
      this.dialog.setAttribute("aria-labelledby", "eszh-settings-title");
      this.dialog.tabIndex = -1;
      const header = element2(this.document, "header", "header");
      const headerCopy = element2(this.document, "div", "header-copy");
      headerCopy.append(element2(this.document, "div", "kicker", "ENDSTEP 中文汉化"));
      const title = element2(this.document, "h2", "", "汉化设置");
      title.id = "eszh-settings-title";
      headerCopy.append(title);
      headerCopy.append(element2(
        this.document,
        "p",
        "lede",
        "界面文字由脚本在本机翻译；卡牌名称、规则和中文查牌在需要时向 mtgch 实时获取。"
      ));
      const close = element2(this.document, "button", "close", "关闭");
      close.type = "button";
      close.addEventListener("click", () => this.close());
      header.append(headerCopy, close);
      const body = element2(this.document, "div", "body");
      const fieldset = element2(this.document, "fieldset");
      fieldset.append(element2(this.document, "legend", "", "功能"));
      this.#addOption(fieldset, "enabled", "启用汉化", "总开关。关闭后恢复英文，并停止卡牌名称替换、中文内容浮层和中文查牌。");
      this.#addOption(fieldset, "ui", "翻译界面文字", "按钮、菜单、阶段、提示和错误状态。用户内容与聊天不会改动。");
      this.#addOption(fieldset, "cardNames", "翻译卡牌名称", "在牌表、选牌、手牌和堆叠等明确的卡名位置替换为 mtgch 的中文名称。");
      this.#addOption(fieldset, "cardText", "翻译卡牌文本", "悬停或键盘聚焦卡牌时显示中文类别与规则文本；堆叠中的能力说明会直接替换为中文，不保留英文原文。");
      this.#addOption(fieldset, "cardSearch", "中文 / 别称查牌", "在组牌器、修正牌名和选择指挥官时，用中文牌名、别称或拼音查找；选中后仍交给站点处理。会向 mtgch 发送输入内容。");
      body.append(fieldset);
      const status = element2(this.document, "section", "status");
      status.setAttribute("aria-live", "polite");
      status.append(element2(this.document, "h3", "", "mtgch 请求状态"));
      this.statusText = element2(this.document, "p", "status-text", "尚无卡牌请求。");
      status.append(this.statusText);
      body.append(status);
      const actionRow = element2(this.document, "div", "action-row");
      this.refreshButton = element2(this.document, "button", "primary", "刷新译文与查牌缓存");
      this.refreshButton.type = "button";
      this.refreshButton.addEventListener("click", () => this.#refresh());
      const reset = element2(this.document, "button", "", "恢复默认设置");
      reset.type = "button";
      reset.addEventListener("click", () => this.#reset());
      actionRow.append(this.refreshButton, reset);
      body.append(actionRow);
      this.actionNote = element2(this.document, "p", "action-note", "");
      body.append(this.actionNote);
      const privacy = element2(this.document, "p", "privacy");
      privacy.append(element2(this.document, "strong", "", "隐私："));
      privacy.append(this.document.createTextNode(
        "脚本只向 mtgch.com 发送英文牌名和查牌框中的牌名、别称或拼音片段，不发送账号、聊天、套牌名称或对局状态。卡牌图片、出牌和游戏操作不会被修改。"
      ));
      body.append(privacy);
      const limits = element2(this.document, "p", "limits");
      limits.append(element2(this.document, "strong", "", "说明："));
      limits.append(this.document.createTextNode(
        "仅处理简体中文。mtgch 缺译或同名有歧义时保留英文；中文查牌依赖 mtgch 的牌名索引，未覆盖的句子会保持英文。"
      ));
      body.append(limits);
      this.dialog.append(header, body);
      this.backdrop.append(this.dialog);
      this.shadow.append(this.backdrop);
      (this.document.body ?? this.document.documentElement).append(this.host);
      this.backdrop.addEventListener("pointerdown", (event) => {
        if (event.target === this.backdrop) this.close();
      });
      for (const type of ["click", "pointerdown", "keydown", "wheel"]) {
        this.dialog.addEventListener(type, (event) => event.stopPropagation());
      }
      this.backdrop.addEventListener("wheel", (event) => {
        if (event.composedPath?.().includes(this.dialog)) return;
        event.preventDefault();
      }, { passive: false });
    }
    #addOption(container, key, title, help) {
      const label = element2(this.document, "label", "option");
      const input = this.document.createElement("input");
      input.type = "checkbox";
      input.dataset.setting = key;
      input.addEventListener("change", () => this.#changed());
      const copy = element2(this.document, "span", "option-copy");
      copy.append(element2(this.document, "span", "option-title", title));
      copy.append(element2(this.document, "span", "option-help", help));
      label.append(input, copy);
      container.append(label);
      this.controls[key] = input;
      this.options[key] = label;
    }
    #changed() {
      const next = this.#readControls();
      this.#reflectDisabled(next);
      try {
        this.onChange(next);
      } catch (error) {
        this.actionNote.textContent = `保存设置失败：${error instanceof Error ? error.message : String(error)}`;
      }
      this.#updateStatus(this.getStatus?.() ?? {});
    }
    #reset() {
      const next = { enabled: true, ui: true, cardNames: true, cardText: true, cardSearch: true };
      this.#applyToControls(next);
      this.#reflectDisabled(next);
      try {
        this.onChange(next);
      } catch (error) {
        this.actionNote.textContent = `恢复默认设置失败：${error instanceof Error ? error.message : String(error)}`;
        return;
      }
      this.actionNote.textContent = "已恢复默认设置。";
      this.#updateStatus(this.getStatus?.() ?? {});
    }
    async #refresh() {
      if (this.refreshButton.disabled) return;
      this.refreshButton.disabled = true;
      const original = this.refreshButton.textContent;
      this.refreshButton.textContent = "正在刷新…";
      this.actionNote.textContent = "正在清空译文和查牌候选缓存，并重新获取当前可见牌名的译文。";
      try {
        await this.onRefresh?.();
        this.actionNote.textContent = "已清空译文和查牌候选缓存；当前可见牌名已重新请求，新译文会随返回更新。";
      } catch (error) {
        this.actionNote.textContent = `刷新失败：${error instanceof Error ? error.message : String(error)}`;
      } finally {
        this.refreshButton.disabled = false;
        this.refreshButton.textContent = original;
        this.#updateStatus(this.getStatus?.() ?? {});
      }
    }
    #syncControls() {
      this.#applyToControls(this.getSettings?.() ?? {});
    }
    #applyToControls(settings) {
      for (const key of Object.keys(this.controls)) {
        this.controls[key].checked = Boolean(settings[key]);
      }
      this.#reflectDisabled(settings);
    }
    #reflectDisabled(settings) {
      const master = Boolean(settings.enabled);
      for (const key of ["ui", "cardNames", "cardText", "cardSearch"]) {
        this.controls[key].disabled = !master;
        this.options[key].classList.toggle("is-disabled", !master);
      }
    }
    #readControls() {
      return {
        enabled: this.controls.enabled.checked,
        ui: this.controls.ui.checked,
        cardNames: this.controls.cardNames.checked,
        cardText: this.controls.cardText.checked,
        cardSearch: this.controls.cardSearch.checked
      };
    }
    #updateStatus(status) {
      if (!this.statusText) return;
      const entries = Number(status.cacheEntries) || 0;
      const requests = Number(status.requests) || 0;
      const hits = Number(status.cacheHits) || 0;
      const failures = Number(status.failures) || 0;
      const queued = Number(status.queued) || 0;
      const lines = [
        `缓存 ${entries} 条 · 已请求 ${requests} 个批次 · 命中缓存 ${hits} 次`,
        queued > 0 ? `队列中有 ${queued} 个牌名等待获取。` : "队列空闲。"
      ];
      const pausedUntil = Number(status.pausedUntil) || 0;
      if (pausedUntil > Date.now()) {
        lines.push("mtgch 请求正在等待限流窗口结束，稍后会自动继续。");
      }
      if (status.lastError) {
        const label = ERROR_LABELS[status.lastError.code] ?? status.lastError.code ?? ERROR_LABELS.unknown;
        const failed = failures > 0 ? `（累计 ${failures} 个牌名失败）` : "";
        lines.push(`最近一次错误：${label}${failed}。`);
        this.statusText.classList.add("error");
      } else {
        this.statusText.classList.remove("error");
      }
      this.statusText.textContent = lines.join("\n");
    }
    #focusableElements() {
      return [...this.dialog.querySelectorAll("button, input, summary, a[href]")].filter((element3) => !element3.disabled && !element3.hidden && element3.getClientRects().length > 0);
    }
    #onKeyDown(event) {
      if (!this.opened) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.close();
        return;
      }
      if (event.key === "Tab") {
        const focusable = this.#focusableElements();
        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (this.shadow.activeElement === first || !this.shadow.activeElement)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && this.shadow.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
        event.stopPropagation();
        return;
      }
      event.stopPropagation();
    }
  };

  // src/ui/theme.js
  function parseColor(value) {
    const text = String(value ?? "").trim().toLowerCase();
    if (!text || text === "transparent") return null;
    const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/.exec(text);
    if (rgb) {
      return {
        r: Number(rgb[1]),
        g: Number(rgb[2]),
        b: Number(rgb[3]),
        a: rgb[4] === void 0 ? 1 : Number(rgb[4])
      };
    }
    const hex = /^#([0-9a-f]{3,8})$/.exec(text);
    if (hex) {
      let digits = hex[1];
      if (digits.length === 3 || digits.length === 4) {
        digits = [...digits].map((digit) => digit + digit).join("");
      }
      if (digits.length !== 6 && digits.length !== 8) return null;
      return {
        r: Number.parseInt(digits.slice(0, 2), 16),
        g: Number.parseInt(digits.slice(2, 4), 16),
        b: Number.parseInt(digits.slice(4, 6), 16),
        a: digits.length === 8 ? Number.parseInt(digits.slice(6, 8), 16) / 255 : 1
      };
    }
    const oklch = /^oklch\(\s*([\d.]+)(%?)/.exec(text);
    if (oklch) {
      const lightness = Number(oklch[1]) / (oklch[2] === "%" ? 100 : 1);
      return { oklch: true, lightness, a: 1 };
    }
    return null;
  }
  function brightness(color) {
    const channel = (value) => {
      const normalized = value / 255;
      return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
  }
  function isDarkColor(color) {
    if (color.oklch) return color.lightness < 0.55;
    return brightness(color) < 0.35;
  }
  function colorSchemeOf(element3, window2) {
    let value;
    try {
      value = window2?.getComputedStyle?.(element3)?.colorScheme;
    } catch {
      return null;
    }
    if (!value) return null;
    const tokens = value.toLowerCase().split(/\s+/).filter((token) => token !== "normal" && token !== "only");
    const hasDark = tokens.includes("dark");
    const hasLight = tokens.includes("light");
    if (hasDark && !hasLight) return "dark";
    if (hasLight && !hasDark) return "light";
    return null;
  }
  function detectSiteTheme(document2, window2) {
    const declared = String(
      document2.documentElement?.getAttribute("data-theme") ?? document2.body?.getAttribute("data-theme") ?? ""
    ).toLowerCase();
    if (declared === "business" || declared === "dark") return "dark";
    if (declared === "corporate" || declared === "light") return "light";
    const elements = [
      document2.documentElement,
      document2.body,
      document2.getElementById("root")
    ].filter(Boolean);
    for (const element3 of elements) {
      const declaredScheme = colorSchemeOf(element3, window2);
      if (declaredScheme) return declaredScheme;
    }
    for (const element3 of [document2.body, document2.getElementById("root"), document2.documentElement]) {
      if (!element3) continue;
      const background = parseColor(window2?.getComputedStyle?.(element3)?.backgroundColor);
      if (background && background.a > 0.05) {
        return isDarkColor(background) ? "dark" : "light";
      }
    }
    const prefersDark = Boolean(window2?.matchMedia?.("(prefers-color-scheme: dark)")?.matches);
    return prefersDark ? "dark" : "light";
  }
  function watchSiteTheme(document2, window2, onChange) {
    let current = detectSiteTheme(document2, window2);
    onChange(current);
    const update = () => {
      const next = detectSiteTheme(document2, window2);
      if (next === current) return;
      current = next;
      onChange(next);
    };
    const Observer = window2?.MutationObserver;
    let observer = null;
    if (typeof Observer === "function") {
      observer = new Observer(update);
      observer.observe(document2.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme", "class", "style"]
      });
      if (document2.body) {
        observer.observe(document2.body, {
          attributes: true,
          attributeFilter: ["data-theme", "class", "style"]
        });
      }
      const appRoot = document2.getElementById("root");
      if (appRoot) {
        observer.observe(appRoot, {
          attributes: true,
          attributeFilter: ["data-theme", "class", "style"]
        });
      }
    }
    const media = window2?.matchMedia?.("(prefers-color-scheme: dark)");
    const onMediaChange = () => update();
    media?.addEventListener?.("change", onMediaChange);
    return () => {
      observer?.disconnect();
      media?.removeEventListener?.("change", onMediaChange);
    };
  }

  // src/ui/more-menu.js
  var MENU_SELECTOR = [
    'ul[role="menu"][aria-label="More pages"]',
    'ul[role="menu"][aria-label="更多页面"]'
  ].join(", ");
  var RETRY_DELAYS = [0, 40, 110, 220];
  function isVisible(element3) {
    if (!element3) return false;
    try {
      const rect = element3.getBoundingClientRect();
      const style = element3.ownerDocument.defaultView?.getComputedStyle?.(element3);
      return rect.width > 0 && rect.height > 0 && style?.display !== "none" && style?.visibility !== "hidden";
    } catch {
      return false;
    }
  }
  var MoreMenuIntegration = class {
    constructor({ document: document2, window: window2, onOpen }) {
      this.document = document2;
      this.window = window2;
      this.onOpen = onOpen;
      this.timers = /* @__PURE__ */ new Set();
      this.started = false;
      this.onDocumentClick = (event) => {
        const target = event.target?.closest?.(".es-nav-more");
        if (target) this.#scheduleAttempts();
      };
    }
    start() {
      if (this.started) return;
      this.started = true;
      this.document.addEventListener("click", this.onDocumentClick, true);
      this.#scheduleAttempts();
    }
    stop() {
      if (!this.started) return;
      this.started = false;
      this.document.removeEventListener("click", this.onDocumentClick, true);
      for (const timer of this.timers) clearTimeout(timer);
      this.timers.clear();
    }
    tryInject() {
      const menu = this.#findMenu();
      if (!menu) return false;
      if (menu.querySelector("[data-es-zh-menu-entry]")) return false;
      const { document: document2 } = this;
      const separator = document2.createElement("li");
      separator.className = "es-menu-sep";
      separator.setAttribute("role", "separator");
      separator.setAttribute("data-es-zh-menu-entry", "");
      const row = document2.createElement("li");
      row.setAttribute("role", "presentation");
      row.setAttribute("data-es-zh-menu-entry", "");
      const button = document2.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.setAttribute("tabindex", "-1");
      button.className = "es-menu-i";
      button.setAttribute("data-es-zh-menu-entry", "");
      const label = document2.createElement("span");
      label.className = "es-menu-l";
      label.textContent = "汉化设置…";
      button.append(label);
      button.addEventListener("click", (event) => this.#openSettings(event, menu));
      row.append(button);
      menu.append(separator, row);
      return true;
    }
    #findMenu() {
      for (const menu of this.document.querySelectorAll(MENU_SELECTOR)) {
        if (isVisible(menu)) return menu;
      }
      return null;
    }
    #scheduleAttempts() {
      for (const timer of this.timers) clearTimeout(timer);
      this.timers.clear();
      for (const delay of RETRY_DELAYS) {
        const timer = setTimeout(() => {
          this.timers.delete(timer);
          if (this.started) this.tryInject();
        }, delay);
        this.timers.add(timer);
      }
    }
    #openSettings(event, menu) {
      event.preventDefault();
      event.stopPropagation();
      this.#closeSiteMenu(menu);
      this.onOpen?.();
    }
    #closeSiteMenu(menu) {
      const closeButton = menu.querySelector(".es-sh-head .es-x");
      if (closeButton) {
        closeButton.click();
        return;
      }
      const moreButton = this.document.querySelector(".es-nav-more");
      if (moreButton && moreButton.getAttribute("aria-expanded") === "true") {
        moreButton.click();
      }
    }
  };

  // src/ui/card-search.js
  var SITE_STYLE_ID = "es-zh-card-search-native-style";
  var NATIVE_ATTRIBUTE = "data-es-zh-search-native";
  var INPUT_DEBOUNCE_MS = 250;
  var FALLBACK_DELAY_MS = 750;
  var BRIDGE_TIMEOUT_MS = 3e3;
  var BRIDGE_POLL_MS = 50;
  var TOAST_MS = 4500;
  var POSITION_MARGIN = 8;
  var POSITION_GAP = 6;
  var hostSequence = 0;
  var NATIVE_SUPPRESSION_CSS = `
[${NATIVE_ATTRIBUTE}="suppressed"] .es-cn-list,
[${NATIVE_ATTRIBUTE}="suppressed"] .es-cn-note,
[${NATIVE_ATTRIBUTE}="suppressed"] #commander-search-listbox,
[${NATIVE_ATTRIBUTE}="suppressed"] [data-testid="commander-search-spinner"],
[${NATIVE_ATTRIBUTE}="suppressed"] .mt-3.min-h-\\[3rem\\] {
  display: none !important;
}
`;
  var PANEL_CSS = `
:host { all: initial; color-scheme: light; pointer-events: none; }
:host([hidden]) { display: none !important; }
:host([data-es-theme="dark"]) { color-scheme: dark; }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
.panel, .toast {
  --background: #fffdf8;
  --foreground: #241d14;
  --muted: #6e6254;
  --quiet: #8d8070;
  --border: #d8cbb5;
  --accent: #8b5a12;
  --accent-soft: #f6e8cb;
  --danger: #9c3324;
  --shadow: 0 16px 44px rgba(20, 14, 5, 0.26);
  color: var(--foreground);
  font-family: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.5;
  text-align: left;
}
:host([data-es-theme="dark"]) .panel,
:host([data-es-theme="dark"]) .toast {
  --background: #1b1814;
  --foreground: #f1e7d5;
  --muted: #c4b6a0;
  --quiet: #9d8f7d;
  --border: #4a4034;
  --accent: #e4b25b;
  --accent-soft: #32281b;
  --danger: #f2a18f;
  --shadow: 0 16px 48px rgba(0, 0, 0, 0.55);
}
.panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: min(420px, calc(100vh - 16px));
  overflow: hidden;
  pointer-events: auto;
  background: var(--background);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow);
}
.head {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px 7px;
  border-bottom: 1px solid var(--border);
  color: var(--quiet);
  font-size: 11px;
  line-height: 1.4;
}
.brand {
  color: var(--accent);
  font-weight: 700;
  letter-spacing: 0.08em;
}
.hint { text-align: right; }
.list {
  min-height: 0;
  max-height: 310px;
  margin: 0;
  padding: 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
}
.option {
  display: flex;
  flex-direction: column;
  gap: 1px;
  width: 100%;
  margin: 0;
  padding: 8px 10px;
  border-left: 3px solid transparent;
  border-radius: 7px;
  cursor: default;
  outline: none;
}
.option[aria-selected="true"] {
  background: var(--accent-soft);
  border-left-color: var(--accent);
}
.zh {
  color: var(--foreground);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.en {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.status {
  margin: 0;
  padding: 12px 14px;
  color: var(--muted);
  overflow-wrap: anywhere;
}
.status.is-error { color: var(--danger); }
.footer {
  flex-shrink: 0;
  padding: 6px 12px 8px;
  border-top: 1px solid var(--border);
  color: var(--quiet);
  font-size: 11px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.toast {
  width: 100%;
  padding: 9px 12px;
  background: var(--background);
  border: 1px solid var(--accent);
  border-radius: 9px;
  box-shadow: var(--shadow);
  font-size: 13px;
  overflow-wrap: anywhere;
}
`;
  function parseCardSearchInput(value, { allowCount = false } = {}) {
    const raw = String(value ?? "");
    if (allowCount) {
      const match = /^(\s*\d{1,2}\s*x?\s+)(.+?)\s*$/i.exec(raw);
      if (match) return { query: match[2].trim(), prefix: match[1], hasCount: true };
    }
    return { query: raw.trim(), prefix: "", hasCount: false };
  }
  function cardSearchErrorMessage(error) {
    switch (error?.code) {
      case "gm_unavailable":
        return "当前油猴管理器未提供跨域请求 API，无法查询中文牌名。";
      case "rate_limited":
        return "mtgch 请求过于频繁，请稍后再试。";
      case "network":
        return "无法连接 mtgch，请检查网络后重试。";
      case "invalid_response":
        return "mtgch 返回的内容无法解析，请稍后再试。";
      case "server":
        return "mtgch 暂时不可用，请稍后再试。";
      default:
        return "暂时无法查询中文牌名，请稍后再试。";
    }
  }
  function isQuietHttpFailure(error) {
    return error?.code === "http" && [400, 414, 422].includes(Number(error?.status));
  }
  function make(document2, tag, className, text) {
    const element3 = document2.createElement(tag);
    if (className) element3.className = className;
    if (text !== void 0 && text !== null) element3.textContent = text;
    return element3;
  }
  function readAttribute(element3, name) {
    return element3.hasAttribute(name) ? element3.getAttribute(name) : null;
  }
  function restoreAttribute(element3, name, value) {
    if (value === null) element3.removeAttribute(name);
    else element3.setAttribute(name, value);
  }
  var CardSearchAssistant = class {
    constructor({
      document: document2,
      window: window2,
      nameSearch,
      debounceMs = INPUT_DEBOUNCE_MS,
      fallbackDelayMs = FALLBACK_DELAY_MS,
      bridgeTimeoutMs = BRIDGE_TIMEOUT_MS,
      bridgePollMs = BRIDGE_POLL_MS,
      toastMs = TOAST_MS,
      onError = () => {
      }
    } = {}) {
      if (!document2 || !window2) throw new TypeError("CardSearchAssistant 需要 document 和 window");
      if (!nameSearch?.suggest) throw new TypeError("CardSearchAssistant 需要 nameSearch");
      this.document = document2;
      this.window = window2;
      this.nameSearch = nameSearch;
      this.debounceMs = debounceMs;
      this.fallbackDelayMs = fallbackDelayMs;
      this.bridgeTimeoutMs = bridgeTimeoutMs;
      this.bridgePollMs = bridgePollMs;
      this.toastMs = toastMs;
      this.onError = onError;
      this.started = false;
      this.theme = "light";
      this.controllersByInput = /* @__PURE__ */ new WeakMap();
      this.controllers = /* @__PURE__ */ new Set();
      this.programmaticEvents = /* @__PURE__ */ new WeakSet();
      this.active = null;
      this.observer = null;
      this.styleElement = null;
      this.positionTimer = null;
      this.handleInput = this.#handleInput.bind(this);
      this.handleCompositionStart = this.#handleCompositionStart.bind(this);
      this.handleCompositionEnd = this.#handleCompositionEnd.bind(this);
      this.handleKeyDown = this.#handleKeyDown.bind(this);
      this.handleFocusIn = this.#handleFocusIn.bind(this);
      this.handleFocusOut = this.#handleFocusOut.bind(this);
      this.handlePointerDown = this.#handlePointerDown.bind(this);
      this.handleViewportChange = this.#handleViewportChange.bind(this);
      this.handleMutations = this.#handleMutations.bind(this);
    }
    start() {
      if (this.started) return;
      this.started = true;
      this.#injectNativeStyle();
      this.document.addEventListener("input", this.handleInput, true);
      this.document.addEventListener("compositionstart", this.handleCompositionStart, true);
      this.document.addEventListener("compositionend", this.handleCompositionEnd, true);
      this.document.addEventListener("keydown", this.handleKeyDown, true);
      this.document.addEventListener("focusin", this.handleFocusIn, true);
      this.document.addEventListener("focusout", this.handleFocusOut, true);
      this.document.addEventListener("pointerdown", this.handlePointerDown, true);
      this.window.addEventListener("scroll", this.handleViewportChange, true);
      this.window.addEventListener("resize", this.handleViewportChange);
      const Observer = this.window.MutationObserver;
      if (typeof Observer === "function") {
        this.observer = new Observer(this.handleMutations);
        this.observer.observe(this.document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: [
            "hidden",
            "aria-expanded",
            "aria-controls",
            "aria-activedescendant"
          ]
        });
      }
      this.window.setTimeout(() => this.#adoptActiveInput(), 0);
    }
    setEnabled(enabled) {
      if (enabled) this.start();
      else this.stop();
    }
    setTheme(theme) {
      this.theme = theme === "dark" ? "dark" : "light";
      for (const controller of this.controllers) this.#applyTheme(controller);
    }
    stop() {
      if (!this.started) return;
      this.started = false;
      for (const controller of [...this.controllers]) this.#disposeController(controller);
      this.document.removeEventListener("input", this.handleInput, true);
      this.document.removeEventListener("compositionstart", this.handleCompositionStart, true);
      this.document.removeEventListener("compositionend", this.handleCompositionEnd, true);
      this.document.removeEventListener("keydown", this.handleKeyDown, true);
      this.document.removeEventListener("focusin", this.handleFocusIn, true);
      this.document.removeEventListener("focusout", this.handleFocusOut, true);
      this.document.removeEventListener("pointerdown", this.handlePointerDown, true);
      this.window.removeEventListener("scroll", this.handleViewportChange, true);
      this.window.removeEventListener("resize", this.handleViewportChange);
      this.observer?.disconnect();
      this.observer = null;
      if (this.positionTimer !== null) {
        this.window.clearTimeout(this.positionTimer);
        this.positionTimer = null;
      }
      this.styleElement?.remove();
      this.styleElement = null;
      this.controllersByInput = /* @__PURE__ */ new WeakMap();
      this.controllers = /* @__PURE__ */ new Set();
      this.active = null;
    }
    #injectNativeStyle() {
      const existing = this.document.getElementById(SITE_STYLE_ID);
      if (existing) {
        this.styleElement = existing;
        return;
      }
      const style = make(this.document, "style");
      style.id = SITE_STYLE_ID;
      style.textContent = NATIVE_SUPPRESSION_CSS;
      (this.document.head ?? this.document.documentElement).append(style);
      this.styleElement = style;
    }
    #isInput(target) {
      return Boolean(
        target && target.nodeType === 1 && typeof target.matches === "function" && target.matches(CARD_SEARCH_INPUT_SELECTOR)
      );
    }
    #controllerFor(input) {
      let controller = this.controllersByInput.get(input);
      if (controller) return controller;
      controller = {
        input,
        host: null,
        shadow: null,
        panel: null,
        list: null,
        status: null,
        footer: null,
        toast: null,
        query: "",
        prefix: "",
        items: [],
        count: 0,
        highlighted: -1,
        mode: null,
        timer: null,
        fallbackTimer: null,
        toastTimer: null,
        bridgeTimer: null,
        generation: 0,
        composing: false,
        bridge: null,
        initialized: false,
        lastSeenValue: null,
        ariaBackup: null,
        suppressedRoot: null,
        suppressedPrevious: null,
        toastVisible: false,
        pressUntil: 0
      };
      this.controllersByInput.set(input, controller);
      this.controllers.add(controller);
      return controller;
    }
    #allowsCount(input) {
      if (!input.matches(".es-cn-input")) return false;
      const combo = input.closest(CARD_SEARCH_SELECTORS.combo);
      return Boolean(
        combo && (combo.closest(CARD_SEARCH_SELECTORS.comboCountContext) || combo.querySelector(CARD_SEARCH_SELECTORS.comboAddButton))
      );
    }
    #handleInput(event) {
      if (!this.started || this.programmaticEvents.has(event)) return;
      if (!this.#isInput(event.target)) return;
      const controller = this.#controllerFor(event.target);
      if (controller.composing) return;
      if (controller.bridge) this.#abortBridge(controller);
      this.#startFromValue(controller);
    }
    #handleCompositionStart(event) {
      if (!this.started || !this.#isInput(event.target)) return;
      const controller = this.#controllerFor(event.target);
      controller.composing = true;
      this.#cancelQuery(controller);
    }
    #handleCompositionEnd(event) {
      if (!this.started || !this.#isInput(event.target)) return;
      const controller = this.#controllerFor(event.target);
      controller.composing = false;
      if (controller.bridge) this.#abortBridge(controller);
      this.#startFromValue(controller);
    }
    #handleFocusIn(event) {
      if (!this.started || !this.#isInput(event.target)) return;
      const controller = this.#controllerFor(event.target);
      if (controller.composing || controller.bridge) return;
      this.#startFromValue(controller);
    }
    #handleFocusOut(event) {
      if (!this.started || !this.#isInput(event.target)) return;
      const controller = this.#controllerFor(event.target);
      this.window.setTimeout(() => {
        if (!this.started || this.document.activeElement === controller.input) return;
        if (controller.pressUntil > Date.now()) return;
        if (controller.bridge) this.#abortBridge(controller);
        const hasOpenUi = this.active === controller || controller.timer !== null || controller.fallbackTimer !== null;
        if (hasOpenUi) this.#cancelQuery(controller);
      }, 0);
    }
    #handlePointerDown(event) {
      if (!this.started || !this.active) return;
      const controller = this.active;
      const target = event.target;
      if (controller.host && (target === controller.host || controller.host.contains(target))) return;
      if (target === controller.input) return;
      this.#cancelQuery(controller);
    }
    #handleKeyDown(event) {
      if (!this.started || event.isComposing || event.keyCode === 229) return;
      const controller = this.controllersByInput.get(event.target);
      if (!controller || this.active !== controller || !controller.panel) return;
      const { key } = event;
      if (key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.#cancelQuery(controller);
        return;
      }
      if (key === "Tab") {
        this.#cancelQuery(controller);
        return;
      }
      if (key === "ArrowDown" || key === "ArrowUp") {
        if (controller.mode !== "list" || controller.items.length === 0) return;
        event.preventDefault();
        event.stopPropagation();
        const direction = key === "ArrowDown" ? 1 : -1;
        const size = controller.items.length;
        controller.highlighted = (controller.highlighted + direction + size) % size;
        this.#updateHighlight(controller);
        return;
      }
      if (key === "Enter") {
        if (controller.mode === "list" && controller.items.length > 0) {
          event.preventDefault();
          event.stopPropagation();
          this.#choose(controller, controller.items[controller.highlighted] ?? controller.items[0]);
          return;
        }
        if (controller.mode === "loading" || controller.mode === "empty" || controller.mode === "error") {
          event.preventDefault();
          event.stopPropagation();
        }
      }
    }
    #startFromValue(controller) {
      if (!this.started) return;
      const { input } = controller;
      const parsed = parseCardSearchInput(input.value, { allowCount: this.#allowsCount(input) });
      controller.initialized = true;
      controller.lastSeenValue = input.value;
      controller.generation += 1;
      const generation = controller.generation;
      this.#clearQueryTimers(controller);
      this.#clearToast(controller);
      this.#hidePopup(controller);
      controller.query = parsed.query;
      controller.prefix = parsed.prefix;
      controller.items = [];
      controller.count = 0;
      controller.highlighted = -1;
      controller.mode = null;
      if (!controller.query) return;
      if (containsHan(controller.query)) {
        this.#setNativeSuppressed(controller, true);
        controller.timer = this.window.setTimeout(() => {
          controller.timer = null;
          if (!this.#isCurrent(controller, generation)) return;
          if (controller.query.length > MAX_SUGGESTION_QUERY_LENGTH) {
            this.#renderMessage(
              controller,
              "empty",
              "输入的牌名片段过长，请缩短后再试。"
            );
            return;
          }
          this.#query(controller, generation);
        }, this.debounceMs);
        return;
      }
      this.#setNativeSuppressed(controller, false);
      if (!isSearchableQuery(controller.query)) return;
      controller.fallbackTimer = this.window.setTimeout(() => {
        controller.fallbackTimer = null;
        if (!this.#isCurrent(controller, generation)) return;
        if (containsHan(controller.query) || !isSearchableQuery(controller.query)) return;
        if (this.#nativeMatchesQuery(input, controller.query)) return;
        this.#query(controller, generation);
      }, this.fallbackDelayMs);
    }
    #isCurrent(controller, generation) {
      return this.started && controller.generation === generation && controller.input.isConnected && Boolean(controller.query);
    }
    #query(controller, generation) {
      const han = containsHan(controller.query);
      if (!han && this.#nativeMatchesQuery(controller.input, controller.query)) {
        this.#cancelToNative(controller);
        return;
      }
      this.#renderLoading(controller);
      Promise.resolve().then(() => this.nameSearch.suggest(controller.query)).then((result) => {
        if (!this.#isCurrent(controller, generation)) return;
        if (!han && this.#nativeMatchesQuery(controller.input, controller.query)) {
          this.#cancelToNative(controller);
          return;
        }
        controller.count = Number.isFinite(result?.count) ? result.count : result?.items?.length ?? 0;
        const items = Array.isArray(result?.items) ? result.items : [];
        if (items.length === 0) {
          if (han) this.#renderMessage(controller, "empty", "没有找到匹配的牌名，换个写法试试。");
          else this.#hidePopup(controller);
          return;
        }
        controller.items = items;
        controller.highlighted = 0;
        this.#renderItems(controller);
      }).catch((error) => {
        if (!this.#isCurrent(controller, generation)) return;
        if (isQuietHttpFailure(error)) {
          if (han) this.#renderMessage(controller, "empty", "没有找到匹配的牌名，换个写法试试。");
          else this.#hidePopup(controller);
          return;
        }
        this.onError(error);
        this.#renderMessage(controller, "error", cardSearchErrorMessage(error));
      });
    }
    #cancelQuery(controller) {
      controller.generation += 1;
      this.#clearQueryTimers(controller);
      this.#hidePopup(controller);
    }
    #clearQueryTimers(controller) {
      if (controller.timer !== null) {
        this.window.clearTimeout(controller.timer);
        controller.timer = null;
      }
      if (controller.fallbackTimer !== null) {
        this.window.clearTimeout(controller.fallbackTimer);
        controller.fallbackTimer = null;
      }
    }
    #cancelToNative(controller) {
      controller.generation += 1;
      this.#clearQueryTimers(controller);
      this.#hidePopup(controller);
    }
    #nativeRoot(input) {
      if (input.matches(CARD_SEARCH_SELECTORS.commanderInput)) {
        return input.closest(CARD_SEARCH_SELECTORS.commanderRoot) ?? input.parentElement?.parentElement ?? null;
      }
      return input.closest(CARD_SEARCH_SELECTORS.combo) ?? null;
    }
    #nativeList(input) {
      if (input.matches(CARD_SEARCH_SELECTORS.commanderInput)) {
        return this.#nativeRoot(input)?.querySelector(CARD_SEARCH_SELECTORS.commanderList) ?? null;
      }
      return input.closest(CARD_SEARCH_SELECTORS.combo)?.querySelector(CARD_SEARCH_SELECTORS.comboList) ?? null;
    }
    #nativeHasOptions(input) {
      if (input.matches(CARD_SEARCH_SELECTORS.commanderInput)) {
        const list2 = this.#nativeList(input);
        if (!list2) return false;
        return [...list2.querySelectorAll(CARD_SEARCH_SELECTORS.commanderOption)].some((option) => this.#isElementVisible(option));
      }
      const list = this.#nativeList(input);
      if (!list || list.hidden) return false;
      return [...list.querySelectorAll(CARD_SEARCH_SELECTORS.comboOption)].some((option) => this.#isElementVisible(option));
    }
    /**
     * The site keeps its previous candidates visible while the next lookup is
     * in flight. Those old names must not block an mtgch fallback for a new
     * ASCII query such as pinyin. At least one visible native name has to
     * contain the current query to count as an answer to it.
     */
    #nativeMatchesQuery(input, query) {
      const wanted = normalizeName(query);
      if (!wanted) return false;
      const list = this.#nativeList(input);
      if (!list) return false;
      if (!input.matches(CARD_SEARCH_SELECTORS.commanderInput) && list.hidden) return false;
      const selector = input.matches(CARD_SEARCH_SELECTORS.commanderInput) ? CARD_SEARCH_SELECTORS.commanderOption : CARD_SEARCH_SELECTORS.comboOption;
      for (const option of list.querySelectorAll(selector)) {
        if (!this.#isElementVisible(option)) continue;
        if (normalizeName(this.#nativeOptionName(option)).includes(wanted)) return true;
      }
      return false;
    }
    #isElementVisible(element3) {
      if (!element3 || !element3.isConnected) return false;
      try {
        const style = this.window.getComputedStyle?.(element3);
        if (style && (style.display === "none" || style.visibility === "hidden")) return false;
      } catch {
      }
      return true;
    }
    #nativeOptionName(option) {
      const clone = option.cloneNode(true);
      for (const decoration of clone.querySelectorAll('[aria-hidden="true"], .es-num, img')) {
        decoration.remove();
      }
      return String(clone.textContent ?? "").replace(/\s+/g, " ").trim();
    }
    #nativeExactOption(input, canonicalName) {
      if (!this.#nativeHasOptions(input)) return null;
      const wanted = normalizeName(canonicalName);
      if (!wanted) return null;
      const list = this.#nativeList(input);
      if (!list) return null;
      const selector = input.matches(CARD_SEARCH_SELECTORS.commanderInput) ? CARD_SEARCH_SELECTORS.commanderOption : CARD_SEARCH_SELECTORS.comboOption;
      for (const option of list.querySelectorAll(selector)) {
        if (!this.#isElementVisible(option)) continue;
        if (normalizeName(this.#nativeOptionName(option)) === wanted) return option;
      }
      return null;
    }
    #setNativeSuppressed(controller, suppressed) {
      if (!suppressed) {
        const root2 = controller.suppressedRoot;
        if (root2) restoreAttribute(root2, NATIVE_ATTRIBUTE, controller.suppressedPrevious);
        controller.suppressedRoot = null;
        controller.suppressedPrevious = null;
        return;
      }
      const root = this.#nativeRoot(controller.input);
      if (!root) return;
      if (controller.suppressedRoot && controller.suppressedRoot !== root) {
        restoreAttribute(
          controller.suppressedRoot,
          NATIVE_ATTRIBUTE,
          controller.suppressedPrevious
        );
        controller.suppressedRoot = null;
        controller.suppressedPrevious = null;
      }
      if (!controller.suppressedRoot) {
        controller.suppressedRoot = root;
        controller.suppressedPrevious = readAttribute(root, NATIVE_ATTRIBUTE);
      }
      if (root.getAttribute(NATIVE_ATTRIBUTE) !== "suppressed") {
        root.setAttribute(NATIVE_ATTRIBUTE, "suppressed");
      }
    }
    #ensureHost(controller) {
      if (controller.host) return;
      const host = this.document.createElement("div");
      host.id = `es-zh-card-search-host-${++hostSequence}`;
      host.setAttribute("data-es-zh-owned", "");
      host.hidden = true;
      host.style.position = "fixed";
      host.style.left = "0px";
      host.style.top = "0px";
      host.style.width = "0px";
      host.style.zIndex = "2147483000";
      host.style.pointerEvents = "none";
      const shadow = host.attachShadow({ mode: "open" });
      const style = make(this.document, "style");
      style.textContent = PANEL_CSS;
      const panel = make(this.document, "div", "panel");
      panel.hidden = true;
      panel.addEventListener("pointerdown", (event) => event.stopPropagation());
      panel.addEventListener("click", (event) => event.stopPropagation());
      const head = make(this.document, "div", "head");
      const brand = make(this.document, "span", "brand", "MTGCH");
      const hint = make(this.document, "span", "hint", "中文名 · 别称 · 拼音");
      head.append(brand, hint);
      const list = make(this.document, "ul", "list");
      list.id = `${host.id}-list`;
      list.setAttribute("role", "listbox");
      list.setAttribute("aria-label", "中文牌名与别称候选");
      list.hidden = true;
      const status = make(this.document, "p", "status");
      status.setAttribute("role", "status");
      status.hidden = true;
      const footer = make(this.document, "div", "footer");
      footer.hidden = true;
      panel.append(head, list, status, footer);
      const toast = make(this.document, "div", "toast");
      toast.setAttribute("role", "status");
      toast.hidden = true;
      shadow.append(style, panel, toast);
      controller.host = host;
      controller.shadow = shadow;
      controller.panel = panel;
      controller.list = list;
      controller.status = status;
      controller.footer = footer;
      controller.toast = toast;
      this.document.body.append(host);
      this.#applyTheme(controller);
    }
    #applyTheme(controller) {
      if (controller.host) controller.host.setAttribute("data-es-theme", this.theme);
    }
    #showPanel(controller) {
      if (this.active && this.active !== controller) this.#cancelQuery(this.active);
      controller.host.hidden = false;
      controller.panel.hidden = false;
      this.#clearToast(controller);
      if (!controller.ariaBackup) {
        controller.ariaBackup = {
          expanded: readAttribute(controller.input, "aria-expanded"),
          controls: readAttribute(controller.input, "aria-controls"),
          activeDescendant: readAttribute(controller.input, "aria-activedescendant")
        };
      }
      this.active = controller;
      this.#enforceAria(controller);
      this.#position(controller);
    }
    #preparePanel(controller) {
      this.#ensureHost(controller);
      controller.panel.setAttribute("aria-busy", "false");
      controller.list.replaceChildren();
      controller.list.hidden = true;
      controller.status.hidden = true;
      controller.status.classList.remove("is-error");
      controller.footer.hidden = true;
    }
    #renderLoading(controller) {
      this.#ensureHost(controller);
      this.#preparePanel(controller);
      controller.items = [];
      controller.count = 0;
      controller.highlighted = -1;
      controller.mode = "loading";
      controller.status.textContent = "正在查询 mtgch…";
      controller.status.hidden = false;
      controller.panel.setAttribute("aria-busy", "true");
      this.#showPanel(controller);
    }
    #renderMessage(controller, mode, text) {
      this.#ensureHost(controller);
      this.#preparePanel(controller);
      controller.items = [];
      controller.highlighted = -1;
      controller.mode = mode;
      controller.status.textContent = text;
      controller.status.hidden = false;
      controller.status.classList.toggle("is-error", mode === "error");
      this.#showPanel(controller);
    }
    #renderItems(controller) {
      this.#ensureHost(controller);
      this.#preparePanel(controller);
      controller.mode = "list";
      for (const [index, suggestion] of controller.items.entries()) {
        const option = make(this.document, "li", "option");
        option.id = `${controller.list.id}-opt-${index}`;
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", index === controller.highlighted ? "true" : "false");
        const primary = make(this.document, "div", "zh", suggestion.display);
        option.append(primary);
        if (suggestion.secondary) option.append(make(this.document, "div", "en", suggestion.secondary));
        option.addEventListener("pointerdown", (event) => {
          event.preventDefault();
          event.stopPropagation();
          controller.pressUntil = Date.now() + 500;
        });
        option.addEventListener("pointerenter", () => {
          if (controller.mode !== "list" || controller.highlighted === index) return;
          controller.highlighted = index;
          this.#updateHighlight(controller);
        });
        option.addEventListener("click", (event) => {
          event.stopPropagation();
          this.#choose(controller, suggestion);
        });
        controller.list.append(option);
      }
      controller.list.hidden = false;
      const total = controller.items.length;
      const count = controller.count > total ? `共 ${controller.count} 个候选，显示前 ${total} 个` : `${total} 个候选`;
      controller.footer.textContent = `${count} · 来自 mtgch · ↑↓ 选择，Enter 确认`;
      controller.footer.hidden = false;
      this.#showPanel(controller);
    }
    #updateHighlight(controller) {
      const options = controller.list?.querySelectorAll('[role="option"]') ?? [];
      for (const [index, option] of [...options].entries()) {
        option.setAttribute("aria-selected", index === controller.highlighted ? "true" : "false");
      }
      this.#enforceAria(controller);
      const active = options[controller.highlighted];
      if (active && typeof active.scrollIntoView === "function") {
        active.scrollIntoView({ block: "nearest" });
      }
    }
    #enforceAria(controller) {
      if (this.active !== controller) return;
      const { input } = controller;
      if (input.getAttribute("aria-expanded") !== "true") input.setAttribute("aria-expanded", "true");
      if (input.getAttribute("aria-controls") !== controller.list.id) {
        input.setAttribute("aria-controls", controller.list.id);
      }
      const active = controller.mode === "list" && controller.highlighted >= 0 ? controller.list.children[controller.highlighted] : null;
      if (active && active.id) {
        if (input.getAttribute("aria-activedescendant") !== active.id) {
          input.setAttribute("aria-activedescendant", active.id);
        }
      } else if (input.hasAttribute("aria-activedescendant")) {
        input.removeAttribute("aria-activedescendant");
      }
    }
    #restoreAria(controller) {
      const backup = controller.ariaBackup;
      if (!backup) return;
      controller.ariaBackup = null;
      const { input } = controller;
      restoreAttribute(input, "aria-expanded", backup.expanded);
      restoreAttribute(input, "aria-controls", backup.controls);
      restoreAttribute(input, "aria-activedescendant", backup.activeDescendant);
      if (!this.#nativeHasOptions(input)) return;
      input.setAttribute("aria-expanded", "true");
      const list = this.#nativeList(input);
      if (list?.id) input.setAttribute("aria-controls", list.id);
      const highlighted = list?.querySelector('[role="option"][aria-selected="true"]');
      if (highlighted?.id) input.setAttribute("aria-activedescendant", highlighted.id);
      else input.removeAttribute("aria-activedescendant");
    }
    #hidePopup(controller) {
      if (controller.panel) controller.panel.hidden = true;
      if (controller.host && !controller.toastVisible) controller.host.hidden = true;
      if (controller.panel) controller.panel.setAttribute("aria-busy", "false");
      if (controller.list) {
        controller.list.replaceChildren();
        controller.list.hidden = true;
      }
      if (controller.status) {
        controller.status.textContent = "";
        controller.status.hidden = true;
        controller.status.classList.remove("is-error");
      }
      if (controller.footer) controller.footer.hidden = true;
      this.#restoreAria(controller);
      if (this.active === controller) this.active = null;
      controller.items = [];
      controller.count = 0;
      controller.highlighted = -1;
      controller.mode = null;
      this.#setNativeSuppressed(controller, false);
    }
    #position(controller) {
      if (!controller.host || controller.host.hidden) return;
      const rect = controller.input.getBoundingClientRect();
      const viewportWidth = this.window.innerWidth || this.document.documentElement?.clientWidth || 1024;
      const viewportHeight = this.window.innerHeight || this.document.documentElement?.clientHeight || 768;
      const box = !controller.panel.hidden ? controller.panel : controller.toast;
      const available = Math.max(160, viewportWidth - POSITION_MARGIN * 2);
      const width = Math.min(Math.max(rect.width || 0, 280), available);
      const left = clamp(
        rect.left || 0,
        POSITION_MARGIN,
        Math.max(POSITION_MARGIN, viewportWidth - width - POSITION_MARGIN)
      );
      controller.host.style.width = `${width}px`;
      controller.host.style.left = `${left}px`;
      const height = box?.getBoundingClientRect?.().height || 0;
      let top = (rect.bottom ?? 0) + POSITION_GAP;
      const above = (rect.top ?? 0) - height - POSITION_GAP;
      if (top + height > viewportHeight - POSITION_MARGIN && above >= POSITION_MARGIN) {
        top = above;
      } else {
        top = clamp(
          top,
          POSITION_MARGIN,
          Math.max(POSITION_MARGIN, viewportHeight - height - POSITION_MARGIN)
        );
      }
      controller.host.style.top = `${top}px`;
    }
    #schedulePosition() {
      if (!this.started || this.positionTimer !== null) return;
      this.positionTimer = this.window.setTimeout(() => {
        this.positionTimer = null;
        for (const controller of this.controllers) {
          if (controller.host && !controller.host.hidden) this.#position(controller);
        }
      }, 0);
    }
    #handleViewportChange() {
      if (!this.started) return;
      for (const controller of [...this.controllers]) {
        if (!controller.input.isConnected) {
          this.#disposeController(controller);
          continue;
        }
        if (controller.host && !controller.host.hidden) this.#position(controller);
      }
    }
    #handleMutations() {
      if (!this.started) return;
      this.#adoptActiveInput();
      for (const controller of [...this.controllers]) {
        if (!controller.input.isConnected) {
          this.#disposeController(controller);
          continue;
        }
        if (!controller.composing && !controller.bridge && this.document.activeElement === controller.input && controller.input.value !== controller.lastSeenValue) {
          this.#startFromValue(controller);
        }
        if (controller.bridge) this.#checkBridge(controller);
        if (controller.query && !containsHan(controller.query) && (this.active === controller || controller.timer !== null || controller.fallbackTimer !== null) && this.#nativeMatchesQuery(controller.input, controller.query)) {
          this.#cancelToNative(controller);
        }
        if (this.active === controller) this.#enforceAria(controller);
      }
      if (this.active?.host) this.#position(this.active);
    }
    #adoptActiveInput() {
      if (!this.started) return;
      const active = this.document.activeElement;
      if (!this.#isInput(active)) return;
      const controller = this.#controllerFor(active);
      if (controller.composing || controller.bridge) return;
      if (!controller.initialized || controller.lastSeenValue !== active.value) {
        this.#startFromValue(controller);
      }
    }
    #choose(controller, suggestion) {
      if (!this.started || this.active !== controller || controller.mode !== "list") return;
      if (!suggestion?.english) return;
      const { input } = controller;
      const desired = `${controller.prefix}${suggestion.english}`;
      controller.generation += 1;
      this.#clearQueryTimers(controller);
      this.#hidePopup(controller);
      this.#clearToast(controller);
      this.#ensureHost(controller);
      this.#setInputValue(input, desired);
      controller.lastSeenValue = desired;
      const bridge = {
        canonical: suggestion.english,
        desired,
        deadline: Date.now() + this.bridgeTimeoutMs,
        timer: null
      };
      controller.bridge = bridge;
      try {
        input.focus({ preventScroll: true });
      } catch {
        input.focus();
      }
      this.#dispatchValueInput(input, desired);
      bridge.timer = this.window.setTimeout(() => this.#pollBridge(controller, bridge), 0);
    }
    #setInputValue(input, value) {
      const prototype = this.window.HTMLInputElement?.prototype;
      const descriptor = prototype ? Object.getOwnPropertyDescriptor(prototype, "value") : null;
      if (descriptor?.set) descriptor.set.call(input, value);
      else input.value = value;
    }
    #dispatchValueInput(input, value) {
      let event;
      try {
        const InputEventCtor = this.window.InputEvent;
        if (typeof InputEventCtor === "function") {
          event = new InputEventCtor("input", {
            bubbles: true,
            inputType: "insertReplacementText",
            data: value
          });
        }
      } catch {
        event = null;
      }
      if (!event) {
        event = new this.window.Event("input", { bubbles: true });
      }
      this.programmaticEvents.add(event);
      try {
        input.dispatchEvent(event);
      } finally {
        this.programmaticEvents.delete(event);
      }
    }
    #pollBridge(controller, bridge) {
      bridge.timer = null;
      if (!this.started || controller.bridge !== bridge) return;
      this.#checkBridge(controller);
      if (controller.bridge !== bridge) return;
      if (Date.now() >= bridge.deadline) {
        this.#finishBridge(controller, false);
        return;
      }
      bridge.timer = this.window.setTimeout(
        () => this.#pollBridge(controller, bridge),
        this.bridgePollMs
      );
    }
    #checkBridge(controller) {
      const bridge = controller.bridge;
      if (!bridge) return;
      if (!controller.input.isConnected) {
        this.#finishBridge(controller, false, { notify: false });
        return;
      }
      const option = this.#nativeExactOption(controller.input, bridge.canonical);
      if (!option) return;
      this.#finishBridge(controller, true);
      try {
        option.click();
      } catch (error) {
        this.onError(error);
        this.#showToast(controller, "已换成英文牌名，请从站点列表中选择。");
      }
    }
    #finishBridge(controller, success, { notify = true } = {}) {
      const bridge = controller.bridge;
      if (!bridge) return;
      if (bridge.timer !== null) {
        this.window.clearTimeout(bridge.timer);
        bridge.timer = null;
      }
      controller.bridge = null;
      if (!success && notify) {
        this.#showToast(controller, "已换成英文牌名，请从站点列表中选择。");
      }
    }
    #abortBridge(controller) {
      this.#finishBridge(controller, false, { notify: false });
    }
    #showToast(controller, message) {
      this.#ensureHost(controller);
      this.#clearToast(controller);
      controller.toast.textContent = message;
      controller.toast.hidden = false;
      controller.toastVisible = true;
      controller.host.hidden = false;
      this.#position(controller);
      controller.toastTimer = this.window.setTimeout(() => {
        controller.toastTimer = null;
        this.#clearToast(controller);
      }, this.toastMs);
    }
    #clearToast(controller) {
      if (controller.toastTimer !== null) {
        this.window.clearTimeout(controller.toastTimer);
        controller.toastTimer = null;
      }
      controller.toastVisible = false;
      if (controller.toast) {
        controller.toast.hidden = true;
        controller.toast.textContent = "";
      }
      if (controller.host && controller.panel?.hidden) controller.host.hidden = true;
    }
    #disposeController(controller) {
      controller.generation += 1;
      this.#clearQueryTimers(controller);
      this.#finishBridge(controller, false, { notify: false });
      this.#clearToast(controller);
      this.#hidePopup(controller);
      controller.host?.remove();
      controller.host = null;
      controller.shadow = null;
      controller.panel = null;
      controller.list = null;
      controller.status = null;
      controller.footer = null;
      controller.toast = null;
      this.controllers.delete(controller);
      this.controllersByInput.delete(controller.input);
    }
  };

  // src/main.js
  var LOG_PREFIX = "[Endstep 中文汉化]";
  function reportError(message, error) {
    console.warn(`${LOG_PREFIX} ${message}`, error);
  }
  function waitForBody() {
    if (document.body) return Promise.resolve();
    return new Promise((resolve) => {
      document.addEventListener("DOMContentLoaded", () => resolve(), { once: true });
    });
  }
  function parseSettingsValue(raw) {
    if (typeof raw === "string") return parseStoredSettings(raw);
    return normalizeSettings(raw);
  }
  async function boot() {
    await waitForBody();
    let settings = parseSettingsValue(await Promise.resolve(gmGetValue(SETTINGS_KEY, "")));
    let settingsPanel = null;
    const store = gmStore();
    const cache = new CardCache({
      store,
      onError: (error) => reportError("卡牌缓存读写失败", error)
    });
    await cache.load();
    const canUseXhr = hasGmXhr();
    const client = canUseXhr ? new MtgchClient({ transport: gmXhrTransport }) : {
      baseUrl: MTGCH_API_BASE,
      status: { pauseUntil: 0 },
      async search() {
        const error = new Error("当前油猴管理器未提供跨域请求 API");
        error.code = "gm_unavailable";
        error.retryable = false;
        throw error;
      },
      async autocomplete() {
        const error = new Error("当前油猴管理器未提供跨域请求 API");
        error.code = "gm_unavailable";
        error.retryable = false;
        throw error;
      }
    };
    const catalog = new CardCatalog({
      client,
      cache,
      onChange: (status) => settingsPanel?.updateStatus(status)
    });
    if (!canUseXhr) {
      catalog.noteError(
        "gm_unavailable",
        "当前油猴管理器未提供 GM_xmlhttpRequest；请使用 Tampermonkey 或 Violentmonkey 并重新安装脚本。"
      );
    }
    const nameSearch = new NameSearch({ client });
    const uiLocalizer = new UiLocalizer({
      document,
      window,
      rules: UI_RULES,
      enabled: false,
      onError: (error) => reportError("界面翻译失败", error)
    });
    const cardLocalizer = new CardLocalizer({
      catalog,
      document,
      window,
      translateNames: settings.cardNames,
      showText: settings.cardText
    });
    const stackLocalizer = new StackLocalizer({
      catalog,
      document,
      window,
      translateNames: settings.cardNames,
      translateText: settings.cardText
    });
    const cardSearch = new CardSearchAssistant({
      document,
      window,
      nameSearch,
      onError: (error) => reportError("中文查牌失败", error)
    });
    const applySettings = () => {
      if (!settings.enabled) {
        uiLocalizer.setEnabled(false);
        cardLocalizer.stop();
        stackLocalizer.stop();
        cardSearch.setEnabled(false);
        return;
      }
      cardLocalizer.setTranslateNames(settings.cardNames);
      cardLocalizer.setShowText(settings.cardText);
      stackLocalizer.setTranslateNames(settings.cardNames);
      stackLocalizer.setTranslateText(settings.cardText);
      cardLocalizer.start();
      stackLocalizer.start();
      uiLocalizer.setEnabled(settings.ui);
      cardSearch.setEnabled(settings.cardSearch);
    };
    const saveSettings = (next) => {
      settings = normalizeSettings(next);
      gmSetValue(SETTINGS_KEY, serializeSettings(settings));
      applySettings();
      settingsPanel?.updateStatus(catalog.status());
    };
    const refreshCards = async () => {
      await catalog.clearCache();
      nameSearch.clearCache();
      if (cardLocalizer.started) await cardLocalizer.refresh();
      if (stackLocalizer.started) stackLocalizer.refresh();
    };
    settingsPanel = new SettingsPanel({
      document,
      window,
      getSettings: () => ({ ...settings }),
      onChange: saveSettings,
      onRefresh: refreshCards,
      getStatus: () => catalog.status()
    });
    settingsPanel.updateStatus(catalog.status());
    watchSiteTheme(document, window, (theme) => {
      cardLocalizer.setTheme(theme);
      settingsPanel.setTheme(theme);
      cardSearch.setTheme(theme);
    });
    const moreMenu = new MoreMenuIntegration({
      document,
      window,
      onOpen: () => settingsPanel.open()
    });
    moreMenu.start();
    const menuRegistered = gmRegisterMenuCommand("Endstep 汉化设置…", () => {
      settingsPanel.open();
    });
    if (!menuRegistered) {
      reportError("无法注册油猴菜单，请确认脚本运行在 Tampermonkey 或 Violentmonkey 中。", new Error("GM_registerMenuCommand unavailable"));
    }
    if (!canUseXhr) {
      reportError("GM_xmlhttpRequest 不可用，卡牌译文将无法获取。", new Error("GM_xmlhttpRequest unavailable"));
    }
    applySettings();
    window.addEventListener("pagehide", () => {
      cache.flush().catch((error) => reportError("退出前保存缓存失败", error));
    }, { once: true });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      boot().catch((error) => reportError("初始化失败", error));
    }, { once: true });
  } else {
    boot().catch((error) => reportError("初始化失败", error));
  }
})();

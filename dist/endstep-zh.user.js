// ==UserScript==
// @name         Endstep 中文汉化
// @name:en      Endstep Chinese Localization
// @namespace    https://endstep.cc/
// @version      1.2.5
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
    '[data-testid="card-name-overlay"]:not([role="radiogroup"])'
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
  var STACK_INLINE_SELECTOR = `${STACK_ABILITY_ROOT_SELECTOR}, ${STACK_SPELL_DESCRIPTION_SELECTOR}`;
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
    "script, style, noscript, template, code, pre, textarea, svg, math",
    '[contenteditable="true"]',
    "[data-es-zh-owned]",
    "[data-es-zh-skip]",
    '[data-testid^="chat"]',
    '[class*="chat-panel"]',
    '[class*="chat-body"]',
    '[class*="chat-log"]',
    '[data-testid="card-text-fallback"]',
    ".es-pname",
    ".es-play-rowbtn"
  ];
  var UI_SKIP_SELECTOR = UI_SKIP_SELECTORS.join(", ");
  var UI_ATTRIBUTE_NAMES = ["title", "aria-label", "placeholder"];
  function isInsideOwnUi(node) {
    const element3 = node?.nodeType === 1 ? node : node?.parentElement;
    return Boolean(element3?.closest?.("[data-es-zh-owned]"));
  }
  function isUiSkipElement(element3) {
    return Boolean(element3?.closest?.(UI_SKIP_SELECTOR));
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
  position: fixed;
  top: 0;
  left: 0;
  box-sizing: border-box;
  width: min(390px, calc(100vw - 24px));
  max-height: min(72vh, 640px);
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  pointer-events: auto;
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
@keyframes es-card-preview-in {
  0% { opacity: 0; transform: scale(0.95); }
  100% { opacity: 1; transform: scale(1); }
}
.panel.preview-enter {
  animation: es-card-preview-in 150ms ease-out both;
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
      onRetry = () => {
      },
      onHide = () => {
      },
      resolveNativePreview = null
    }) {
      this.document = document2;
      this.window = window2;
      this.onRetry = onRetry;
      this.onHide = onHide;
      this.resolveNativePreview = resolveNativePreview;
      this.host = document2.createElement("div");
      this.host.setAttribute("data-es-zh-owned", "");
      this.host.setAttribute("data-es-zh-overlay", "");
      this.host.style.cssText = [
        "all: initial",
        "position: fixed",
        "top: 0",
        "left: 0",
        "width: 0",
        "height: 0",
        "z-index: 2147483646",
        "pointer-events: none"
      ].join(";");
      this.shadow = this.host.attachShadow({ mode: "open" });
      const style = document2.createElement("style");
      style.textContent = OVERLAY_CSS;
      this.shadow.append(style);
      this.panel = element(document2, "section", "panel");
      this.panel.hidden = true;
      this.panel.setAttribute("role", "region");
      this.panel.setAttribute("aria-label", "卡牌中文译文");
      this.panel.setAttribute("aria-live", "polite");
      this.shadow.append(this.panel);
      this.current = null;
      this.fallbackElement = null;
      this.fallbackRect = null;
      this.nativeMatch = null;
      this.pinned = false;
      this.repositionScheduled = false;
      this.viewportHandler = () => this.scheduleReposition();
      window2.addEventListener?.("resize", this.viewportHandler, { passive: true });
      window2.addEventListener?.("scroll", this.viewportHandler, true);
      this.#installPropagationGuards();
    }
    mount() {
      if (!this.host.isConnected) {
        (this.document.body ?? this.document.documentElement).append(this.host);
      }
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
    openLoading(name, anchorElement) {
      this.mount();
      this.current = { name, token: Symbol(name) };
      this.fallbackElement = anchorElement;
      this.fallbackRect = this.#safeRect(anchorElement);
      this.nativeMatch = null;
      this.pinned = false;
      this.#refreshNativePreview();
      this.#clearPanelSize();
      this.panel.hidden = false;
      this.#renderHeader(name);
      const body = element(this.document, "div", "body");
      const status = element(this.document, "p", "status", "正在向 mtgch 获取中文译文…");
      status.setAttribute("role", "status");
      body.append(status);
      this.#renderFooter(body);
      this.#replaceBody(body);
      this.reposition();
      if (this.panel.classList.contains("card-sized")) this.#restartEnterAnimation();
    }
    setValue(name, value, anchorElement) {
      if (!this.current || this.current.name !== name) return;
      if (anchorElement) {
        this.fallbackElement = anchorElement;
        const rect = this.#safeRect(anchorElement);
        if (rect) this.fallbackRect = rect;
      }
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
    hide(force = false) {
      if (!this.current) return;
      if (this.pinned && !force) return;
      this.current = null;
      this.fallbackElement = null;
      this.fallbackRect = null;
      this.nativeMatch = null;
      this.pinned = false;
      this.panel.hidden = true;
      this.panel.replaceChildren();
      this.#clearPanelSize();
      this.panel.style.left = "";
      this.panel.style.top = "";
      this.panel.classList.remove("preview-enter");
      this.onHide();
    }
    /**
     * Re-check endstep's own large card preview. It is mounted in a portal after
     * the hover starts, so the localizer calls this while a preview is opening.
     */
    refreshPreviewAnchor() {
      if (!this.current || this.panel.hidden) return false;
      const found = this.#refreshNativePreview();
      this.reposition();
      return found;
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
      const margin = 12;
      const gap = 12;
      const viewportWidth = Number(this.window.innerWidth) || 0;
      const viewportHeight = Number(this.window.innerHeight) || 0;
      if (viewportWidth <= 0 || viewportHeight <= 0) return;
      this.#refreshNativePreview();
      let width;
      let height;
      let placementRect;
      let anchorTop;
      if (this.nativeMatch) {
        const { cardRect, placementRect: nativePlacement } = this.nativeMatch;
        if (!cardRect) return;
        width = cardRect.width;
        height = cardRect.height;
        placementRect = nativePlacement ?? cardRect;
        anchorTop = cardRect.top;
        this.#applyCardSize(width, height);
      } else {
        const fallback = this.fallbackElement?.isConnected ? this.#safeRect(this.fallbackElement) : this.fallbackRect;
        if (!fallback) return;
        placementRect = fallback;
        anchorTop = fallback.top;
        if (this.#isLargeCardImage(this.fallbackElement, fallback)) {
          width = fallback.width;
          height = fallback.height;
          this.#applyCardSize(width, height);
        } else {
          this.#clearPanelSize();
          this.panel.style.left = "0px";
          this.panel.style.top = "0px";
          const panelRect = this.panel.getBoundingClientRect();
          width = panelRect.width || 390;
          height = panelRect.height || 260;
        }
      }
      let left;
      if (placementRect.right + gap + width <= viewportWidth - margin) {
        left = placementRect.right + gap;
      } else if (placementRect.left - gap - width >= margin) {
        left = placementRect.left - gap - width;
      } else {
        left = clamp(placementRect.left, margin, Math.max(margin, viewportWidth - width - margin));
      }
      const top = clamp(anchorTop, margin, Math.max(margin, viewportHeight - height - margin));
      this.panel.style.left = `${left}px`;
      this.panel.style.top = `${top}px`;
    }
    #refreshNativePreview() {
      if (!this.current || typeof this.resolveNativePreview !== "function") return false;
      const match = this.resolveNativePreview(this.current.name);
      if (!match?.cardElement?.isConnected) return false;
      this.nativeMatch = match;
      return true;
    }
    #applyCardSize(width, height) {
      this.panel.classList.add("card-sized");
      this.panel.style.width = `${width}px`;
      this.panel.style.height = `${height}px`;
      this.panel.style.maxHeight = "none";
    }
    #clearPanelSize() {
      this.panel.classList.remove("card-sized");
      this.panel.classList.remove("preview-enter");
      this.panel.style.width = "";
      this.panel.style.height = "";
      this.panel.style.maxHeight = "";
    }
    #restartEnterAnimation() {
      this.panel.classList.remove("preview-enter");
      void this.panel.offsetWidth;
      this.panel.classList.add("preview-enter");
    }
    #isLargeCardImage(element3, rect) {
      if (!element3?.matches?.(CARD_IMAGE_SELECTOR)) return false;
      if (rect.width < 180 || rect.height < 240) return false;
      const ratio = rect.width / rect.height;
      return ratio > 0.45 && ratio < 1.05;
    }
    #safeRect(element3) {
      try {
        const rect = element3.getBoundingClientRect();
        if (!rect || rect.width === 0 && rect.height === 0) return null;
        return {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height
        };
      } catch {
        return null;
      }
    }
    #installPropagationGuards() {
      this.panel.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        this.hide(true);
      });
      const stop = (event) => event.stopPropagation();
      for (const type of ["click", "pointerdown", "keydown", "wheel"]) {
        this.panel.addEventListener(type, stop);
      }
    }
    #renderHeader(name, value) {
      const top = element(this.document, "div", "top");
      const copy = element(this.document, "div", "top-copy");
      copy.append(element(this.document, "div", "kicker", "中文卡牌译文"));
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
      const actions = element(this.document, "div", "actions");
      const pin = element(this.document, "button", "", this.pinned ? "已固定" : "固定");
      pin.type = "button";
      pin.setAttribute("aria-pressed", String(this.pinned));
      pin.setAttribute("aria-label", this.pinned ? "取消固定译文" : "固定译文");
      pin.addEventListener("click", () => {
        this.pinned = !this.pinned;
        pin.textContent = this.pinned ? "已固定" : "固定";
        pin.setAttribute("aria-pressed", String(this.pinned));
        pin.setAttribute("aria-label", this.pinned ? "取消固定译文" : "固定译文");
      });
      const close = element(this.document, "button", "", "关闭");
      close.type = "button";
      close.setAttribute("aria-label", "关闭卡牌译文");
      close.addEventListener("click", () => this.hide(true));
      actions.append(pin, close);
      top.append(copy, actions);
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
        const row = element(this.document, "div", "retry-row");
        const retry = element(this.document, "button", "retry", "重试");
        retry.type = "button";
        retry.addEventListener("click", () => {
          this.setLoading(name);
          this.onRetry(name);
        });
        row.append(retry);
        body.append(row);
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
      if (value.record.faces.some((face) => face.enType || face.enText)) {
        const details = element(this.document, "details", "original");
        details.append(element(this.document, "summary", "", "查看英文原文"));
        for (const face of value.record.faces) {
          const original = element(this.document, "div", "original-face");
          original.append(element(this.document, "h4", "", face.enName));
          if (face.enType) original.append(element(this.document, "p", "type", face.enType));
          if (face.enText) original.append(element(this.document, "p", "text", face.enText));
          details.append(original);
        }
        body.append(details);
      }
    }
    #renderFooter(body) {
      body.append(element(
        this.document,
        "div",
        "footer",
        "译文来源：mtgch.com · 实时获取"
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
      const textMatched = images.length === 0 && textMatches(container.textContent ?? "", aliases);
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
  var NATIVE_PREVIEW_WAIT_MS = 300;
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
      hideDelayMs = HIDE_DELAY_MS,
      nativePreviewWaitMs = NATIVE_PREVIEW_WAIT_MS
    }) {
      this.catalog = catalog;
      this.document = document2;
      this.window = window2;
      this.translateNames = Boolean(translateNames);
      this.showText = Boolean(showText);
      this.openDelayMs = openDelayMs;
      this.hideDelayMs = hideDelayMs;
      this.nativePreviewWaitMs = nativePreviewWaitMs;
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
      this.pendingFallbackTimer = null;
      this.hideTimer = null;
      this.previewAnchorTimer = null;
      this.overlay = new CardOverlay({
        document: document2,
        window: window2,
        onRetry: (name) => this.#retryActive(name),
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
        this.#hideNow(true);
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
            this.overlay.setValue(this.active.name, value, this.active.anchorElement);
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
      if (this.overlay.pinned) return;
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
      this.pendingFallbackTimer = setTimeout(() => {
        this.pendingFallbackTimer = null;
        if (this.pendingOpen !== pending) return;
        this.#openNow(pending.name, pending.anchorElement);
      }, delay + this.nativePreviewWaitMs);
    }
    #tryOpenPending() {
      const pending = this.pendingOpen;
      if (!pending) return;
      if (!this.started || !this.showText) {
        this.#cancelOpen();
        return;
      }
      if (!this.#resolveNativePreview(pending.name)) return;
      this.#openNow(pending.name, pending.anchorElement);
    }
    #openNow(name, anchorElement) {
      if (this.overlay.pinned) return;
      const clean = cleanDisplayName(name);
      if (!clean) return;
      this.#cancelOpen();
      const key = normalizeName(clean);
      const token = Symbol(clean);
      this.active = { name: clean, key, token, anchorElement };
      this.overlay.openLoading(clean, anchorElement);
      this.#startPreviewAnchorWatch(token);
      const known = this.resolved.get(key);
      if (known && known.status !== "error") {
        this.overlay.setValue(clean, known, anchorElement);
      }
      this.#request(clean, { useResolved: false, retryError: true }).then((value) => {
        if (!this.active || this.active.token !== token || !this.showText) return;
        if (value.status === "error" && known && known.status !== "error") return;
        this.overlay.setValue(clean, value, anchorElement);
      });
    }
    #retryActive(name) {
      if (!this.active || this.active.name !== name) return;
      const token = this.active.token;
      this.overlay.setLoading(name);
      this.#request(name, { force: true }).then((value) => {
        if (!this.active || this.active.token !== token) return;
        this.overlay.setValue(name, value, this.active.anchorElement);
      });
    }
    #scheduleHide(delay = this.hideDelayMs) {
      if (this.overlay.pinned) return;
      if (!this.active) {
        this.#cancelOpen();
        return;
      }
      this.#cancelOpen();
      if (this.hideTimer !== null) return;
      const token = this.active.token;
      this.hideTimer = setTimeout(() => {
        this.hideTimer = null;
        if (!this.active || this.active.token !== token || this.overlay.pinned) return;
        this.overlay.hide();
      }, delay);
    }
    #cancelOpen() {
      if (this.openTimer !== null) {
        clearTimeout(this.openTimer);
        this.openTimer = null;
      }
      if (this.pendingFallbackTimer !== null) {
        clearTimeout(this.pendingFallbackTimer);
        this.pendingFallbackTimer = null;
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
      let remaining = 12;
      const tick = () => {
        this.previewAnchorTimer = null;
        if (!this.active || this.active.token !== token || !this.overlay.isOpen() || !this.showText) {
          return;
        }
        this.overlay.refreshPreviewAnchor();
        remaining -= 1;
        if (remaining > 0) {
          this.previewAnchorTimer = setTimeout(tick, 120);
        }
      };
      this.previewAnchorTimer = setTimeout(tick, 60);
    }
    #stopPreviewAnchorWatch() {
      if (this.previewAnchorTimer !== null) {
        clearTimeout(this.previewAnchorTimer);
        this.previewAnchorTimer = null;
      }
    }
    #hideNow(force = false) {
      this.#cancelOpen();
      this.#cancelHide();
      if (this.overlay.isOpen()) this.overlay.hide(force);
      else this.#onOverlayHidden();
    }
    #clearOverlay() {
      this.#cancelOpen();
      this.#cancelHide();
      if (this.overlay.isOpen()) this.overlay.hide(true);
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
    return text.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean);
  }
  function normalizeEnglish(text, names, targets = []) {
    if (typeof text !== "string") return "";
    let value = text.normalize("NFKC").replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014\u2212]/g, "-").toLowerCase();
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
    return value.replace(/\b(?:this|that)\s+(?:creature|permanent|card|land|artifact|enchantment|planeswalker|spell|object)\b/g, SELF).replace(/\bcardname\b/g, SELF).replace(/\bit\b/g, SELF).replace(/~/g, SELF).replace(/\bany target\b/g, TARGET).replace(/\benters the battlefield\b/g, "enters").replace(/\bleaves the battlefield\b/g, "leaves").replace(/[.\s]+$/g, "").replace(/\s+/g, " ").trim();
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
    let prefix = 0;
    while (prefix < description.length && prefix < candidate.length && description[prefix] === candidate[prefix]) {
      prefix += 1;
    }
    let suffix = 0;
    while (suffix < description.length - prefix && suffix < candidate.length - prefix && description[description.length - 1 - suffix] === candidate[candidate.length - 1 - suffix]) {
      suffix += 1;
    }
    const descriptionMiddle = description.slice(prefix, description.length - suffix);
    const candidateMiddle = candidate.slice(prefix, candidate.length - suffix);
    if (!descriptionMiddle.includes(TARGET) || !candidateMiddle.includes("target")) return false;
    const leftover = descriptionMiddle.split(TARGET).join("").replace(/[\s,.;:()\-]+/g, "").toLowerCase();
    if (leftover && !/^(?:and|or)+$/.test(leftover)) return false;
    const candidateWords = candidateMiddle.trim().split(/\s+/).filter(Boolean);
    return candidateWords.length > 0 && candidateWords.length <= 10;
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
  function translateAbilityText(value, description, {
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
    const translated = [...matches][0];
    return `${zhPrefix ? `${zhPrefix} - ` : ""}${translated}${suffix}`;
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
  function imageToken(image) {
    return image.getAttribute("alt") || image.getAttribute("title") || "";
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
      text += entry.kind === "text" ? entry.node.nodeValue ?? "" : entry.token;
    }
    return text;
  }
  function planBodyUpdate(entries, translated) {
    const { segments, tokens } = splitAbilitySymbols(translated);
    const originalTokens = entries.filter((entry) => entry.kind === "symbol").map((entry) => entry.token);
    if (tokens.length !== originalTokens.length || tokens.some((token, index) => token !== originalTokens[index])) {
      return null;
    }
    const groups = [[]];
    for (const entry of entries) {
      if (entry.kind === "text") groups[groups.length - 1].push(entry.node);
      else groups.push([]);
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
        for (const binding of this.bindings.values()) this.#restoreName(binding);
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
        for (const binding of this.bindings.values()) this.#restoreBody(binding);
        return;
      }
      if (!this.started) return;
      for (const binding of this.bindings.values()) this.#ensureValue(binding);
    }
    #restoreAll() {
      for (const binding of this.bindings.values()) {
        this.#restoreName(binding);
        this.#restoreBody(binding);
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
      if (binding.bodyEntries && binding.bodyApplied) {
        for (const entry of binding.bodyEntries) {
          if (entry.kind !== "text") continue;
          const applied = binding.bodyApplied.get(entry.node);
          if (applied !== void 0 && entry.node.nodeValue === applied) {
            entry.node.nodeValue = entry.original;
          }
        }
      }
      binding.bodyApplied = null;
      binding.bodyAppliedRendered = null;
      if (binding.titleOriginal !== null && binding.body && binding.body.getAttribute("title") === binding.titleApplied) {
        binding.body.setAttribute("title", binding.titleOriginal);
      }
      binding.titleApplied = null;
    }
    #processRoot(root) {
      const spellDescription = root.matches(STACK_SPELL_DESCRIPTION_SELECTOR);
      let binding = this.bindings.get(root);
      if (!binding) {
        binding = { root, spellDescription };
        this.bindings.set(root, binding);
      }
      if (spellDescription) this.#syncSpellName(binding, root);
      else this.#syncName(binding, root);
      this.#syncBody(binding, root);
      this.#ensureValue(binding);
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
      const nameElement = abilityNameElement(root);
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
      const body = binding.spellDescription ? root : root.querySelector(STACK_ABILITY_BODY_SELECTOR);
      const collected = body ? collectBody(body) : null;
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
      const current = inlineText(binding.bodyEntries);
      if (current === binding.bodyAppliedRendered) return;
      if (current === binding.bodyOriginalText) {
        this.#restoreBody(binding);
        return;
      }
      binding.bodyEntries = collected.entries;
      binding.bodyOriginalText = collected.text;
      binding.bodyApplied = null;
      binding.bodyAppliedRendered = null;
      binding.titleOriginal = body.hasAttribute("title") ? body.getAttribute("title") : null;
      binding.titleApplied = null;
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
        if (binding.key !== key || !binding.root.isConnected) continue;
        this.#applyValue(binding, value);
      }
    }
    #applyValue(binding, value) {
      this.#applyName(binding, value);
      this.#applyBody(binding, value);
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
      if (!this.translateText || !binding.body || !binding.bodyEntries) return;
      if (!binding.body.isConnected) return;
      const current = inlineText(binding.bodyEntries);
      if (current !== binding.bodyOriginalText && current !== binding.bodyAppliedRendered) return;
      const targets = this.#targetNamesFor(binding);
      const translated = value?.status === "ok" ? translateAbilityText(value, binding.bodyOriginalText, {
        sourceName: binding.nameOriginalName ?? "",
        targets
      }) : null;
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
    #targetNamesFor(binding) {
      const names = [];
      const push = (value) => {
        const clean = cleanTargetText(value);
        if (clean) names.push(clean);
      };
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
      if (isInsideOwnUi(root) || root.matches(UI_SKIP_SELECTOR)) return;
      this.pendingElements.add(root);
      const walker = this.document.createTreeWalker(root, 4);
      let node = walker.nextNode();
      while (node) {
        const parent = node.parentElement;
        if (parent && !isUiSkipElement(parent)) this.pendingText.add(node);
        node = walker.nextNode();
      }
      for (const element3 of root.querySelectorAll("*")) {
        if (!isInsideOwnUi(element3) && !isUiSkipElement(element3)) {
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
      if (!this.enabled || isUiSkipElement(element3) || isInsideOwnUi(element3)) return;
      for (const attribute of UI_ATTRIBUTE_NAMES) {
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
      if (!key || key.length > 240) return null;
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
    { en: "Bo1", zh: "一局定胜负" },
    { en: "Bo3", zh: "三局两胜" },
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
    { en: "Best of 3", zh: "三局两胜" },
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
    { en: "Cards in hand", zh: "手牌数", where: GAME },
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
    { en: "SCRY", zh: "占卜", where: GAME },
    { en: "Surveil", zh: "探查", where: GAME },
    { en: "SURVEIL", zh: "探查", where: GAME },
    { en: "Mill", zh: "磨牌", where: GAME },
    { en: "Cycle", zh: "循环", where: GAME },
    { en: "Storm", zh: "风暴", where: GAME },
    { en: "Damage", zh: "伤害", where: GAME },
    { en: "Lethal", zh: "致命", where: GAME },
    { en: "Life total", zh: "总生命", where: GAME },
    { en: "Victory", zh: "胜利", where: GAME },
    { en: "Defeat", zh: "失败", where: GAME },
    { en: "Your attack", zh: "你的攻击", where: GAME },
    { en: "Your blocks", zh: "你的阻挡", where: GAME },
    { en: "Your move", zh: "轮到你行动", where: GAME },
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
    { en: "Done & remember", zh: "完成并记住", where: GAME },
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
    { en: "Reset damage assignment", zh: "重置伤害分配" },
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
      re: /^·\s*(.+)$/,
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
      zh: (match) => `为 ${match[1]} 设置赛制`,
      where: ".es-lib-setfmt"
    },
    {
      re: /^Open (.+), (.+)$/,
      zh: (match) => `打开 ${match[1]}，${match[2] === "no format" ? "未设置赛制" : formatName(match[2])}`,
      where: ".es-lib-go"
    },
    {
      re: /^More for (.+)$/,
      zh: (match) => `${match[1]} 的更多操作`,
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
      re: /^Moved (.+) to (.+)\.$/,
      zh: (match) => {
        const destination = match[2] === "no folder" ? "未分类" : match[2] === "the folder" ? "文件夹" : match[2];
        return `已将 ${match[1]} 移到 ${destination}。`;
      },
      where: ".es-toast-m"
    },
    {
      re: /^Moved (.+)\.$/,
      zh: (match) => `已移动 ${match[1]}。`,
      where: ".es-toast-m"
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
      zh: (match) => `重命名 ${match[1]}`,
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
      zh: (match) => `第 ${match[1]} 回合，你的回合，当前牌手为 ${match[2]}`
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

import { parseHeaders } from './util.js';

const MODERN_METHODS = {
  GM_xmlhttpRequest: 'xmlHttpRequest',
  GM_getValue: 'getValue',
  GM_setValue: 'setValue',
  GM_registerMenuCommand: 'registerMenuCommand',
};

/**
 * Tampermonkey/Violentmonkey in Firefox can expose legacy GM_* functions only
 * as sandbox-scope variables, not as properties of globalThis. Referencing the
 * bare identifiers is therefore the primary lookup. globalThis and the modern
 * GM.* object are fallbacks for other managers and for tests.
 */
function legacyFunction(name) {
  switch (name) {
    case 'GM_xmlhttpRequest':
      return typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null;
    case 'GM_getValue':
      return typeof GM_getValue === 'function' ? GM_getValue : null;
    case 'GM_setValue':
      return typeof GM_setValue === 'function' ? GM_setValue : null;
    case 'GM_registerMenuCommand':
      return typeof GM_registerMenuCommand === 'function' ? GM_registerMenuCommand : null;
    default:
      return null;
  }
}

function modernFunction(name) {
  const method = MODERN_METHODS[name];
  if (!method) return null;
  let gm = null;
  try {
    gm = typeof GM !== 'undefined' ? GM : globalThis.GM;
  } catch {
    gm = globalThis.GM;
  }
  const candidate = gm?.[method];
  return typeof candidate === 'function' ? candidate.bind(gm) : null;
}

function managerFunction(name) {
  const legacy = legacyFunction(name);
  if (legacy) return legacy;
  const globalCandidate = globalThis[name];
  if (typeof globalCandidate === 'function') return globalCandidate;
  return modernFunction(name);
}

export function hasGmValueStorage() {
  return Boolean(managerFunction('GM_getValue') && managerFunction('GM_setValue'));
}

export function hasGmXhr() {
  return Boolean(managerFunction('GM_xmlhttpRequest'));
}

export function gmGetValue(key, fallback) {
  const fn = managerFunction('GM_getValue');
  if (!fn) return fallback;
  try {
    return fn(key, fallback);
  } catch {
    return fallback;
  }
}

export function gmSetValue(key, value) {
  const fn = managerFunction('GM_setValue');
  if (!fn) return false;
  try {
    const result = fn(key, value);
    if (result && typeof result.catch === 'function') {
      result.catch((error) => reportManagerFailure('保存设置失败', error));
    }
    return true;
  } catch (error) {
    reportManagerFailure('保存设置失败', error);
    return false;
  }
}

export function gmRegisterMenuCommand(label, callback) {
  const fn = managerFunction('GM_registerMenuCommand');
  if (!fn) return false;
  try {
    fn(label, callback);
    return true;
  } catch (error) {
    reportManagerFailure('注册菜单失败', error);
    return false;
  }
}

function reportManagerFailure(message, error) {
  console.warn(`[Endstep 中文汉化] ${message}:`, error);
}

/**
 * Promise wrapper around GM_xmlhttpRequest. Errors are normalized so the
 * mtgch client can distinguish transport failures from HTTP responses.
 */
export function gmXhrTransport(options) {
  return new Promise((resolve, reject) => {
    const fn = managerFunction('GM_xmlhttpRequest');
    if (!fn) {
      reject(new Error('GM_xmlhttpRequest 不可用'));
      return;
    }
    try {
      fn({
        method: options.method ?? 'GET',
        url: options.url,
        headers: options.headers ?? {},
        timeout: options.timeout ?? 15000,
        onload(response) {
          resolve({
            status: response.status,
            headers: parseHeaders(response.responseHeaders),
            text: response.responseText ?? '',
          });
        },
        onerror(response) {
          reject(new Error(response?.error || '网络请求失败'));
        },
        ontimeout() {
          reject(new Error('网络请求超时'));
        },
        onabort() {
          reject(new Error('网络请求已取消'));
        },
      });
    } catch (error) {
      reject(error);
    }
  });
}

export function gmStore() {
  return {
    get(key, fallback) {
      return gmGetValue(key, fallback);
    },
    set(key, value) {
      return gmSetValue(key, value);
    },
  };
}

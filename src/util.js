/**
 * Shared text helpers. These functions are deliberately free of DOM and
 * userscript-manager dependencies so they can be reused by tests.
 */

export function normalizeName(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** The text used for phrase lookup. Internal whitespace is presentation noise. */
export function phraseKey(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/** Keep leading/trailing whitespace when replacing only the meaningful text. */
export function replacePreservingWhitespace(original, replacement) {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(original);
  if (!match) return replacement;
  return `${match[1]}${replacement}${match[3]}`;
}

export function coreText(original) {
  return String(original ?? '').trim();
}

export function isPlausibleCardName(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > 0 && text.length <= 140 && !/[\r\n]/.test(text);
}

export function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum);
}

export function parseHeaders(rawHeaders) {
  const headers = new Map();
  for (const line of String(rawHeaders ?? '').split(/\r?\n/)) {
    const separator = line.indexOf(':');
    if (separator <= 0) continue;
    headers.set(
      line.slice(0, separator).trim().toLowerCase(),
      line.slice(separator + 1).trim(),
    );
  }
  return headers;
}

export function sleep(milliseconds, signal) {
  const delay = Math.max(0, Number(milliseconds) || 0);
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, delay);
    if (signal?.aborted) {
      clearTimeout(timer);
      resolve();
      return;
    }
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

export function safeError(error) {
  if (error instanceof Error) return error.message;
  return String(error ?? 'Unknown error');
}

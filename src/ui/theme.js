function parseColor(value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (!text || text === 'transparent') return null;

  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/.exec(text);
  if (rgb) {
    return {
      r: Number(rgb[1]),
      g: Number(rgb[2]),
      b: Number(rgb[3]),
      a: rgb[4] === undefined ? 1 : Number(rgb[4]),
    };
  }

  const hex = /^#([0-9a-f]{3,8})$/.exec(text);
  if (hex) {
    let digits = hex[1];
    if (digits.length === 3 || digits.length === 4) {
      digits = [...digits].map((digit) => digit + digit).join('');
    }
    if (digits.length !== 6 && digits.length !== 8) return null;
    return {
      r: Number.parseInt(digits.slice(0, 2), 16),
      g: Number.parseInt(digits.slice(2, 4), 16),
      b: Number.parseInt(digits.slice(4, 6), 16),
      a: digits.length === 8 ? Number.parseInt(digits.slice(6, 8), 16) / 255 : 1,
    };
  }

  const oklch = /^oklch\(\s*([\d.]+)(%?)/.exec(text);
  if (oklch) {
    const lightness = Number(oklch[1]) / (oklch[2] === '%' ? 100 : 1);
    return { oklch: true, lightness, a: 1 };
  }
  return null;
}

function brightness(color) {
  const channel = (value) => {
    const normalized = value / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  return (0.2126 * channel(color.r)) + (0.7152 * channel(color.g)) + (0.0722 * channel(color.b));
}

function isDarkColor(color) {
  if (color.oklch) return color.lightness < 0.55;
  return brightness(color) < 0.35;
}

function colorSchemeOf(element, window) {
  let value;
  try {
    value = window?.getComputedStyle?.(element)?.colorScheme;
  } catch {
    return null;
  }
  if (!value) return null;
  const tokens = value.toLowerCase().split(/\s+/).filter((token) => token !== 'normal' && token !== 'only');
  const hasDark = tokens.includes('dark');
  const hasLight = tokens.includes('light');
  if (hasDark && !hasLight) return 'dark';
  if (hasLight && !hasDark) return 'light';
  return null;
}

/**
 * Follow endstep's own theme instead of the operating system preference. The
 * site applies data-theme="business" (dark) or "corporate" (light) to <html>;
 * background brightness and prefers-color-scheme are fallbacks for other
 * pages and for tests.
 */
export function detectSiteTheme(document, window) {
  const declared = String(
    document.documentElement?.getAttribute('data-theme')
      ?? document.body?.getAttribute('data-theme')
      ?? '',
  ).toLowerCase();
  if (declared === 'business' || declared === 'dark') return 'dark';
  if (declared === 'corporate' || declared === 'light') return 'light';

  const elements = [
    document.documentElement,
    document.body,
    document.getElementById('root'),
  ].filter(Boolean);

  for (const element of elements) {
    const declaredScheme = colorSchemeOf(element, window);
    if (declaredScheme) return declaredScheme;
  }

  for (const element of [document.body, document.getElementById('root'), document.documentElement]) {
    if (!element) continue;
    const background = parseColor(window?.getComputedStyle?.(element)?.backgroundColor);
    if (background && background.a > 0.05) {
      return isDarkColor(background) ? 'dark' : 'light';
    }
  }

  const prefersDark = Boolean(window?.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
  return prefersDark ? 'dark' : 'light';
}

/**
 * Invoke onChange immediately and whenever the page's theme attributes or
 * system preference change. Returns an unsubscribe function.
 */
export function watchSiteTheme(document, window, onChange) {
  let current = detectSiteTheme(document, window);
  onChange(current);
  const update = () => {
    const next = detectSiteTheme(document, window);
    if (next === current) return;
    current = next;
    onChange(next);
  };
  const Observer = window?.MutationObserver;
  let observer = null;
  if (typeof Observer === 'function') {
    observer = new Observer(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class', 'style'],
    });
    if (document.body) {
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: ['data-theme', 'class', 'style'],
      });
    }
    const appRoot = document.getElementById('root');
    if (appRoot) {
      observer.observe(appRoot, {
        attributes: true,
        attributeFilter: ['data-theme', 'class', 'style'],
      });
    }
  }
  const media = window?.matchMedia?.('(prefers-color-scheme: dark)');
  const onMediaChange = () => update();
  media?.addEventListener?.('change', onMediaChange);
  return () => {
    observer?.disconnect();
    media?.removeEventListener?.('change', onMediaChange);
  };
}

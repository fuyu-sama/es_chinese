import {
  CARD_IMAGE_SELECTOR,
  CARD_NAME_SELECTOR,
  CARD_SURFACE_SELECTOR,
} from './selectors.js';
import {
  coreText,
  isPlausibleCardName,
  normalizeName,
} from '../util.js';

function cleanName(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return isPlausibleCardName(text) ? text : null;
}

/**
 * Read a card name from the app-provided alt text. An explicitly empty alt is
 * deliberate (face-down, decorative or hidden cards), so the image URL is not
 * used as a backdoor in that case. If alt is absent altogether, a name query
 * parameter in an endstep card-image URL is accepted.
 */
export function extractImageName(image, baseUrl = 'https://endstep.cc/') {
  if (!image) return null;
  if (image.hasAttribute('alt')) {
    return cleanName(image.getAttribute('alt'));
  }
  const source = image.getAttribute('src');
  if (!source) return null;
  try {
    const url = new URL(source, baseUrl);
    if (!/\/cards\/image\/?$/.test(url.pathname)) return null;
    return cleanName(url.searchParams.get('name'));
  } catch {
    return null;
  }
}

export function extractVisibleName(element) {
  if (!element) return null;
  return cleanName(element.textContent);
}

export function directNameTextNode(element) {
  if (!element) return null;
  let found = null;
  for (const node of element.childNodes) {
    if (node.nodeType === 3) {
      if ((node.nodeValue ?? '').trim() === '') continue;
      if (found) return null;
      found = node;
    } else if (node.nodeType === 1) {
      // Ignore purely decorative children such as an empty icon span.
      if ((node.textContent ?? '').trim() !== '') return null;
    }
  }
  if (!found) return null;
  const text = cleanName(found.nodeValue);
  return text ? found : null;
}

/**
 * Used only to recover a name from an accessibility label when the visible
 * DOM does not expose one. Matching is limited to already-known names and a
 * word boundary, never a fuzzy search.
 */
export function knownNameInLabel(label, knownNames) {
  const text = String(label ?? '').replace(/\s+/g, ' ').trim();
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

export function surfaceForNode(node) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  return element?.closest?.(CARD_SURFACE_SELECTOR) ?? null;
}

export function nameSurfaceForNode(node) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  return element?.closest?.(CARD_NAME_SELECTOR) ?? null;
}

export function imageSurfaceForNode(node) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  return element?.closest?.(CARD_IMAGE_SELECTOR) ?? null;
}

/**
 * Name lookup order for a hovered/focused card surface. Callers with DOM
 * bindings can supply their own name resolver for already-translated nodes.
 */
export function nameFromSurface(surface, baseUrl, knownNames = []) {
  if (!surface) return null;
  if (surface.matches?.(CARD_IMAGE_SELECTOR)) {
    return extractImageName(surface, baseUrl);
  }
  if (surface.matches?.(CARD_NAME_SELECTOR)) {
    return extractVisibleName(surface)
      ?? knownNameInLabel(coreText(surface.getAttribute?.('aria-label')), knownNames);
  }
  const image = surface.querySelector?.(CARD_IMAGE_SELECTOR);
  if (image) {
    const name = extractImageName(image, baseUrl);
    if (name) return name;
  }
  const nameElement = surface.querySelector?.(CARD_NAME_SELECTOR);
  if (nameElement) {
    const name = extractVisibleName(nameElement);
    if (name) return name;
  }
  for (const attribute of ['aria-label', 'title']) {
    const name = knownNameInLabel(surface.getAttribute?.(attribute), knownNames);
    if (name) return name;
  }
  return null;
}

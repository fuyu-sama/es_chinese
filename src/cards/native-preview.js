import { CARD_IMAGE_SELECTOR } from './selectors.js';
import { normalizeName } from '../util.js';

function toRect(rect) {
  if (!rect || (!rect.width && !rect.height)) return null;
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

function visibleRect(element, window) {
  if (!element) return null;
  try {
    const style = window?.getComputedStyle?.(element);
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return null;
    return toRect(element.getBoundingClientRect());
  } catch {
    return null;
  }
}

/**
 * endstep animates the preview portal with scale(.95) -> scale(1) over 150ms.
 * Undo a currently running pure scale around the portal's center so the
 * translation box can use the final card rectangle while both scale together.
 */
function uniformScale(element, window) {
  let transform;
  try {
    transform = window?.getComputedStyle?.(element)?.transform;
  } catch {
    return null;
  }
  if (!transform || transform === 'none') return null;
  const match = /^matrix\(\s*([^)]+)\)$/.exec(transform);
  if (!match) return null;
  const [a, b, c, d] = match[1].split(',').map((value) => Number(value.trim()));
  if (![a, b, c, d].every(Number.isFinite)) return null;
  if (Math.abs(b) > 1e-4 || Math.abs(c) > 1e-4 || Math.abs(a - d) > 1e-4) return null;
  if (a <= 0 || Math.abs(a - 1) < 1e-6) return null;
  return a;
}

function unscaleRect(rect, centerX, centerY, scale) {
  const left = centerX + ((rect.left - centerX) / scale);
  const top = centerY + ((rect.top - centerY) / scale);
  const width = rect.width / scale;
  const height = rect.height / scale;
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
  };
}

function normalizedSet(names) {
  const values = Array.isArray(names) ? names : [names];
  return new Set(values.map(normalizeName).filter(Boolean));
}

function labelMatches(label, aliases) {
  const normalized = normalizeName(label).replace(/ details$/, '');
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
  return [...container.children]
    .filter((child) => !child.hasAttribute?.('data-es-zh-owned'))
    .map((child) => child.textContent ?? '')
    .join(' ');
}

/**
 * Locate endstep's own large card preview. The site portals it to <body> as
 * [data-variant="anchored"] with either role="tooltip" (hover) or role="dialog"
 * (pinned). The card visual is normally a large img[data-testid="card-img"];
 * when the game renders a custom card instead, the first card-sized child of
 * the portal is used.
 *
 * Returns { container, cardElement, cardRect, placementRect, isTooltip } or null.
 */
export function findNativeCardPreview(document, names) {
  const aliases = normalizedSet(names);
  if (aliases.size === 0) return null;
  const window = document.defaultView;
  const candidates = [];
  let order = 0;

  for (const container of document.querySelectorAll('[data-variant="anchored"]')) {
    let containerRect = visibleRect(container, window);
    if (!containerRect) continue;

    const images = [...container.querySelectorAll(CARD_IMAGE_SELECTOR)]
      .map((element) => ({
        element,
        rect: visibleRect(element, window),
        alt: element.getAttribute('alt') ?? '',
      }))
      .filter((image) => image.rect);
    const altMatches = images.filter((image) => aliases.has(normalizeName(image.alt)));
    const ariaLabel = container.getAttribute('aria-label') ?? '';
    const labelMatched = labelMatches(ariaLabel, aliases);
    const textMatched = images.length === 0
      && textMatches(containerTextWithoutOwnUi(container), aliases);
    if (altMatches.length === 0 && !labelMatched && !textMatched) continue;

    let cardElement = null;
    let cardRect = null;
    if (altMatches.length > 0) {
      const best = altMatches.reduce((current, image) => {
        if (!current) return image;
        return image.rect.width * image.rect.height > current.rect.width * current.rect.height
          ? image
          : current;
      }, null);
      cardElement = best.element;
      cardRect = best.rect;
    } else if (images.length > 0) {
      // A pinned preview may expose its name only through aria-label.
      const best = images.reduce((current, image) => {
        if (!current) return image;
        return image.rect.width * image.rect.height > current.rect.width * current.rect.height
          ? image
          : current;
      }, null);
      cardElement = best.element;
      cardRect = best.rect;
    } else {
      const children = [...container.children]
        .map((element) => ({ element, rect: visibleRect(element, window) }))
        .filter((child) => child.rect);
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

    const scale = uniformScale(container, window);
    if (scale) {
      const centerX = containerRect.left + (containerRect.width / 2);
      const centerY = containerRect.top + (containerRect.height / 2);
      cardRect = unscaleRect(cardRect, centerX, centerY, scale);
      containerRect = unscaleRect(containerRect, centerX, centerY, scale);
    }

    const cardRatio = cardRect.width / cardRect.height;
    if (cardRect.width < 120 || cardRect.height < 160 || cardRatio <= 0.45 || cardRatio >= 1.05) {
      continue;
    }

    // A pinned preview puts endstep's own details to the right of the card.
    // Place our translation box after that entire group so we do not cover it.
    const extendsRight = containerRect.right > cardRect.right + 1
      && containerRect.width > cardRect.width + 1;
    const placementRect = extendsRight ? containerRect : cardRect;

    candidates.push({
      container,
      cardElement,
      cardRect,
      placementRect,
      isTooltip: container.getAttribute('role') === 'tooltip',
      isDialog: container.getAttribute('role') === 'dialog',
      order,
    });
    order += 1;
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    // Prefer the hover preview over an older pinned preview when both show the
    // same card, then prefer the larger card, then the later-mounted portal.
    if (a.isTooltip !== b.isTooltip) return a.isTooltip ? -1 : 1;
    const areaDifference = (b.cardRect.width * b.cardRect.height) - (a.cardRect.width * a.cardRect.height);
    if (areaDifference !== 0) return areaDifference;
    return b.order - a.order;
  });
  return candidates[0];
}

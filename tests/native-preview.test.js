import test from 'node:test';
import assert from 'node:assert/strict';
import { findNativeCardPreview } from '../src/cards/native-preview.js';
import { makeDom } from './helpers.js';

function rect(left, top, width, height) {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON() {},
  };
}

function addPreview(document, {
  role = 'tooltip',
  alt = 'Lightning Bolt',
  cardRect = rect(400, 20, 336, 468),
  containerRect = cardRect,
  withImage = true,
  text = '',
  hidden = false,
} = {}) {
  const container = document.createElement('div');
  container.setAttribute('data-variant', 'anchored');
  container.setAttribute('role', role);
  if (role === 'dialog') container.setAttribute('aria-label', `${alt} details`);
  container.getBoundingClientRect = () => containerRect;
  if (hidden) container.style.display = 'none';
  let image = null;
  if (withImage) {
    image = document.createElement('img');
    image.setAttribute('data-testid', 'card-img');
    image.setAttribute('alt', alt);
    image.getBoundingClientRect = () => cardRect;
    container.append(image);
  } else {
    const card = document.createElement('div');
    card.textContent = text || alt;
    card.getBoundingClientRect = () => cardRect;
    container.append(card);
  }
  document.body.append(container);
  return { container, image };
}

test('a native hover preview is matched by card name and reports the card and placement rectangles', () => {
  const { window } = makeDom('<body></body>');
  const document = window.document;
  const { container, image } = addPreview(document, { alt: 'Lightning Bolt' });
  const result = findNativeCardPreview(document, ['Lightning Bolt']);
  assert.equal(result.container, container);
  assert.equal(result.cardElement, image);
  assert.equal(result.isTooltip, true);
  assert.equal(result.cardRect.left, 400);
  assert.equal(result.cardRect.top, 20);
  assert.equal(result.cardRect.width, 336);
  assert.equal(result.cardRect.height, 468);
  assert.equal(result.placementRect.left, 400);
  assert.equal(result.placementRect.width, 336);
});

test('face aliases let a DFC preview match either its full name or a face name', () => {
  const { window } = makeDom('<body></body>');
  const document = window.document;
  const full = 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki';
  addPreview(document, { alt: full });
  const result = findNativeCardPreview(document, [
    'Reflection of Kiki-Jiki',
    full,
    'Fable of the Mirror-Breaker',
  ]);
  assert.ok(result);
  assert.equal(result.cardElement.getAttribute('alt'), full);
});

test('previews for another card, hidden previews and tiny floating elements are ignored', () => {
  const { window } = makeDom('<body></body>');
  const document = window.document;
  addPreview(document, { alt: 'Opt' });
  addPreview(document, { alt: 'Lightning Bolt', hidden: true });
  addPreview(document, { alt: 'Lightning Bolt', cardRect: rect(400, 20, 50, 20) });
  addPreview(document, { alt: 'Lightning Bolt', cardRect: rect(400, 20, 300, 50) });
  assert.equal(findNativeCardPreview(document, ['Lightning Bolt']), null);
});

test('a visible matching preview is still found when other previews are present', () => {
  const { window } = makeDom('<body></body>');
  const document = window.document;
  addPreview(document, { alt: 'Opt' });
  const expected = addPreview(document, { alt: 'Lightning Bolt' }).image;
  const result = findNativeCardPreview(document, ['Lightning Bolt']);
  assert.ok(result);
  assert.equal(result.cardElement, expected);
});

test('a pinned dialog preview includes site details to the right in its placement rect', () => {
  const { window } = makeDom('<body></body>');
  const document = window.document;
  const cardRect = rect(200, 50, 336, 468);
  const containerRect = rect(200, 50, 600, 468);
  addPreview(document, { role: 'dialog', alt: 'Lightning Bolt', cardRect, containerRect });
  const result = findNativeCardPreview(document, ['Lightning Bolt']);
  assert.ok(result);
  assert.equal(result.isDialog, true);
  assert.equal(result.cardRect.left, 200);
  assert.equal(result.cardRect.width, 336);
  assert.equal(result.placementRect.left, 200);
  assert.equal(result.placementRect.width, 600);
});

test('when both exist, the hover tooltip is preferred over the older pinned dialog', () => {
  const { window } = makeDom('<body></body>');
  const document = window.document;
  addPreview(document, { role: 'dialog', alt: 'Lightning Bolt' });
  const tooltip = addPreview(document, { role: 'tooltip', alt: 'Lightning Bolt' }).image;
  const result = findNativeCardPreview(document, ['Lightning Bolt']);
  assert.ok(result);
  assert.equal(result.cardElement, tooltip);
  assert.equal(result.isTooltip, true);
});

test('a preview that uses a custom card instead of an image falls back to its card-sized child', () => {
  const { window } = makeDom('<body></body>');
  const document = window.document;
  const { container } = addPreview(document, {
    withImage: false,
    alt: 'Lightning Bolt',
    cardRect: rect(50, 80, 300, 420),
    containerRect: rect(50, 80, 300, 420),
  });
  const result = findNativeCardPreview(document, ['Lightning Bolt']);
  assert.ok(result);
  assert.equal(result.container, container);
  assert.equal(result.cardElement.tagName, 'DIV');
  assert.equal(result.cardRect.left, 50);
  assert.equal(result.cardRect.top, 80);
  assert.equal(result.cardRect.width, 300);
  assert.equal(result.cardRect.height, 420);
});

test('the card-preview entrance scale is undone so the final rectangle stays stable', () => {
  const { window } = makeDom('<body></body>');
  const document = window.document;
  const scale = 0.95;
  const centerX = 568;
  const centerY = 254;
  const visual = (left, top, width, height) => ({
    left: centerX + ((left - centerX) * scale),
    top: centerY + ((top - centerY) * scale),
    width: width * scale,
    height: height * scale,
  });
  const visualCard = visual(400, 20, 336, 468);
  const { container, image } = addPreview(document, {
    cardRect: {
      ...visualCard,
      right: visualCard.left + visualCard.width,
      bottom: visualCard.top + visualCard.height,
      x: visualCard.left,
      y: visualCard.top,
      toJSON() {},
    },
    containerRect: {
      ...visualCard,
      right: visualCard.left + visualCard.width,
      bottom: visualCard.top + visualCard.height,
      x: visualCard.left,
      y: visualCard.top,
      toJSON() {},
    },
  });
  container.style.transform = `matrix(${scale}, 0, 0, ${scale}, 0, 0)`;
  const result = findNativeCardPreview(document, ['Lightning Bolt']);
  assert.ok(result);
  assert.ok(Math.abs(result.cardRect.left - 400) < 1e-6);
  assert.ok(Math.abs(result.cardRect.top - 20) < 1e-6);
  assert.ok(Math.abs(result.cardRect.width - 336) < 1e-6);
  assert.ok(Math.abs(result.cardRect.height - 468) < 1e-6);
});

test('hosted translation text does not create a false card match', () => {
  const { window } = makeDom('<body></body>');
  const document = window.document;
  addPreview(document, {
    withImage: false,
    alt: 'Opt',
    cardRect: rect(50, 80, 300, 420),
    containerRect: rect(50, 80, 300, 420),
  });
  const host = document.createElement('div');
  host.setAttribute('data-es-zh-owned', '');
  host.textContent = 'Lightning Bolt';
  document.querySelector('[data-variant="anchored"]').append(host);

  assert.equal(findNativeCardPreview(document, ['Lightning Bolt']), null);
});

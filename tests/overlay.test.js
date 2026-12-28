import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecord,
  resolutionToValue,
  resolveName,
} from '../src/cards/records.js';
import { CardOverlay } from '../src/cards/overlay.js';
import { fable, lightningBolt, untranslatedCard } from './fixtures.js';
import { makeDom } from './helpers.js';

function setup({ resolveNativePreview = null } = {}) {
  const dom = makeDom();
  const window = dom.window;
  const document = window.document;
  const anchor = document.createElement('button');
  anchor.textContent = 'anchor';
  anchor.getBoundingClientRect = () => ({
    left: 420,
    right: 460,
    top: 300,
    bottom: 350,
    width: 40,
    height: 50,
    x: 420,
    y: 300,
    toJSON() {},
  });
  document.body.append(anchor);
  let retries = 0;
  let hidden = 0;
  const overlay = new CardOverlay({
    document,
    window,
    onRetry: () => {
      retries += 1;
    },
    onHide: () => {
      hidden += 1;
    },
    resolveNativePreview,
  });
  return {
    dom,
    window,
    document,
    anchor,
    overlay,
    get retries() {
      return retries;
    },
    get hidden() {
      return hidden;
    },
  };
}

function okValue(item, requested = item.name) {
  return resolutionToValue(resolveName([buildRecord(item)], requested));
}

function bodyText(overlay) {
  return overlay.panel.querySelector('.body')?.textContent ?? '';
}

function makeRect(left, top, width, height) {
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

function addNativePreview(document, cardRect, placementRect = cardRect) {
  const container = document.createElement('div');
  container.setAttribute('data-variant', 'anchored');
  container.setAttribute('role', 'tooltip');
  const image = document.createElement('img');
  image.setAttribute('data-testid', 'card-img');
  image.setAttribute('alt', 'Lightning Bolt');
  image.getBoundingClientRect = () => cardRect;
  container.getBoundingClientRect = () => placementRect;
  container.append(image);
  document.body.append(container);
  return {
    container,
    cardElement: image,
    cardRect,
    placementRect,
    isTooltip: true,
  };
}

test('openLoading mounts a shadow-hosted panel and then shows Chinese card text', () => {
  const { overlay, anchor, document } = setup();
  overlay.openLoading('Lightning Bolt', anchor);
  assert.equal(overlay.host.isConnected, true);
  assert.equal(overlay.panel.hidden, false);
  assert.match(bodyText(overlay), /正在向 mtgch 获取中文译文/);

  overlay.setValue('Lightning Bolt', okValue(lightningBolt), anchor);
  assert.match(bodyText(overlay), /瞬间/);
  assert.match(bodyText(overlay), /闪电击对任意一个目标造成3点伤害/);
  assert.equal(overlay.panel.querySelector('img'), null);
});

test('a full DFC lookup shows both faces, while a face lookup shows only that face', () => {
  const { overlay, anchor } = setup();
  overlay.openLoading(fable.name, anchor);
  overlay.setValue(fable.name, okValue(fable), anchor);
  assert.equal(overlay.panel.querySelectorAll('.face').length, 2);
  assert.match(bodyText(overlay), /破镜奇谭/);
  assert.match(bodyText(overlay), /奇奇几奇映影/);
  assert.match(bodyText(overlay), /结界生物～鬼怪/);

  overlay.setValue(fable.name, okValue(fable, 'Reflection of Kiki-Jiki'), anchor);
  assert.equal(overlay.panel.querySelectorAll('.face').length, 1);
  assert.match(bodyText(overlay), /结界生物～鬼怪/);
  assert.doesNotMatch(bodyText(overlay), /学问指示物/);
});

test('missing, ambiguous, untranslated and failed lookups each have a clear state', () => {
  const { overlay, anchor } = setup();
  overlay.openLoading('Unknown', anchor);
  overlay.setValue('Unknown', { status: 'missing' }, anchor);
  assert.match(bodyText(overlay), /没有找到与这张牌名称完全一致/);

  overlay.setValue('Unknown', { status: 'ambiguous' }, anchor);
  assert.match(bodyText(overlay), /无法确定当前是哪一张/);

  const record = buildRecord(untranslatedCard);
  overlay.setValue('Unknown', { status: 'untranslated', record, faceIndex: null }, anchor);
  assert.match(bodyText(overlay), /暂未提供中文译文/);
  assert.match(bodyText(overlay), /Do the thing\./);

  overlay.setValue('Unknown', { status: 'error', error: { code: 'network' } }, anchor);
  assert.match(bodyText(overlay), /无法连接 mtgch/);

  overlay.setValue('Unknown', { status: 'error', error: { code: 'gm_unavailable' } }, anchor);
  assert.match(bodyText(overlay), /没有向脚本提供跨域请求 API/);
});

test('retry and close buttons invoke their callbacks, and pinning keeps the panel open', () => {
  const context = setup();
  const { overlay, anchor } = context;
  overlay.openLoading('Lightning Bolt', anchor);
  overlay.setValue('Lightning Bolt', { status: 'error', error: { code: 'server' } }, anchor);
  const retry = overlay.panel.querySelector('.retry');
  retry.click();
  assert.equal(context.retries, 1);
  assert.match(bodyText(overlay), /正在向 mtgch 获取中文译文/);

  overlay.setValue('Lightning Bolt', okValue(lightningBolt), anchor);
  const pin = [...overlay.panel.querySelectorAll('button')].find((button) => button.textContent === '固定');
  pin.click();
  assert.equal(overlay.pinned, true);
  overlay.hide();
  assert.equal(overlay.panel.hidden, false);
  assert.equal(overlay.isOpen(), true);

  const close = [...overlay.panel.querySelectorAll('button')].find((button) => button.textContent === '关闭');
  close.click();
  assert.equal(overlay.panel.hidden, true);
  assert.equal(overlay.isOpen(), false);
  assert.equal(context.hidden, 1);
});

test('Escape closes the panel when its button has focus', () => {
  const { overlay, window, anchor } = setup();
  overlay.openLoading('Lightning Bolt', anchor);
  overlay.setValue('Lightning Bolt', okValue(lightningBolt), anchor);
  const event = new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
  overlay.panel.querySelector('button').dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(overlay.isOpen(), false);
});

test('response text is rendered as text, never as HTML', () => {
  const { overlay, anchor } = setup();
  const item = {
    ...lightningBolt,
    zhs_oracle: {
      ...lightningBolt.zhs_oracle,
      oracle_text: '<img src="https://example.com/x" onerror="alert(1)">',
    },
  };
  overlay.openLoading('Lightning Bolt', anchor);
  overlay.setValue('Lightning Bolt', okValue(item), anchor);
  const body = overlay.panel.querySelector('.body');
  assert.equal(body.querySelector('img'), null);
  assert.match(body.textContent, /<img src="https:\/\/example\.com\/x"/);
});

test('positioning flips to the other side and clamps inside the viewport', () => {
  const { overlay, anchor, window } = setup();
  Object.defineProperty(window, 'innerWidth', { value: 500, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 400, configurable: true });
  overlay.openLoading('Lightning Bolt', anchor);
  overlay.panel.getBoundingClientRect = () => ({
    width: 300,
    height: 200,
    left: 0,
    top: 0,
    right: 300,
    bottom: 200,
    x: 0,
    y: 0,
    toJSON() {},
  });
  overlay.reposition();
  assert.equal(overlay.panel.style.left, '108px');
  assert.equal(overlay.panel.style.top, '188px');
});

test('a native large card preview is mirrored at its right edge and same size', () => {
  const context = setup();
  const { overlay, anchor, window, document } = context;
  Object.defineProperty(window, 'innerWidth', { value: 1500, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 1000, configurable: true });
  const preview = addNativePreview(document, makeRect(416, 14.4375, 336, 468));
  overlay.resolveNativePreview = () => preview;

  overlay.openLoading('Lightning Bolt', anchor);
  assert.equal(overlay.panel.classList.contains('card-sized'), true);
  assert.equal(overlay.panel.style.width, '336px');
  assert.equal(overlay.panel.style.height, '468px');
  assert.equal(overlay.panel.style.maxHeight, 'none');
  assert.equal(overlay.panel.classList.contains('preview-enter'), true);
  assert.equal(overlay.panel.style.left, '764px');
  assert.equal(overlay.panel.style.top, '14.4375px');
  assert.equal(overlay.panel.hidden, false);
});

test('the matched translation box moves to the left only when the right side has no room', () => {
  const context = setup();
  const { overlay, anchor, window, document } = context;
  Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
  const preview = addNativePreview(document, makeRect(600, 100, 336, 468));
  overlay.resolveNativePreview = () => preview;
  overlay.openLoading('Lightning Bolt', anchor);
  assert.equal(overlay.panel.style.width, '336px');
  assert.equal(overlay.panel.style.left, '252px');
  assert.equal(overlay.panel.style.top, '100px');
});

test('a pinned preview leaves room for the site details to the right of the card', () => {
  const context = setup();
  const { overlay, anchor, window, document } = context;
  Object.defineProperty(window, 'innerWidth', { value: 1500, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
  const cardRect = makeRect(200, 50, 336, 468);
  const preview = addNativePreview(document, cardRect, makeRect(200, 50, 600, 468));
  preview.container.setAttribute('role', 'dialog');
  preview.isTooltip = false;
  overlay.resolveNativePreview = () => preview;
  overlay.openLoading('Lightning Bolt', anchor);
  assert.equal(overlay.panel.style.width, '336px');
  assert.equal(overlay.panel.style.height, '468px');
  assert.equal(overlay.panel.style.left, '812px');
  assert.equal(overlay.panel.style.top, '50px');
});

test('a preview mounted after opening resizes the box, and loading a value keeps the native anchor', () => {
  const context = setup();
  const { overlay, anchor, window, document } = context;
  Object.defineProperty(window, 'innerWidth', { value: 1400, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
  let preview = null;
  overlay.resolveNativePreview = () => preview;
  overlay.openLoading('Lightning Bolt', anchor);
  assert.equal(overlay.panel.classList.contains('card-sized'), false);
  assert.equal(overlay.panel.style.width, '');

  preview = addNativePreview(document, makeRect(300, 80, 336, 468));
  overlay.refreshPreviewAnchor();
  assert.equal(overlay.panel.style.width, '336px');
  assert.equal(overlay.panel.style.left, '648px');
  overlay.setValue('Lightning Bolt', okValue(lightningBolt), anchor);
  assert.equal(overlay.panel.style.width, '336px');
  assert.equal(overlay.panel.style.left, '648px');
  assert.equal(overlay.panel.style.height, '468px');
});

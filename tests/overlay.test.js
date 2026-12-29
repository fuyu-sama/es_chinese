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

function okValue(item, requested = item.name) {
  return resolutionToValue(resolveName([buildRecord(item)], requested));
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

function addNativePreview(document, {
  cardRect = makeRect(100, 20, 336, 468),
  containerRect = cardRect,
  role = 'tooltip',
} = {}) {
  const container = document.createElement('div');
  container.setAttribute('data-variant', 'anchored');
  container.setAttribute('role', role);
  container.style.width = `${containerRect.width}px`;
  container.style.gap = '4px';
  container.getBoundingClientRect = () => containerRect;
  const image = document.createElement('img');
  image.setAttribute('data-testid', 'card-img');
  image.setAttribute('alt', 'Lightning Bolt');
  image.getBoundingClientRect = () => cardRect;
  container.append(image);
  document.body.append(container);
  return {
    container,
    cardElement: image,
    cardRect,
    placementRect: containerRect,
    isTooltip: role === 'tooltip',
  };
}

function setup({
  preview = 'default',
  previewOptions = null,
  viewportWidth = 1500,
  viewportHeight = 1000,
} = {}) {
  const dom = makeDom();
  const window = dom.window;
  const document = window.document;
  Object.defineProperty(window, 'innerWidth', { value: viewportWidth, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: viewportHeight, configurable: true });
  let hidden = 0;
  const resolve = preview === null
    ? null
    : addNativePreview(document, previewOptions ?? undefined);
  const overlay = new CardOverlay({
    document,
    window,
    onHide: () => {
      hidden += 1;
    },
    resolveNativePreview: () => resolve,
  });
  return {
    dom,
    window,
    document,
    preview: resolve,
    overlay,
    get hidden() {
      return hidden;
    },
  };
}

function bodyText(overlay) {
  return overlay.panel.querySelector('.body')?.textContent ?? '';
}

test('openLoading docks a shadow-hosted panel to the right and then shows Chinese text', () => {
  const { overlay, document, preview } = setup();
  overlay.openLoading('Lightning Bolt');
  assert.equal(overlay.host.isConnected, true);
  assert.equal(overlay.host.parentElement, preview.container);
  assert.equal(document.querySelector('[data-es-zh-overlay]'), overlay.host);
  assert.equal(overlay.panel.hidden, false);
  assert.match(bodyText(overlay), /正在向 mtgch 获取中文译文/);

  overlay.setValue('Lightning Bolt', okValue(lightningBolt));
  assert.match(bodyText(overlay), /瞬间/);
  assert.match(bodyText(overlay), /闪电击对任意一个目标造成3点伤害/);
  assert.equal(overlay.panel.querySelector('img'), null);
  assert.equal(overlay.panel.querySelector('button'), null);
});

test('the native preview expands by the translation pane width without covering the card', () => {
  const { overlay, preview } = setup();
  overlay.openLoading('Lightning Bolt');
  overlay.setValue('Lightning Bolt', okValue(lightningBolt));

  assert.equal(preview.container.children.length, 2);
  assert.equal(preview.container.children[0], preview.cardElement);
  assert.equal(preview.container.children[1], overlay.host);
  assert.equal(preview.container.style.minWidth, '720px');
  assert.equal(overlay.host.style.width, '380px');
  assert.equal(overlay.host.style.height, '468px');
  assert.match(overlay.host.style.cssText, /pointer-events:\s*none/);
  assert.equal(preview.container.style.marginLeft, '');
  assert.equal(preview.cardElement.getBoundingClientRect().width, 336);
});

test('the expanded preview shifts left instead of running past the right edge', () => {
  const { overlay, preview } = setup({
    previewOptions: { cardRect: makeRect(500, 20, 336, 468) },
    viewportWidth: 900,
  });
  overlay.openLoading('Lightning Bolt');
  assert.equal(preview.container.style.minWidth, '720px');
  assert.equal(preview.container.style.marginLeft, '-332px');
});

test('a pinned dialog expands after its existing details', () => {
  const { overlay, preview } = setup({
    previewOptions: {
      cardRect: makeRect(200, 50, 336, 468),
      containerRect: makeRect(200, 50, 600, 468),
      role: 'dialog',
    },
  });
  overlay.openLoading('Lightning Bolt');
  assert.equal(preview.container.style.minWidth, '984px');
  assert.equal(overlay.host.style.width, '380px');
  assert.equal(overlay.host.style.height, '468px');
});

test('a full DFC lookup shows both faces, while a face lookup shows only that face', () => {
  const { overlay } = setup();
  overlay.openLoading(fable.name);
  overlay.setValue(fable.name, okValue(fable));
  assert.equal(overlay.panel.querySelectorAll('.face').length, 2);
  assert.match(bodyText(overlay), /破镜奇谭/);
  assert.match(bodyText(overlay), /奇奇几奇映影/);
  assert.match(bodyText(overlay), /结界生物～鬼怪/);

  overlay.setValue(fable.name, okValue(fable, 'Reflection of Kiki-Jiki'));
  assert.equal(overlay.panel.querySelectorAll('.face').length, 1);
  assert.match(bodyText(overlay), /结界生物～鬼怪/);
  assert.doesNotMatch(bodyText(overlay), /学问指示物/);
});

test('missing, ambiguous, untranslated and failed lookups each have a clear state', () => {
  const { overlay } = setup();
  overlay.openLoading('Unknown');
  overlay.setValue('Unknown', { status: 'missing' });
  assert.match(bodyText(overlay), /没有找到与这张牌名称完全一致/);

  overlay.setValue('Unknown', { status: 'ambiguous' });
  assert.match(bodyText(overlay), /无法确定当前是哪一张/);

  const record = buildRecord(untranslatedCard);
  overlay.setValue('Unknown', { status: 'untranslated', record, faceIndex: null });
  assert.match(bodyText(overlay), /暂未提供中文译文/);
  assert.match(bodyText(overlay), /Do the thing\./);

  overlay.setValue('Unknown', { status: 'error', error: { code: 'network' } });
  assert.match(bodyText(overlay), /无法连接 mtgch/);
  assert.match(bodyText(overlay), /移开后再悬停可自动重试/);

  overlay.setValue('Unknown', { status: 'error', error: { code: 'gm_unavailable' } });
  assert.match(bodyText(overlay), /没有向脚本提供跨域请求 API/);
});

test('response text is rendered as text, never as HTML', () => {
  const { overlay } = setup();
  const item = {
    ...lightningBolt,
    zhs_oracle: {
      ...lightningBolt.zhs_oracle,
      oracle_text: '<img src="https://example.com/x" onerror="alert(1)">',
    },
  };
  overlay.openLoading('Lightning Bolt');
  overlay.setValue('Lightning Bolt', okValue(item));
  const body = overlay.panel.querySelector('.body');
  assert.equal(body.querySelector('img'), null);
  assert.match(body.textContent, /<img src="https:\/\/example\.com\/x"/);
});

test('removing the preview closes and restores the window; mounting a value keeps the pane docked', () => {
  const context = setup();
  const { overlay, preview, document } = context;
  const originalMinWidth = preview.container.style.minWidth;
  const originalMarginLeft = preview.container.style.marginLeft;
  overlay.openLoading('Lightning Bolt');
  overlay.setValue('Lightning Bolt', okValue(lightningBolt));
  assert.equal(overlay.isOpen(), true);
  assert.equal(overlay.host.parentElement, preview.container);

  overlay.resolveNativePreview = () => null;
  overlay.reposition();
  assert.equal(overlay.isOpen(), false);
  assert.equal(context.hidden, 1);
  assert.equal(overlay.host.isConnected, false);
  assert.equal(preview.container.style.minWidth, originalMinWidth);
  assert.equal(preview.container.style.marginLeft, originalMarginLeft);

  const newPreview = addNativePreview(document);
  overlay.resolveNativePreview = () => newPreview;
  overlay.openLoading('Lightning Bolt');
  assert.equal(overlay.host.parentElement, newPreview.container);
});

test('openLoading renders nothing without a native preview', () => {
  const context = setup({ preview: null });
  const { overlay } = context;
  overlay.openLoading('Lightning Bolt');
  assert.equal(overlay.isOpen(), false);
  assert.equal(overlay.host.isConnected, false);
  assert.equal(context.hidden, 1);
});

test('a detached pane is reattached into the same preview window', () => {
  const { overlay, preview } = setup();
  overlay.openLoading('Lightning Bolt');
  overlay.host.remove();
  assert.equal(overlay.host.parentElement, null);
  assert.equal(overlay.refreshPreviewAnchor(), true);
  assert.equal(overlay.host.parentElement, preview.container);
});

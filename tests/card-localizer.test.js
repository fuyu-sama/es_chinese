import test from 'node:test';
import assert from 'node:assert/strict';
import { CardLocalizer } from '../src/cards/card-localizer.js';
import {
  buildRecord,
  resolutionToValue,
  resolveName,
} from '../src/cards/records.js';
import {
  fable,
  lightningBolt,
  untranslatedCard,
} from './fixtures.js';
import {
  createCatalog,
  delay,
  makeDom,
  settle,
} from './helpers.js';

function okValue(item, requested = item.name) {
  return resolutionToValue(resolveName([buildRecord(item)], requested));
}

function cardValue(en, zh) {
  return {
    status: 'ok',
    faceIndex: null,
    record: {
      en,
      zh,
      faces: [{
        enName: en,
        enType: 'Instant',
        enText: 'Text',
        zhName: zh,
        zhType: '瞬间',
        zhText: '文本',
        sources: { name: 'oracle', type: 'oracle', text: 'oracle' },
        hasZh: true,
      }],
      hasZh: true,
      zhSource: 'oracle',
    },
  };
}

function boot({ body, values, showText = true, translateNames = true }) {
  const dom = makeDom(body);
  const window = dom.window;
  const document = window.document;
  const catalog = createCatalog(values);
  const localizer = new CardLocalizer({
    catalog,
    document,
    window,
    translateNames,
    showText,
    openDelayMs: 0,
    hideDelayMs: 0,
  });
  localizer.start();
  localizer.flush();
  return { dom, window, document, catalog, localizer };
}

function pointerOver(window, element) {
  const event = new window.Event('pointerover', { bubbles: true, composed: true });
  Object.defineProperty(event, 'pointerType', { value: 'mouse' });
  element.dispatchEvent(event);
}

function addNativePreview(document, name) {
  const rect = {
    left: 600,
    top: 20,
    width: 336,
    height: 468,
    right: 936,
    bottom: 488,
    x: 600,
    y: 20,
    toJSON() {},
  };
  const portal = document.createElement('div');
  portal.setAttribute('data-variant', 'anchored');
  portal.setAttribute('role', 'tooltip');
  portal.getBoundingClientRect = () => rect;
  const image = document.createElement('img');
  image.setAttribute('data-testid', 'card-img');
  image.setAttribute('alt', name);
  image.getBoundingClientRect = () => rect;
  portal.append(image);
  document.body.append(portal);
  return portal;
}

function overlayBody(localizer) {
  return localizer.overlay.panel.querySelector('.body')?.textContent ?? '';
}

test('card names are translated in place and duplicates share one lookup', async () => {
  const values = { 'lightning bolt': okValue(lightningBolt) };
  const { document, catalog, localizer } = boot({
    body: `
      <button class="gl-card-name">Lightning Bolt</button>
      <button class="es-dl-name"><span></span> Lightning Bolt </button>
      <span data-testid="card-name-overlay">Lightning Bolt</span>
    `,
    values,
  });
  await settle();
  assert.deepEqual(
    [...document.querySelectorAll('.gl-card-name, .es-dl-name, [data-testid="card-name-overlay"]')].map((node) => node.textContent.trim()),
    ['闪电击', '闪电击', '闪电击'],
  );
  assert.equal(document.querySelector('.es-dl-name').textContent, ' 闪电击 ');
  assert.equal(catalog.calls.length, 1);
  localizer.destroy();
});

test('disabling name translation restores the original and re-enabling does not re-request', async () => {
  const values = { 'lightning bolt': okValue(lightningBolt) };
  const { document, catalog, localizer } = boot({
    body: '<button class="gl-card-name">Lightning Bolt</button>',
    values,
  });
  await settle();
  const name = document.querySelector('.gl-card-name');
  assert.equal(name.textContent, '闪电击');
  localizer.setTranslateNames(false);
  assert.equal(name.textContent, 'Lightning Bolt');
  localizer.setTranslateNames(true);
  assert.equal(name.textContent, '闪电击');
  assert.equal(catalog.calls.length, 1);
  localizer.destroy();
});

test('prompt-shell titles use the same card-name translation', async () => {
  const { document, localizer } = boot({
    body: '<div data-prompt-shell><h2 class="pk-title">Lightning Bolt</h2></div>',
    values: { 'lightning bolt': okValue(lightningBolt) },
  });
  await settle();
  assert.equal(document.querySelector('.pk-title').textContent, '闪电击');
  localizer.destroy();
});

test('new prompt card-name links are translated outside prompts and left to the stack localizer inside them', async () => {
  const { document, localizer } = boot({
    body: `
      <div data-zone="decision-surface">
        <p class="pk-question">
          <button class="wr-surface-card-name" aria-label="Preview Lightning Bolt">Lightning Bolt</button>
          <span>: Deal 3 damage.</span>
        </p>
      </div>
      <article class="wr-turn-log">
        <button class="wr-surface-card-name" aria-label="Preview Lightning Bolt">Lightning Bolt</button>
      </article>
    `,
    values: { 'lightning bolt': okValue(lightningBolt) },
  });
  await settle();
  const [prompt, log] = document.querySelectorAll('.wr-surface-card-name');
  assert.equal(prompt.textContent, 'Lightning Bolt');
  assert.equal(log.textContent, '闪电击');
  localizer.destroy();
});

test('a React rewrite of a name node is treated as a new card and translated', async () => {
  const values = {
    'lightning bolt': okValue(lightningBolt),
    opt: cardValue('Opt', '抉择'),
  };
  const { document, catalog, localizer } = boot({
    body: '<button class="gl-card-name">Lightning Bolt</button>',
    values,
  });
  await settle();
  const name = document.querySelector('.gl-card-name');
  name.firstChild.nodeValue = 'Opt';
  await delay(8);
  localizer.flush();
  await settle();
  assert.equal(name.textContent, '抉择');
  assert.deepEqual(catalog.calls, ['Lightning Bolt', 'Opt']);
  localizer.destroy();
});

test('an image with a non-empty alt is prefetched and hovering it opens the Chinese panel', async () => {
  const values = { 'lightning bolt': okValue(lightningBolt) };
  const { window, document, catalog, localizer } = boot({
    body: '<img data-testid="card-img" alt="Lightning Bolt" src="/api/cards/image?name=Other">',
    values,
  });
  await settle();
  const image = document.querySelector('img');
  assert.equal(catalog.calls[0], 'Lightning Bolt');
  assert.equal(image.getAttribute('alt'), 'Lightning Bolt');

  addNativePreview(document, 'Lightning Bolt');
  pointerOver(window, image);
  await delay(12);
  await settle();
  assert.equal(localizer.overlay.isOpen(), true);
  assert.match(overlayBody(localizer), /闪电击对任意一个目标造成3点伤害/);
  localizer.destroy();
});

test('a hidden image with alt="" is neither queried nor shown on hover', async () => {
  const { window, document, catalog, localizer } = boot({
    body: '<img data-testid="card-img" alt="" src="/api/cards/image?name=Lightning+Bolt">',
    values: { 'lightning bolt': okValue(lightningBolt) },
  });
  await settle();
  const image = document.querySelector('img');
  pointerOver(window, image);
  await delay(10);
  assert.deepEqual(catalog.calls, []);
  assert.equal(localizer.overlay.isOpen(), false);
  localizer.destroy();
});

test('the translation pane is part of the preview window and has no separate window controls', async () => {
  const { window, document, localizer } = boot({
    body: '<img data-testid="card-img" alt="Lightning Bolt">',
    values: { 'lightning bolt': okValue(lightningBolt) },
  });
  await settle();
  const preview = addNativePreview(document, 'Lightning Bolt');
  pointerOver(window, document.querySelector('img'));
  await delay(12);
  await settle();
  assert.equal(localizer.overlay.isOpen(), true);
  assert.equal(localizer.overlay.host.parentElement, preview);
  assert.equal(localizer.overlay.panel.querySelector('button'), null);
  localizer.destroy();
});

test('moving the pointer away hides the translation pane', async () => {
  const { window, document, localizer } = boot({
    body: '<img data-testid="card-img" alt="Lightning Bolt">',
    values: { 'lightning bolt': okValue(lightningBolt) },
  });
  await settle();
  addNativePreview(document, 'Lightning Bolt');
  pointerOver(window, document.querySelector('img'));
  await delay(12);
  await settle();
  assert.equal(localizer.overlay.isOpen(), true);
  pointerOver(window, document.body);
  await delay(12);
  assert.equal(localizer.overlay.isOpen(), false);
  localizer.destroy();
});

test('a back-face name shows only that face and replaces the label with its own Chinese name', async () => {
  const requested = 'Reflection of Kiki-Jiki';
  const value = okValue(fable, requested);
  const { window, document, localizer } = boot({
    body: `<button class="gl-card-name">${requested}</button>`,
    values: { 'reflection of kiki-jiki': value },
  });
  await settle();
  assert.equal(document.querySelector('.gl-card-name').textContent, '奇奇几奇映影');
  addNativePreview(document, requested);
  pointerOver(window, document.querySelector('.gl-card-name'));
  await delay(12);
  await settle();
  assert.equal(localizer.overlay.panel.querySelectorAll('.face').length, 1);
  assert.match(overlayBody(localizer), /结界生物～鬼怪/);
  localizer.destroy();
});

test('a full DFC name shows both faces in the overlay', async () => {
  const { window, document, localizer } = boot({
    body: `<img data-testid="card-img" alt="${fable.name}">`,
    values: { [fable.name.toLowerCase()]: okValue(fable) },
  });
  await settle();
  addNativePreview(document, fable.name);
  pointerOver(window, document.querySelector('img'));
  await delay(12);
  await settle();
  assert.equal(localizer.overlay.panel.querySelectorAll('.face').length, 2);
  localizer.destroy();
});

test('an untranslated card stays in English and explains the absence of Chinese text', async () => {
  const requested = untranslatedCard.name;
  const { window, document, localizer } = boot({
    body: `<button class="gl-card-name">${requested}</button>`,
    values: { [requested.toLowerCase()]: okValue(untranslatedCard) },
  });
  await settle();
  assert.equal(document.querySelector('.gl-card-name').textContent, requested);
  addNativePreview(document, requested);
  pointerOver(window, document.querySelector('.gl-card-name'));
  await delay(12);
  await settle();
  assert.match(overlayBody(localizer), /暂未提供中文译文/);
  localizer.destroy();
});

test('a failed lookup is shown and a fresh hover retries automatically', async () => {
  const localizerCatalog = {
    calls: [],
    async lookup(name) {
      this.calls.push(name);
      if (name !== 'Lightning Bolt') return { status: 'missing' };
      if (this.calls.length <= 2) {
        return { status: 'error', error: { code: 'network', retryable: true } };
      }
      return okValue(lightningBolt);
    },
  };
  const dom = makeDom('<button class="gl-card-name">Lightning Bolt</button>');
  const localizer = new CardLocalizer({
    catalog: localizerCatalog,
    document: dom.window.document,
    window: dom.window,
    openDelayMs: 0,
    hideDelayMs: 0,
  });
  localizer.start();
  localizer.flush();
  await settle();
  addNativePreview(dom.window.document, 'Lightning Bolt');
  pointerOver(dom.window, dom.window.document.querySelector('.gl-card-name'));
  await delay(12);
  await settle();
  assert.match(overlayBody(localizer), /译文暂时获取失败/);

  pointerOver(dom.window, dom.window.document.body);
  await delay(15);
  pointerOver(dom.window, dom.window.document.querySelector('.gl-card-name'));
  await delay(20);
  await settle();
  assert.match(overlayBody(localizer), /闪电击对任意一个目标造成3点伤害/);
  assert.equal(localizerCatalog.calls.length, 3);
  localizer.destroy();
});

test('hovering a small card expands the preview window with the translation pane on its right', async () => {
  const dom = makeDom(`
    <img id="source" data-testid="card-img" alt="Lightning Bolt" src="/api/cards/image?name=Lightning+Bolt">
    <div id="portal" data-variant="anchored" role="tooltip">
      <div id="portal-card"><img id="big" data-testid="card-img" alt="Lightning Bolt" src="/api/cards/image?name=Lightning+Bolt"></div>
    </div>
  `);
  const { window } = dom;
  const document = window.document;
  const rect = (left, top, width, height) => ({
    left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {},
  });
  const source = document.querySelector('#source');
  const portal = document.querySelector('#portal');
  const big = document.querySelector('#big');
  source.getBoundingClientRect = () => rect(100, 500, 110, 154);
  portal.getBoundingClientRect = () => rect(50, 20, 336, 468);
  big.getBoundingClientRect = () => rect(50, 20, 336, 468);

  const localizer = new CardLocalizer({
    catalog: createCatalog({ 'lightning bolt': okValue(lightningBolt) }),
    document,
    window,
    openDelayMs: 0,
    hideDelayMs: 0,
  });
  localizer.start();
  localizer.flush();
  await settle();
  pointerOver(window, source);
  await delay(15);
  await settle();

  assert.equal(localizer.overlay.isOpen(), true);
  assert.equal(localizer.overlay.host.parentElement, portal);
  assert.equal(portal.children.length, 2);
  assert.equal(portal.style.minWidth, '720px');
  assert.equal(localizer.overlay.host.style.width, '380px');
  assert.equal(localizer.overlay.host.style.height, '468px');
  assert.equal(portal.children[0].id, 'portal-card');
  localizer.destroy();
});

test('the overlay waits for a delayed native preview instead of appearing before the card image', async () => {
  const rect = (left, top, width, height) => ({
    left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {},
  });
  const dom = makeDom('<img id="source" data-testid="card-img" alt="Lightning Bolt" src="/api/cards/image?name=Lightning+Bolt">');
  const { window } = dom;
  const document = window.document;
  const source = document.querySelector('#source');
  source.getBoundingClientRect = () => rect(100, 500, 110, 154);
  const localizer = new CardLocalizer({
    catalog: createCatalog({ 'lightning bolt': okValue(lightningBolt) }),
    document,
    window,
    openDelayMs: 0,
    hideDelayMs: 0,
  });
  localizer.start();
  localizer.flush();
  await settle();
  pointerOver(window, source);
  await delay(15);
  assert.equal(localizer.overlay.isOpen(), false);

  const portal = document.createElement('div');
  portal.setAttribute('data-variant', 'anchored');
  portal.setAttribute('role', 'tooltip');
  const big = document.createElement('img');
  big.setAttribute('data-testid', 'card-img');
  big.setAttribute('alt', 'Lightning Bolt');
  portal.getBoundingClientRect = () => rect(50, 20, 336, 468);
  big.getBoundingClientRect = () => rect(50, 20, 336, 468);
  portal.append(big);
  document.body.append(portal);
  await delay(90);
  await settle();

  assert.equal(localizer.overlay.isOpen(), true);
  assert.equal(localizer.overlay.host.parentElement, portal);
  assert.equal(portal.style.minWidth, '720px');
  assert.equal(localizer.overlay.host.style.width, '380px');
  assert.equal(localizer.overlay.host.style.height, '468px');
  localizer.destroy();
});

test('a card with no native preview never opens a standalone translation panel', async () => {
  const { window, document, localizer } = boot({
    body: '<img data-testid="card-img" alt="Lightning Bolt">',
    values: { 'lightning bolt': okValue(lightningBolt) },
  });
  await settle();
  pointerOver(window, document.querySelector('img'));
  await delay(420);
  assert.equal(localizer.overlay.isOpen(), false);
  localizer.destroy();
});

test('removing the native preview closes the embedded translation pane', async () => {
  const { window, document, localizer } = boot({
    body: '<img data-testid="card-img" alt="Lightning Bolt">',
    values: { 'lightning bolt': okValue(lightningBolt) },
  });
  await settle();
  const preview = addNativePreview(document, 'Lightning Bolt');
  pointerOver(window, document.querySelector('img'));
  await delay(20);
  await settle();
  assert.equal(localizer.overlay.isOpen(), true);

  preview.remove();
  await delay(180);
  assert.equal(localizer.overlay.isOpen(), false);
  localizer.destroy();
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { MoreMenuIntegration } from '../src/ui/more-menu.js';
import { makeDom, delay } from './helpers.js';

function menuFixture(aria = 'More pages') {
  const dom = makeDom(`
    <header><button type="button" class="es-nav-more" aria-expanded="false">More</button></header>
  `);
  const { document } = dom.window;
  const more = document.querySelector('.es-nav-more');
  more.getBoundingClientRect = () => ({
    left: 0, top: 0, right: 60, bottom: 30, width: 60, height: 30, x: 0, y: 0, toJSON() {},
  });
  let menu = null;
  more.addEventListener('click', () => {
    const open = more.getAttribute('aria-expanded') === 'true';
    more.setAttribute('aria-expanded', String(!open));
    if (open) {
      menu?.remove();
      menu = null;
      return;
    }
    menu = document.createElement('ul');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', aria);
    menu.innerHTML = '<li role="presentation"><button type="button" role="menuitem" class="es-menu-i"><span class="es-menu-l">Metagame</span></button></li>';
    menu.getBoundingClientRect = () => ({
      left: 0, top: 30, right: 180, bottom: 70, width: 180, height: 40, x: 0, y: 30, toJSON() {},
    });
    document.body.append(menu);
  });
  return { dom, window: dom.window, document, more, getMenu: () => menu };
}

test('the More menu receives one clearly marked localization entry after it opens', async () => {
  const ctx = menuFixture();
  let opened = 0;
  const integration = new MoreMenuIntegration({
    document: ctx.document,
    window: ctx.window,
    onOpen: () => { opened += 1; },
  });
  integration.start();
  ctx.more.click();
  await delay(20);
  const menu = ctx.getMenu();
  assert.ok(menu);
  const entries = menu.querySelectorAll('[data-es-zh-menu-entry]');
  assert.ok(entries.length > 0);
  const button = [...menu.querySelectorAll('button')].find((item) => item.textContent === '汉化设置…');
  assert.ok(button);
  assert.equal(menu.querySelectorAll('.es-menu-sep').length, 1);
  assert.equal(menu.querySelectorAll('.es-menu-i').length, 2);
  assert.equal(integration.tryInject(), false);
  button.click();
  assert.equal(opened, 1);
  assert.equal(ctx.more.getAttribute('aria-expanded'), 'false');
  assert.equal(ctx.getMenu(), null);
  integration.stop();
});

test('the injected entry also recognizes the translated Chinese menu label', () => {
  const ctx = menuFixture('更多页面');
  const integration = new MoreMenuIntegration({
    document: ctx.document,
    window: ctx.window,
    onOpen: () => {},
  });
  ctx.more.click();
  assert.equal(integration.tryInject(), true);
  const menu = ctx.getMenu();
  assert.equal([...menu.querySelectorAll('button')].some((item) => item.textContent === '汉化设置…'), true);
  integration.stop();
});

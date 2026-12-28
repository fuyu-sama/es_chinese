import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSiteTheme, watchSiteTheme } from '../src/ui/theme.js';
import { delay, makeDom } from './helpers.js';

test('the site data-theme attribute takes precedence over the OS preference', () => {
  const { window } = makeDom();
  window.document.documentElement.setAttribute('data-theme', 'business');
  assert.equal(detectSiteTheme(window.document, window), 'dark');
  window.document.documentElement.setAttribute('data-theme', 'corporate');
  assert.equal(detectSiteTheme(window.document, window), 'light');
});

test('background brightness and prefers-color-scheme are fallbacks', () => {
  const { window } = makeDom();
  const { document } = window;
  document.body.style.backgroundColor = '#14110d';
  assert.equal(detectSiteTheme(document, window), 'dark');
  document.body.style.backgroundColor = '#fffdf8';
  assert.equal(detectSiteTheme(document, window), 'light');
  document.body.style.backgroundColor = 'transparent';
  window.matchMedia = (query) => ({
    matches: query === '(prefers-color-scheme: dark)',
    addEventListener() {},
    removeEventListener() {},
  });
  assert.equal(detectSiteTheme(document, window), 'dark');
});

test('watchSiteTheme reports the initial theme and follows site attribute changes', async () => {
  const { window } = makeDom();
  const { document } = window;
  document.documentElement.setAttribute('data-theme', 'business');
  const seen = [];
  const unwatch = watchSiteTheme(document, window, (theme) => seen.push(theme));
  assert.deepEqual(seen, ['dark']);
  document.documentElement.setAttribute('data-theme', 'corporate');
  await delay(0);
  assert.deepEqual(seen, ['dark', 'light']);
  document.documentElement.setAttribute('data-theme', 'corporate');
  await delay(0);
  assert.deepEqual(seen, ['dark', 'light']);
  unwatch();
});

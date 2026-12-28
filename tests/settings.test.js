import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  parseStoredSettings,
  serializeSettings,
} from '../src/settings.js';
import { SettingsPanel } from '../src/ui/settings-panel.js';
import { delay, makeDom } from './helpers.js';

test('settings default when storage is missing or corrupt and ignore non-booleans', () => {
  assert.deepEqual(parseStoredSettings(''), { ...DEFAULT_SETTINGS });
  assert.deepEqual(parseStoredSettings('{broken'), { ...DEFAULT_SETTINGS });
  assert.deepEqual(parseStoredSettings('{"enabled":false,"ui":"no"}'), {
    enabled: false,
    ui: true,
    cardNames: true,
    cardText: true,
    cardSearch: true,
  });
  assert.deepEqual(JSON.parse(serializeSettings({ enabled: false })), {
    enabled: false,
    ui: true,
    cardNames: true,
    cardText: true,
    cardSearch: true,
  });
  assert.equal(normalizeSettings(null).enabled, true);
});

function setupPanel() {
  const dom = makeDom();
  const window = dom.window;
  const document = window.document;
  let settings = { enabled: true, ui: true, cardNames: true, cardText: true, cardSearch: true };
  const changes = [];
  let refreshCount = 0;
  const status = {
    cacheEntries: 12,
    requests: 3,
    cacheHits: 5,
    failures: 0,
    queued: 0,
    pausedUntil: 0,
    lastError: null,
  };
  const panel = new SettingsPanel({
    document,
    window,
    getSettings: () => ({ ...settings }),
    onChange: (next) => {
      settings = next;
      changes.push(next);
    },
    onRefresh: async () => {
      refreshCount += 1;
    },
    getStatus: () => ({ ...status }),
  });
  return {
    window,
    document,
    panel,
    changes,
    status,
    get settings() {
      return settings;
    },
    get refreshCount() {
      return refreshCount;
    },
  };
}

test('opening the settings dialog shows all options and mirrors the stored toggles', () => {
  const context = setupPanel();
  const { panel, document, window } = context;
  const shadow = panel.host.shadowRoot;
  panel.open();
  const enabled = shadow.querySelector('input[data-setting="enabled"]');
  const ui = shadow.querySelector('input[data-setting="ui"]');
  const cardSearch = shadow.querySelector('input[data-setting="cardSearch"]');
  assert.equal(enabled.checked, true);
  assert.equal(ui.checked, true);
  assert.equal(cardSearch.checked, true);
  assert.equal(panel.host.style.display, 'block');
  assert.equal(panel.backdrop.hidden, false);
  assert.match(shadow.querySelector('.status-text').textContent, /缓存 12 条/);
  assert.match(shadow.querySelector('.dialog').textContent, /隐私/);
  panel.close();
  assert.equal(panel.backdrop.hidden, true);
  assert.equal(panel.host.style.display, 'none');
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'x' }));
});

test('changing toggles calls onChange and disables child toggles when the master switch is off', () => {
  const context = setupPanel();
  const { panel } = context;
  const shadow = panel.host.shadowRoot;
  panel.open();
  const ui = shadow.querySelector('input[data-setting="ui"]');
  ui.checked = false;
  ui.dispatchEvent(new context.window.Event('change', { bubbles: true }));
  assert.equal(context.settings.ui, false);
  assert.equal(context.changes.length, 1);

  const enabled = shadow.querySelector('input[data-setting="enabled"]');
  enabled.checked = false;
  enabled.dispatchEvent(new context.window.Event('change', { bubbles: true }));
  assert.equal(context.settings.enabled, false);
  assert.equal(shadow.querySelector('input[data-setting="ui"]').disabled, true);
  assert.equal(shadow.querySelector('input[data-setting="cardText"]').disabled, true);
  assert.equal(shadow.querySelector('input[data-setting="cardSearch"]').disabled, true);
  panel.close();
});

test('reset restores defaults and refresh calls the cache callback', async () => {
  const context = setupPanel();
  const { panel } = context;
  const shadow = panel.host.shadowRoot;
  panel.open();
  const cardNames = shadow.querySelector('input[data-setting="cardNames"]');
  const cardSearch = shadow.querySelector('input[data-setting="cardSearch"]');
  cardNames.checked = false;
  cardNames.dispatchEvent(new context.window.Event('change', { bubbles: true }));
  assert.equal(context.settings.cardNames, false);
  cardSearch.checked = false;
  cardSearch.dispatchEvent(new context.window.Event('change', { bubbles: true }));
  assert.equal(context.settings.cardSearch, false);

  const reset = [...shadow.querySelectorAll('button')].find((button) => button.textContent === '恢复默认设置');
  reset.click();
  assert.deepEqual(context.settings, {
    enabled: true,
    ui: true,
    cardNames: true,
    cardText: true,
    cardSearch: true,
  });
  assert.match(panel.actionNote.textContent, /已恢复默认设置/);

  const refresh = [...shadow.querySelectorAll('button')].find((button) => button.textContent === '刷新译文与查牌缓存');
  refresh.click();
  await delay(5);
  assert.equal(context.refreshCount, 1);
  assert.match(panel.actionNote.textContent, /已清空译文和查牌候选缓存/);
  assert.equal(refresh.disabled, false);
  panel.close();
});

test('Escape closes the modal and status reports errors and throttling', () => {
  const context = setupPanel();
  const { panel, window, document } = context;
  panel.open();
  panel.updateStatus({
    ...context.status,
    cacheEntries: 0,
    queue: 0,
    queued: 1,
    pausedUntil: Date.now() + 60_000,
    failures: 2,
    lastError: { code: 'rate_limited' },
  });
  const text = panel.statusText.textContent;
  assert.match(text, /队列中有 1 个牌名/);
  assert.match(text, /等待限流窗口/);
  assert.match(text, /请求达到频率限制/);
  assert.equal(panel.statusText.classList.contains('error'), true);

  panel.updateStatus({
    ...context.status,
    failures: 0,
    lastError: { code: 'gm_unavailable' },
  });
  assert.match(panel.statusText.textContent, /未提供跨域请求 API/);

  document.dispatchEvent(new window.KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    cancelable: true,
  }));
  assert.equal(panel.opened, false);
  assert.equal(panel.backdrop.hidden, true);
});

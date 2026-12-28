import test from 'node:test';
import assert from 'node:assert/strict';
import { CardSearchAssistant } from '../src/ui/card-search.js';
import { delay, makeDom } from './helpers.js';

const BOLT = {
  english: 'Lightning Bolt',
  chinese: '闪电击',
  display: '闪电击',
  secondary: 'Lightning Bolt',
};
const DFC = {
  english: 'Emeritus of Conflict // Lightning Bolt',
  chinese: '兴战尊贤 // 闪电击',
  display: '兴战尊贤 // 闪电击',
  secondary: 'Emeritus of Conflict // Lightning Bolt',
};

function parseQuantity(value) {
  const match = /^(\s*\d{1,2}\s*x?\s+)(.+?)\s*$/i.exec(value);
  if (!match) return { count: 1, query: value.trim() };
  return { count: Math.max(1, Math.min(99, Number.parseInt(match[1], 10))), query: match[2].trim() };
}

const DEFAULT_NATIVE_NAMES = {
  'Lightning Bolt': ['Lightning Bolt'],
  'Emeritus of Conflict // Lightning Bolt': ['Emeritus of Conflict // Lightning Bolt'],
  Griselbrand: ['Griselbrand'],
};

function mountCombo({
  nativeValues = {},
  nativeDelay = 5,
  withAddButton = false,
  deckContext = true,
} = {}) {
  const dom = makeDom(`
    <div class="${deckContext ? 'es-ed-add' : 'dialog-wrap'}">
      <div class="es-cn ${deckContext ? 'es-ed-addf' : 'es-cn-wide'}">
        <div class="es-cn-box">
          <input class="es-cn-input" type="search" role="combobox"
            aria-label="Add a card by name" aria-expanded="false"
            aria-controls="native-card-list" autocomplete="off" value="">
        </div>
        <ul id="native-card-list" class="es-cn-list" role="listbox" aria-label="Cards" hidden></ul>
        ${withAddButton ? '<button class="es-cn-add" type="button">Add</button>' : ''}
      </div>
    </div>
  `);
  const { window } = dom;
  const { document } = window;
  const input = document.querySelector('.es-cn-input');
  const list = document.querySelector('.es-cn-list');
  const nativePicks = [];
  let sequence = 0;

  const render = (value) => {
    const { count, query } = parseQuantity(value);
    const names = typeof nativeValues === 'function'
      ? nativeValues(query, count)
      : Object.hasOwn(nativeValues, query)
        ? nativeValues[query]
        : DEFAULT_NATIVE_NAMES[query];
    list.replaceChildren();
    if (!Array.isArray(names) || names.length === 0) {
      list.hidden = true;
      return;
    }
    for (const name of names) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'es-cn-opt';
      option.setAttribute('role', 'option');
      if (count > 1) {
        const badge = document.createElement('span');
        badge.className = 'es-num es-muted';
        badge.textContent = `${count} × `;
        option.append(badge);
      }
      option.append(document.createTextNode(name));
      option.addEventListener('click', () => {
        nativePicks.push({ value: input.value, count, name });
        input.value = '';
        list.replaceChildren();
        list.hidden = true;
        input.focus();
      });
      list.append(option);
    }
    list.hidden = false;
  };

  input.addEventListener('input', () => {
    const current = ++sequence;
    const { value } = input;
    const wait = typeof nativeDelay === 'function'
      ? nativeDelay(parseQuantity(value).query)
      : nativeDelay;
    window.setTimeout(() => {
      if (current !== sequence) return;
      render(value);
    }, wait);
  });

  return { dom, window, document, input, list, nativePicks };
}

function mountCommander() {
  const dom = makeDom(`
    <div class="flex-1 min-w-0">
      <div class="relative">
        <input id="commander-search-input" class="input-field w-full" type="text"
          role="combobox" aria-label="Commander 1" aria-expanded="false" value="">
      </div>
      <div class="mt-3 min-h-[3rem]"></div>
    </div>
  `);
  const { window } = dom;
  const { document } = window;
  const input = document.querySelector('#commander-search-input');
  const root = input.closest('.flex-1');
  const nativePicks = [];
  let sequence = 0;

  input.addEventListener('input', () => {
    const current = ++sequence;
    const { value } = input;
    window.setTimeout(() => {
      if (current !== sequence) return;
      root.querySelector('#commander-search-listbox')?.remove();
      if (value !== 'Lightning Bolt') return;
      const list = document.createElement('ul');
      list.id = 'commander-search-listbox';
      list.setAttribute('role', 'listbox');
      const item = document.createElement('li');
      item.setAttribute('role', 'option');
      const button = document.createElement('button');
      button.type = 'button';
      const image = document.createElement('img');
      image.alt = '';
      image.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'flex-1 truncate font-serif';
      label.textContent = 'Lightning Bolt';
      const chevron = document.createElement('span');
      chevron.className = 'row-chevron';
      chevron.setAttribute('aria-hidden', 'true');
      chevron.textContent = '›';
      button.append(image, label, chevron);
      button.addEventListener('click', () => {
        nativePicks.push({ value: input.value });
        input.value = '';
        list.remove();
      });
      item.append(button);
      list.append(item);
      root.append(list);
    }, 5);
  });
  return { dom, window, document, input, root, nativePicks };
}

function makeAssistant(site, {
  suggest = async () => ({ count: 1, items: [BOLT] }),
  ...timing
} = {}) {
  const calls = [];
  const errors = [];
  const nameSearch = {
    async suggest(query) {
      calls.push(query);
      return suggest(query);
    },
  };
  const assistant = new CardSearchAssistant({
    document: site.document,
    window: site.window,
    nameSearch,
    debounceMs: 0,
    fallbackDelayMs: 30,
    bridgeTimeoutMs: 80,
    bridgePollMs: 2,
    onError: (error) => errors.push(error),
    ...timing,
  });
  assistant.start();
  return { assistant, calls, errors };
}

function hostOf(site) {
  return site.document.querySelector('[id^="es-zh-card-search-host-"]');
}

function typeInto(site, value) {
  site.input.focus();
  site.input.value = value;
  site.input.dispatchEvent(new site.window.Event('input', { bubbles: true }));
}

test('a Chinese name shows localized candidates and hands the exact English card back to the site', async () => {
  const site = mountCombo();
  const { assistant, calls } = makeAssistant(site, {
    suggest: async () => ({ count: 2, items: [BOLT, DFC] }),
  });
  try {
    typeInto(site, '闪电击');
    await delay(20);
    assert.deepEqual(calls, ['闪电击']);
    const host = hostOf(site);
    assert.ok(host);
    assert.equal(host.hidden, false);
    const options = [...host.shadowRoot.querySelectorAll('[role="option"]')];
    assert.equal(options.length, 2);
    assert.equal(options[0].querySelector('.zh').textContent, '闪电击');
    assert.equal(options[0].querySelector('.en').textContent, 'Lightning Bolt');
    assert.match(host.shadowRoot.querySelector('.footer').textContent, /^2 个候选/);
    assert.equal(site.input.getAttribute('aria-controls'), host.shadowRoot.querySelector('.list').id);
    assert.equal(site.input.getAttribute('aria-expanded'), 'true');
    assert.equal(site.input.getAttribute('aria-activedescendant'), options[0].id);

    options[0].click();
    await delay(40);
    assert.deepEqual(site.nativePicks, [{ value: 'Lightning Bolt', count: 1, name: 'Lightning Bolt' }]);
    assert.equal(site.input.value, '');
    assert.equal(site.list.hidden, true);
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('a quantity prefix is kept for the site while only the name fragment is searched', async () => {
  const site = mountCombo();
  const { assistant, calls } = makeAssistant(site);
  try {
    typeInto(site, '4x 闪电击');
    await delay(20);
    assert.deepEqual(calls, ['闪电击']);
    const option = hostOf(site).shadowRoot.querySelector('[role="option"]');
    option.click();
    await delay(40);
    assert.deepEqual(site.nativePicks, [{ value: '4x Lightning Bolt', count: 4, name: 'Lightning Bolt' }]);
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('an English query uses the site results and never sends a suggestion request', async () => {
  const site = mountCombo({
    nativeValues: { lightning: ['Lightning Bolt'] },
    nativeDelay: 5,
  });
  const { assistant, calls } = makeAssistant(site, { fallbackDelayMs: 30 });
  try {
    typeInto(site, 'lightning');
    await delay(50);
    assert.deepEqual(calls, []);
    assert.equal(site.list.hidden, false);
    assert.equal(site.list.querySelectorAll('.es-cn-opt').length, 1);
    assert.equal(hostOf(site), null);
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('stale native candidates from the previous query do not suppress an mtgch fallback', async () => {
  const site = mountCombo({
    nativeValues: { lightning: ['Lightning Bolt'] },
    nativeDelay: (query) => (query === 'lightning' ? 5 : 50),
  });
  const { assistant, calls } = makeAssistant(site, { fallbackDelayMs: 30 });
  try {
    typeInto(site, 'lightning');
    await delay(45);
    assert.equal(site.list.hidden, false);
    assert.deepEqual(calls, []);

    typeInto(site, 'shandianji');
    await delay(35);
    assert.deepEqual(calls, ['shandianji']);
    const host = hostOf(site);
    assert.equal(host.hidden, false);
    await delay(25);
    assert.equal(site.list.hidden, true);
    assert.equal(host.hidden, false);
    assert.equal(host.shadowRoot.querySelector('.zh').textContent, '闪电击');
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('pinyin with no native result falls back to mtgch and can still be selected', async () => {
  const site = mountCombo();
  const { assistant, calls } = makeAssistant(site);
  try {
    typeInto(site, 'shandianji');
    await delay(10);
    assert.deepEqual(calls, []);
    await delay(35);
    assert.deepEqual(calls, ['shandianji']);
    const host = hostOf(site);
    assert.equal(host.hidden, false);
    assert.equal(host.shadowRoot.querySelector('.zh').textContent, '闪电击');
    host.shadowRoot.querySelector('[role="option"]').click();
    await delay(40);
    assert.deepEqual(site.nativePicks.map((pick) => pick.name), ['Lightning Bolt']);
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('input-method composition waits for the committed Chinese text', async () => {
  const site = mountCombo();
  const { assistant, calls } = makeAssistant(site);
  try {
    site.input.focus();
    site.input.dispatchEvent(new site.window.Event('compositionstart', { bubbles: true }));
    site.input.value = 'shan';
    site.input.dispatchEvent(new site.window.Event('input', { bubbles: true }));
    await delay(40);
    assert.deepEqual(calls, []);
    site.input.value = '闪电击';
    site.input.dispatchEvent(new site.window.Event('input', { bubbles: true }));
    await delay(10);
    assert.deepEqual(calls, []);
    site.input.dispatchEvent(new site.window.Event('compositionend', { bubbles: true }));
    await delay(20);
    assert.deepEqual(calls, ['闪电击']);
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('arrow keys and Enter choose a candidate while Escape closes only the suggestion panel', async () => {
  const site = mountCombo();
  const { assistant } = makeAssistant(site, {
    suggest: async () => ({ count: 2, items: [BOLT, DFC] }),
  });
  try {
    typeInto(site, '闪电');
    await delay(20);
    const host = hostOf(site);
    const options = [...host.shadowRoot.querySelectorAll('[role="option"]')];
    site.input.dispatchEvent(new site.window.KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    }));
    assert.equal(options[0].getAttribute('aria-selected'), 'false');
    assert.equal(options[1].getAttribute('aria-selected'), 'true');
    assert.equal(site.input.getAttribute('aria-activedescendant'), options[1].id);
    site.input.dispatchEvent(new site.window.KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    }));
    assert.equal(host.hidden, true);
    assert.equal(site.input.value, '闪电');
    assert.equal(site.input.getAttribute('aria-expanded'), 'false');
    assert.equal(site.input.getAttribute('aria-controls'), 'native-card-list');
    assert.equal(site.input.hasAttribute('aria-activedescendant'), false);

    typeInto(site, '闪电');
    await delay(20);
    const secondOptions = [...hostOf(site).shadowRoot.querySelectorAll('[role="option"]')];
    site.input.dispatchEvent(new site.window.KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    }));
    site.input.dispatchEvent(new site.window.KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    }));
    await delay(40);
    assert.equal(secondOptions.length, 2);
    assert.deepEqual(site.nativePicks, [{
      value: 'Emeritus of Conflict // Lightning Bolt',
      count: 1,
      name: 'Emeritus of Conflict // Lightning Bolt',
    }]);
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('a failed suggestion request is shown in Chinese and stopping removes every injected control', async () => {
  const site = mountCombo();
  const { assistant, calls, errors } = makeAssistant(site, {
    suggest: async () => {
      const error = new Error('offline');
      error.code = 'network';
      throw error;
    },
  });
  try {
    typeInto(site, '闪电击');
    await delay(20);
    const host = hostOf(site);
    assert.match(host.shadowRoot.querySelector('.status').textContent, /无法连接 mtgch/);
    assert.equal(errors.length, 1);
    assert.equal(site.document.querySelector('.es-cn').hasAttribute('data-es-zh-search-native'), true);
    assistant.stop();
    assert.equal(hostOf(site), null);
    assert.equal(site.document.getElementById('es-zh-card-search-native-style'), null);
    assert.equal(site.document.querySelector('.es-cn').hasAttribute('data-es-zh-search-native'), false);
    site.input.value = '闪电击';
    site.input.dispatchEvent(new site.window.Event('input', { bubbles: true }));
    await delay(20);
    assert.equal(calls.length, 1);
    assert.equal(errors.length, 1);
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('commander suggestions suppress the native panels and bridge to the commander list', async () => {
  const site = mountCommander();
  const { assistant } = makeAssistant(site);
  try {
    typeInto(site, '闪电击');
    await delay(20);
    assert.equal(site.root.getAttribute('data-es-zh-search-native'), 'suppressed');
    assert.equal(hostOf(site).hidden, false);
    hostOf(site).shadowRoot.querySelector('[role="option"]').click();
    await delay(40);
    assert.equal(site.root.hasAttribute('data-es-zh-search-native'), false);
    assert.deepEqual(site.nativePicks, [{ value: 'Lightning Bolt' }]);
    assert.equal(site.input.value, '');
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('a prefilled name in the fix-card dialog is looked up when focused', async () => {
  const site = mountCombo({ deckContext: false });
  site.input.value = '边哥';
  const { assistant, calls } = makeAssistant(site, {
    suggest: async () => ({
      count: 1,
      items: [{
        english: 'Griselbrand',
        chinese: '棘泽边',
        display: '棘泽边',
        secondary: 'Griselbrand',
      }],
    }),
  });
  try {
    site.input.focus();
    await delay(20);
    assert.deepEqual(calls, ['边哥']);
    hostOf(site).shadowRoot.querySelector('[role="option"]').click();
    await delay(40);
    assert.deepEqual(site.nativePicks.map((pick) => pick.name), ['Griselbrand']);
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('when the native list never offers the exact card, the English name is kept with a hint', async () => {
  const site = mountCombo({ nativeValues: () => [] });
  const { assistant } = makeAssistant(site, { bridgeTimeoutMs: 30, bridgePollMs: 3 });
  try {
    typeInto(site, '闪电击');
    await delay(20);
    hostOf(site).shadowRoot.querySelector('[role="option"]').click();
    assert.equal(site.input.value, 'Lightning Bolt');
    await delay(60);
    assert.deepEqual(site.nativePicks, []);
    const host = hostOf(site);
    assert.equal(host.hidden, false);
    assert.equal(host.shadowRoot.querySelector('.panel').hidden, true);
    assert.match(host.shadowRoot.querySelector('.toast').textContent, /请从站点列表中选择/);
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('typing during the handoff cancels the pending native click', async () => {
  const site = mountCombo({
    nativeValues: { lightning: ['Lightning Bolt'] },
    nativeDelay: 30,
  });
  const { assistant, calls } = makeAssistant(site, {
    fallbackDelayMs: 500,
    bridgeTimeoutMs: 200,
    bridgePollMs: 3,
  });
  try {
    typeInto(site, '闪电击');
    await delay(20);
    hostOf(site).shadowRoot.querySelector('[role="option"]').click();
    site.input.value = 'lightning';
    site.input.dispatchEvent(new site.window.Event('input', { bubbles: true }));
    await delay(70);
    assert.deepEqual(site.nativePicks, []);
    assert.equal(site.input.value, 'lightning');
    // The English typing path schedules only its native/fallback lookup, not
    // another mtgch request for the old Chinese name.
    assert.equal(calls.includes('lightning'), false);
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('clicking outside closes suggestions without changing the typed name', async () => {
  const site = mountCombo();
  const { assistant } = makeAssistant(site);
  try {
    typeInto(site, '闪电击');
    await delay(20);
    const host = hostOf(site);
    assert.equal(host.hidden, false);
    site.document.body.dispatchEvent(new site.window.Event('pointerdown', { bubbles: true }));
    assert.equal(host.hidden, true);
    assert.equal(site.input.value, '闪电击');
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

test('choosing a candidate still works when the input briefly loses focus on mouse down', async () => {
  const site = mountCombo();
  const { assistant } = makeAssistant(site);
  try {
    typeInto(site, '闪电击');
    await delay(20);
    const host = hostOf(site);
    const option = host.shadowRoot.querySelector('[role="option"]');
    const pointerDown = new site.window.Event('pointerdown', { bubbles: true, cancelable: true });
    option.dispatchEvent(pointerDown);
    assert.equal(pointerDown.defaultPrevented, true);
    site.input.blur();
    await delay(10);
    assert.equal(host.hidden, false);
    option.click();
    await delay(40);
    assert.deepEqual(site.nativePicks.map((pick) => pick.name), ['Lightning Bolt']);
    assert.equal(site.input.value, '');
  } finally {
    assistant.stop();
    site.dom.window.close();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  gmGetValue,
  gmRegisterMenuCommand,
  gmSetValue,
  gmXhrTransport,
  hasGmXhr,
} from '../src/gm.js';

function restore(name, original) {
  if (original === undefined) delete globalThis[name];
  else globalThis[name] = original;
}

test('legacy GM_* functions are found whether exposed globally or through the sandbox', async () => {
  const original = globalThis.GM_xmlhttpRequest;
  let received;
  globalThis.GM_xmlhttpRequest = (options) => {
    received = options;
    options.onload({
      status: 200,
      responseHeaders: 'Retry-After: 4\r\nContent-Type: application/json',
      responseText: '{"items":[]}',
    });
  };
  try {
    assert.equal(hasGmXhr(), true);
    const response = await gmXhrTransport({
      url: 'https://mtgch.com/api/v2/result?q=test',
      headers: { Accept: 'application/json' },
      timeout: 1000,
    });
    assert.equal(received.url, 'https://mtgch.com/api/v2/result?q=test');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('retry-after'), '4');
    assert.equal(response.text, '{"items":[]}');
  } finally {
    restore('GM_xmlhttpRequest', original);
  }
});

test('the modern GM object is a fallback when no legacy function is available', async () => {
  const originalXhr = globalThis.GM_xmlhttpRequest;
  const originalGM = globalThis.GM;
  delete globalThis.GM_xmlhttpRequest;
  const fakeGM = {
    called: false,
    xmlHttpRequest(options) {
      this.called = true;
      options.onload({ status: 200, responseHeaders: '', responseText: '{"ok":true}' });
    },
    async getValue(key, fallback) {
      return key === 'known' ? 'value' : fallback;
    },
    async setValue(key, value) {
      this.saved = [key, value];
    },
    registerMenuCommand(label, callback) {
      this.menu = [label, callback];
    },
  };
  globalThis.GM = fakeGM;
  try {
    assert.equal(hasGmXhr(), true);
    const response = await gmXhrTransport({ url: 'https://mtgch.com/api/v2/result?q=test' });
    assert.equal(response.text, '{"ok":true}');
    assert.equal(fakeGM.called, true);
    assert.equal(await gmGetValue('known', 'fallback'), 'value');
    assert.equal(await gmGetValue('missing', 'fallback'), 'fallback');
    gmSetValue('key', 'value');
    await Promise.resolve();
    assert.deepEqual(fakeGM.saved, ['key', 'value']);
    assert.equal(gmRegisterMenuCommand('菜单', () => {}), true);
    assert.equal(fakeGM.menu[0], '菜单');
  } finally {
    restore('GM_xmlhttpRequest', originalXhr);
    restore('GM', originalGM);
  }
});

test('the transport reports a clear rejection when no userscript manager API exists', async () => {
  const originalXhr = globalThis.GM_xmlhttpRequest;
  const originalGM = globalThis.GM;
  delete globalThis.GM_xmlhttpRequest;
  delete globalThis.GM;
  try {
    assert.equal(hasGmXhr(), false);
    await assert.rejects(
      gmXhrTransport({ url: 'https://mtgch.com/' }),
      /GM_xmlhttpRequest 不可用/,
    );
  } finally {
    restore('GM_xmlhttpRequest', originalXhr);
    restore('GM', originalGM);
  }
});

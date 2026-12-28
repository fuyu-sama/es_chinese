import test from 'node:test';
import assert from 'node:assert/strict';
import { CardCache } from '../src/cards/cache.js';
import { CardCatalog } from '../src/cards/catalog.js';
import { MtgchError } from '../src/cards/mtgch.js';
import { settle } from './helpers.js';
import {
  fable,
  lightningBolt,
  untranslatedCard,
} from './fixtures.js';

function makeCache(now = () => 1_000) {
  return new CardCache({ store: null, now });
}

function makeClient(response, { delay = 0 } = {}) {
  const calls = [];
  return {
    calls,
    baseUrl: 'https://mtgch.com/api/v2',
    status: { pauseUntil: 0 },
    async search(names) {
      calls.push([...names]);
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      if (response instanceof Error) throw response;
      if (typeof response === 'function') return response(names);
      return response;
    },
  };
}

test('concurrent lookups for one name are deduplicated and resolved', async () => {
  const client = makeClient([lightningBolt], { delay: 5 });
  const catalog = new CardCatalog({ client, cache: makeCache() });
  const [a, b] = await Promise.all([catalog.lookup('Lightning Bolt'), catalog.lookup('lightning bolt')]);
  assert.equal(a.status, 'ok');
  assert.equal(b.status, 'ok');
  assert.equal(client.calls.length, 1);
  assert.deepEqual(client.calls[0], ['Lightning Bolt']);
  assert.equal(a.record.zh, '闪电击');
});

test('the cache prevents a second network request', async () => {
  const client = makeClient([lightningBolt]);
  const catalog = new CardCatalog({ client, cache: makeCache() });
  await catalog.lookup('Lightning Bolt');
  await catalog.lookup('Lightning Bolt');
  assert.equal(client.calls.length, 1);
  assert.equal(catalog.status().cacheHits, 1);
});

test('lookups are split into batches and each batch is exact-name filtered', async () => {
  const names = ['Lightning Bolt', 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', 'Untranslated Card'];
  const client = makeClient((requested) => [
    lightningBolt,
    fable,
    untranslatedCard,
    { name: 'A card the server suggested', zhs_oracle: { name: '不应当被使用' } },
  ]);
  const catalog = new CardCatalog({ client, cache: makeCache(), batchSize: 2 });
  const results = await Promise.all(names.map((name) => catalog.lookup(name)));
  assert.equal(client.calls.length, 2);
  assert.deepEqual(client.calls.map((call) => call.length).sort(), [1, 2]);
  assert.equal(results[0].status, 'ok');
  assert.equal(results[1].status, 'ok');
  assert.equal(results[2].status, 'untranslated');
  assert.equal(catalog.status().requests, 2);
});

test('empty search results are cached as missing', async () => {
  const client = makeClient([]);
  const catalog = new CardCatalog({ client, cache: makeCache() });
  assert.equal((await catalog.lookup('Not A Card')).status, 'missing');
  assert.equal((await catalog.lookup('Not A Card')).status, 'missing');
  assert.equal(client.calls.length, 1);
});

test('ambiguous names are cached as ambiguous', async () => {
  const client = makeClient([lightningBolt, {
    ...lightningBolt,
    oracle_id: 'oracle-other',
  }]);
  const catalog = new CardCatalog({ client, cache: makeCache() });
  const value = await catalog.lookup('Lightning Bolt');
  assert.equal(value.status, 'ambiguous');
  await catalog.lookup('Lightning Bolt');
  assert.equal(client.calls.length, 1);
});

test('errors are not cached and can be retried', async () => {
  let shouldFail = true;
  const client = makeClient(() => {
    if (shouldFail) throw new MtgchError('offline', { code: 'network', retryable: true });
    return [lightningBolt];
  });
  const catalog = new CardCatalog({ client, cache: makeCache() });
  const first = await catalog.lookup('Lightning Bolt');
  assert.equal(first.status, 'error');
  shouldFail = false;
  const second = await catalog.lookup('Lightning Bolt');
  assert.equal(second.status, 'ok');
  assert.equal(client.calls.length, 2);
});

test('a 400 on a multi-name query is split until individual names are resolved', async () => {
  const client = makeClient((names) => {
    if (names.length > 1) throw new MtgchError('bad query', { status: 400, code: 'http' });
    if (names[0] === 'Lightning Bolt') return [lightningBolt];
    return [fable];
  });
  const catalog = new CardCatalog({ client, cache: makeCache() });
  const values = await Promise.all([catalog.lookup('Lightning Bolt'), catalog.lookup(fable.name)]);
  assert.deepEqual(values.map((value) => value.status), ['ok', 'ok']);
  assert.equal(client.calls[0].length, 2);
  assert.equal(client.calls.slice(1).every((call) => call.length === 1), true);
});

test('status changes are reported and clearCache empties cached entries', async () => {
  const client = makeClient([lightningBolt]);
  const cache = makeCache();
  const statuses = [];
  const catalog = new CardCatalog({ client, cache, onChange: (status) => statuses.push(status) });
  await catalog.lookup('Lightning Bolt');
  assert.equal(catalog.status().cacheEntries, 1);
  await catalog.clearCache();
  assert.equal(cache.size, 0);
  assert.ok(statuses.length >= 2);
  await settle();
});

test('the URL length limit keeps a single long name and batches shorter siblings', async () => {
  const longName = 'A Very Long Card Name '.repeat(20).trim();
  const client = makeClient([]);
  const catalog = new CardCatalog({ client, cache: makeCache(), batchSize: 50, maxUrlLength: 120 });
  await Promise.all([catalog.lookup(longName), catalog.lookup('Opt')]);
  assert.equal(client.calls.length, 2);
  assert.equal(client.calls[0][0].startsWith('A Very Long Card Name'), true);
  assert.deepEqual(client.calls[1], ['Opt']);
});

test('an environment error can be surfaced before any lookup happens', () => {
  const client = makeClient([]);
  const catalog = new CardCatalog({ client, cache: makeCache() });
  catalog.noteError('gm_unavailable', '当前油猴管理器未提供跨域请求 API');
  assert.equal(catalog.status().lastError.code, 'gm_unavailable');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NameSearch,
  cleanSearchQuery,
  isSearchableQuery,
} from '../src/cards/name-search.js';
import { delay } from './helpers.js';

function response(items, count = items.length) {
  return { count, items };
}

test('searchable queries allow one Chinese character but require two ASCII characters', () => {
  assert.equal(cleanSearchQuery('  闪电   击 '), '闪电 击');
  assert.equal(isSearchableQuery('闪'), true);
  assert.equal(isSearchableQuery('L'), false);
  assert.equal(isSearchableQuery('  '), false);
  assert.equal(isSearchableQuery('a'.repeat(141)), false);
});

test('suggestions show the Chinese name first and promote exact names from the server order', async () => {
  const requests = [];
  const search = new NameSearch({
    client: {
      async autocomplete(query, options) {
        requests.push({ query, options });
        return response([
          {
            name: 'Emeritus of Conflict // Lightning Bolt',
            translatedName: '兴战尊贤 // 闪电击',
          },
          { name: 'Lightning Bolt', translatedName: '闪电击' },
          { name: 'Lightning Bolt', translatedName: '闪电击' },
          { name: 'Untranslated Card', translatedName: '' },
        ]);
      },
    },
  });
  const result = await search.suggest('闪电击');
  assert.deepEqual(requests, [{ query: '闪电击', options: { limit: 12 } }]);
  assert.equal(result.items[0].english, 'Lightning Bolt');
  assert.equal(result.items[0].display, '闪电击');
  assert.equal(result.items[0].secondary, 'Lightning Bolt');
  assert.equal(result.items[1].display, '兴战尊贤 // 闪电击');
  assert.equal(result.items.at(-1).display, 'Untranslated Card');
  assert.equal(result.items.at(-1).secondary, '');
  assert.equal(result.items.length, 3);
});

test('suggestions cache successes and empty results, deduplicate calls, and expire', async () => {
  let now = 1_000;
  let calls = 0;
  const search = new NameSearch({
    now: () => now,
    cacheTtlMs: 50,
    client: {
      async autocomplete() {
        calls += 1;
        return response(calls === 1 ? [{ name: 'A', translatedName: '甲' }] : [], 0);
      },
    },
  });
  const [first, second] = await Promise.all([search.suggest('甲'), search.suggest('甲')]);
  assert.equal(calls, 1);
  first.items[0].display = 'mutated';
  assert.equal(second.items[0].display, '甲');
  assert.equal((await search.suggest('甲')).items[0].display, '甲');
  assert.equal((await search.suggest('不存在')).items.length, 0);
  assert.equal((await search.suggest('不存在')).items.length, 0);
  assert.equal(calls, 2);
  now += 51;
  await search.suggest('甲');
  assert.equal(calls, 3);
});

test('failed suggestions are not cached', async () => {
  let calls = 0;
  const search = new NameSearch({
    client: {
      async autocomplete() {
        calls += 1;
        if (calls === 1) {
          const error = new Error('offline');
          error.code = 'network';
          throw error;
        }
        return response([]);
      },
    },
  });
  await assert.rejects(search.suggest('甲'), /offline/);
  assert.deepEqual(await search.suggest('甲'), { count: 0, items: [] });
  assert.equal(calls, 2);
});

test('skipped queries do not reach the network and clearCache drops suggestions', async () => {
  let calls = 0;
  const search = new NameSearch({
    client: {
      async autocomplete() {
        calls += 1;
        return response([{ name: 'A', translatedName: '甲' }]);
      },
    },
  });
  await search.suggest('L');
  await search.suggest('a'.repeat(141));
  assert.equal(calls, 0);
  await search.suggest('甲');
  assert.equal(search.cacheSize, 1);
  search.clearCache();
  assert.equal(search.cacheSize, 0);
  await search.suggest('甲');
  assert.equal(calls, 2);
});

test('a slow response still resolves the shared in-flight request for both callers', async () => {
  let calls = 0;
  const search = new NameSearch({
    client: {
      async autocomplete() {
        calls += 1;
        await delay(10);
        return response([{ name: 'A', translatedName: '甲' }]);
      },
    },
  });
  const [first, second] = await Promise.all([search.suggest('甲'), search.suggest('甲')]);
  assert.equal(calls, 1);
  assert.equal(first.items.length, 1);
  assert.notEqual(first.items[0], second.items[0]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CACHE_KEY,
  CACHE_VERSION,
  CardCache,
  HIT_TTL_MS,
  NEGATIVE_TTL_MS,
} from '../src/cards/cache.js';
import { createMemoryStore, delay } from './helpers.js';

test('cache persists successful lookups and reloads them', async () => {
  const store = createMemoryStore();
  let now = 10_000;
  const cache = new CardCache({ store, now: () => now, saveDelayMs: 5 });
  await cache.load();
  cache.set('Lightning Bolt', { status: 'ok', record: { en: 'Lightning Bolt' }, faceIndex: null });
  await cache.flush();
  assert.equal(cache.get('lightning bolt')?.status, 'ok');

  const loaded = new CardCache({ store, now: () => now + 50, saveDelayMs: 5 });
  await loaded.load();
  assert.equal(loaded.get('Lightning Bolt')?.record.en, 'Lightning Bolt');
  await loaded.flush();
});

test('cache TTLs differ for hits and negatives and expire correctly', async () => {
  let now = 1_000;
  const cache = new CardCache({ store: null, now: () => now });
  cache.set('Hit', { status: 'ok' });
  cache.set('Miss', { status: 'missing' });
  now += NEGATIVE_TTL_MS + 1;
  assert.equal(cache.get('Miss'), null);
  assert.equal(cache.get('Hit')?.status, 'ok');
  now += HIT_TTL_MS;
  assert.equal(cache.get('Hit'), null);
});

test('cache evicts the least recently used entry after the limit', async () => {
  let now = 1_000;
  const cache = new CardCache({ store: null, now: () => now, limit: 2 });
  cache.set('A', { status: 'ok' });
  now += 1;
  cache.set('B', { status: 'ok' });
  now += 1;
  assert.equal(cache.get('A')?.status, 'ok');
  now += 1;
  cache.set('C', { status: 'ok' });
  assert.equal(cache.size, 2);
  assert.equal(cache.get('B'), null);
  assert.equal(cache.get('A')?.status, 'ok');
  assert.equal(cache.get('C')?.status, 'ok');
});

test('cache load ignores corrupt data, stale versions and expired entries', async () => {
  const store = createMemoryStore();
  store.data.set(CACHE_KEY, '{not json');
  const corrupt = new CardCache({ store, now: () => 1_000 });
  await corrupt.load();
  assert.equal(corrupt.size, 0);

  store.data.set(CACHE_KEY, JSON.stringify({
    version: CACHE_VERSION + 1,
    entries: { a: { value: { status: 'ok' }, expiresAt: 99_999, lastUsed: 1 } },
  }));
  const wrongVersion = new CardCache({ store, now: () => 1_000 });
  await wrongVersion.load();
  assert.equal(wrongVersion.size, 0);

  store.data.set(CACHE_KEY, JSON.stringify({
    version: CACHE_VERSION,
    entries: {
      expired: { value: { status: 'ok' }, expiresAt: 500, lastUsed: 1 },
      valid: { value: { status: 'ok' }, expiresAt: 99_999, lastUsed: 1 },
    },
  }));
  const partial = new CardCache({ store, now: () => 1_000 });
  await partial.load();
  assert.equal(partial.get('expired'), null);
  assert.equal(partial.get('valid')?.status, 'ok');
  await partial.flush();
});

test('clear empties the cache and persists the empty state', async () => {
  const store = createMemoryStore();
  const cache = new CardCache({ store, now: () => 1_000, saveDelayMs: 1 });
  await cache.load();
  cache.set('A', { status: 'ok' });
  await cache.flush();
  await cache.clear();
  assert.equal(cache.size, 0);
  const parsed = JSON.parse(store.data.get(CACHE_KEY));
  assert.deepEqual(parsed.entries, {});
  await delay(5);
});

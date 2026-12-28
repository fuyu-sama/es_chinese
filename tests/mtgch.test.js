import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MtgchClient,
  MtgchError,
  buildAutocompleteUrl,
  buildSearchQuery,
  buildSearchUrl,
  escapeQueryName,
  parseRetryAfter,
} from '../src/cards/mtgch.js';
import { parseHeaders } from '../src/util.js';

function response(status, body, headers = {}) {
  return {
    status,
    headers: new Map(Object.entries(headers)),
    text: typeof body === 'string' ? body : JSON.stringify(body),
  };
}

test('search URLs use exact terms and the batch v2 endpoint', () => {
  const query = buildSearchQuery(['Lightning Bolt', 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki']);
  assert.equal(query, '!"Lightning Bolt" OR !"Fable of the Mirror-Breaker // Reflection of Kiki-Jiki"');
  const url = new URL(buildSearchUrl(['Lightning Bolt']));
  assert.equal(url.origin + url.pathname, 'https://mtgch.com/api/v2/result');
  assert.equal(url.searchParams.get('q'), '!"Lightning Bolt"');
  assert.equal(url.searchParams.get('view'), '0');
  assert.equal(url.searchParams.get('unique'), 'oracle_id');
  assert.equal(url.searchParams.get('page_size'), '100');
});

test('quotes and backslashes in a name are escaped', () => {
  assert.equal(escapeQueryName('A "quoted" \\ name'), 'A \\"quoted\\" \\\\ name');
  assert.equal(parseRetryAfter('3'), 3000);
  assert.equal(parseRetryAfter('', 1000), 0);
  assert.equal(parseRetryAfter('Thu, 01 Jan 1970 00:00:10 GMT', 1000), 9000);
});

test('parseHeaders is case-insensitive and ignores malformed lines', () => {
  const headers = parseHeaders('Retry-After: 7\r\nContent-Type: application/json\r\nbroken');
  assert.equal(headers.get('retry-after'), '7');
  assert.equal(headers.get('content-type'), 'application/json');
  assert.equal(headers.size, 2);
});

test('search parses items and sends no credentials', async () => {
  let captured;
  const client = new MtgchClient({
    minIntervalMs: 0,
    maxAttempts: 1,
    transport: async (options) => {
      captured = options;
      return response(200, { items: [{ name: 'Lightning Bolt' }] });
    },
  });
  const items = await client.search(['Lightning Bolt']);
  assert.deepEqual(items, [{ name: 'Lightning Bolt' }]);
  assert.equal(captured.method, 'GET');
  assert.equal(captured.headers.Accept, 'application/json');
  assert.equal(captured.headers.Cookie, undefined);
  assert.equal(captured.headers.Authorization, undefined);
});

test('malformed responses are not retried', async () => {
  let calls = 0;
  const client = new MtgchClient({
    minIntervalMs: 0,
    backoffMs: 0,
    transport: async () => {
      calls += 1;
      return response(200, '<html>not json</html>');
    },
  });
  await assert.rejects(client.search(['A']), (error) => {
    assert.equal(error instanceof MtgchError, true);
    assert.equal(error.code, 'invalid_response');
    return true;
  });
  assert.equal(calls, 1);
});

test('a short Retry-After is honored and retried', async () => {
  let now = 10_000;
  let calls = 0;
  const waits = [];
  const client = new MtgchClient({
    minIntervalMs: 0,
    now: () => now,
    wait: async (milliseconds) => {
      waits.push(milliseconds);
      now += milliseconds;
    },
    transport: async () => {
      calls += 1;
      if (calls === 1) return response(429, { detail: 'slow down' }, { 'Retry-After': '2' });
      return response(200, { items: [] });
    },
  });
  assert.deepEqual(await client.search(['A']), []);
  assert.equal(calls, 2);
  assert.equal(waits.some((value) => value === 2000), true);
  assert.equal(now, 12_000);
});

test('a long Retry-After pauses future requests instead of hanging this one', async () => {
  let now = 10_000;
  let calls = 0;
  const client = new MtgchClient({
    minIntervalMs: 0,
    now: () => now,
    transport: async () => {
      calls += 1;
      return response(429, {}, { 'Retry-After': '60' });
    },
  });
  await assert.rejects(client.search(['A']), (error) => {
    assert.equal(error.code, 'rate_limited');
    assert.equal(error.retryAfterMs, 60_000);
    return true;
  });
  assert.equal(calls, 1);
  assert.equal(client.status.paused, true);
  assert.equal(client.status.pauseUntil, 70_000);
});

test('server and transport failures retry with backoff and then report failure', async () => {
  let now = 1_000;
  let calls = 0;
  const waits = [];
  const client = new MtgchClient({
    now: () => now,
    minIntervalMs: 0,
    backoffMs: 100,
    cooldownMs: 500,
    maxAttempts: 3,
    wait: async (milliseconds) => {
      waits.push(milliseconds);
      now += milliseconds;
    },
    transport: async () => {
      calls += 1;
      if (calls < 3) throw new Error('offline');
      return response(200, { items: [{ name: 'A' }] });
    },
  });
  assert.equal((await client.search(['A'])).length, 1);
  assert.equal(calls, 3);
  assert.equal(waits.some((value) => value === 100), true);
  assert.equal(waits.some((value) => value === 200), true);
});

test('a persistent transport failure stops after maxAttempts and enters cooldown', async () => {
  let now = 1_000;
  let calls = 0;
  const client = new MtgchClient({
    now: () => now,
    minIntervalMs: 0,
    backoffMs: 10,
    cooldownMs: 500,
    maxAttempts: 2,
    wait: async (milliseconds) => {
      now += milliseconds;
    },
    transport: async () => {
      calls += 1;
      throw new Error('offline');
    },
  });
  await assert.rejects(client.search(['A']), (error) => error.code === 'network');
  assert.equal(calls, 2);
  assert.equal(client.status.paused, true);
});

test('a non-retryable HTTP error includes its status for catalog splitting', async () => {
  const client = new MtgchClient({
    minIntervalMs: 0,
    transport: async () => response(400, { detail: 'bad query' }),
  });
  await assert.rejects(client.search(['A', 'B']), (error) => {
    assert.equal(error.status, 400);
    assert.equal(error.code, 'http');
    return true;
  });
});

test('autocomplete URLs use the compact name view and clamp the page size', () => {
  const url = new URL(buildAutocompleteUrl('  闪电  击  ', { limit: 500 }));
  assert.equal(url.origin + url.pathname, 'https://mtgch.com/api/v2/autocomplete');
  assert.equal(url.searchParams.get('q'), '闪电 击');
  assert.equal(url.searchParams.get('view'), 'name');
  assert.equal(url.searchParams.get('page_size'), '50');
  assert.equal(new URL(buildAutocompleteUrl('边哥', { limit: 0 })).searchParams.get('page_size'), '1');
  assert.throws(() => buildAutocompleteUrl('   '), /至少需要一个牌名或别称片段/);
});

test('autocomplete parses translated names and skips malformed items', async () => {
  let captured;
  const client = new MtgchClient({
    minIntervalMs: 0,
    maxAttempts: 1,
    transport: async (options) => {
      captured = options;
      return response(200, {
        count: 4,
        items: [
          { name: 'Lightning Bolt', translated_name: ' 闪电击 ' },
          { name: '' },
          null,
          { name: 'Griselbrand' },
        ],
      });
    },
  });
  const result = await client.autocomplete('闪电击');
  assert.equal(new URL(captured.url).searchParams.get('view'), 'name');
  assert.deepEqual(result, {
    count: 4,
    items: [
      { name: 'Lightning Bolt', translatedName: '闪电击' },
      { name: 'Griselbrand', translatedName: '' },
    ],
  });
});

test('autocomplete rejects a response without an items array', async () => {
  const client = new MtgchClient({
    minIntervalMs: 0,
    maxAttempts: 1,
    transport: async () => response(200, { count: 0 }),
  });
  await assert.rejects(client.autocomplete('闪电击'), (error) => {
    assert.equal(error.code, 'invalid_response');
    return true;
  });
});

test('concurrent lookups share one paced request lane and interactive suggestions go first', async () => {
  let now = 0;
  let active = 0;
  let maxActive = 0;
  const sent = [];
  const waits = [];
  const client = new MtgchClient({
    now: () => now,
    minIntervalMs: 100,
    maxAttempts: 1,
    wait: async (milliseconds) => {
      waits.push(milliseconds);
      now += milliseconds;
    },
    transport: async (options) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      sent.push(new URL(options.url).pathname);
      await Promise.resolve();
      active -= 1;
      if (options.url.includes('/autocomplete')) {
        return response(200, { count: 1, items: [{ name: 'Lightning Bolt', translated_name: '闪电击' }] });
      }
      return response(200, { items: [{ name: 'A' }] });
    },
  });
  const first = client.search(['A']);
  const second = client.search(['B']);
  const suggestion = client.autocomplete('闪电击');
  await Promise.all([first, second, suggestion]);
  assert.deepEqual(sent, [
    '/api/v2/result',
    '/api/v2/autocomplete',
    '/api/v2/result',
  ]);
  assert.equal(waits.length, 2);
  assert.deepEqual(waits, [100, 100]);
  assert.equal(maxActive, 1);
});

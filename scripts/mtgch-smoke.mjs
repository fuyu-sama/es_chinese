#!/usr/bin/env node
/**
 * Optional live contract check for the mtgch v2 adapter. This is not part of
 * `npm test` because it uses the network and one unit of the API rate limit.
 */
import assert from 'node:assert/strict';
import { MtgchClient } from '../src/cards/mtgch.js';
import {
  buildRecords,
  resolutionToValue,
  resolveName,
  translatedLabel,
} from '../src/cards/records.js';

const transport = async (options) => {
  const response = await fetch(options.url, {
    headers: options.headers,
    signal: AbortSignal.timeout(options.timeout),
  });
  return {
    status: response.status,
    headers: new Map(response.headers),
    text: await response.text(),
  };
};

const client = new MtgchClient({ transport, minIntervalMs: 1100 });
const names = [
  'Ancestral Katana',
  'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki',
  'Reflection of Kiki-Jiki',
  'Lightning Bolt',
];
const raw = await client.search(names);
const records = buildRecords(raw);

const checks = [
  ['Ancestral Katana', '祖传长刀'],
  ['Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', '破镜奇谭 // 奇奇几奇映影'],
  ['Reflection of Kiki-Jiki', '奇奇几奇映影'],
  ['Lightning Bolt', '闪电击'],
];

for (const [name, expected] of checks) {
  const value = resolutionToValue(resolveName(records, name));
  assert.equal(value.status, 'ok', `${name} 应解析成功`);
  assert.equal(translatedLabel(value), expected, `${name} 的中文名不符`);
}

const chinese = await client.autocomplete('闪电击');
assert.ok(
  chinese.items.some((item) => item.name === 'Lightning Bolt' && item.translatedName === '闪电击'),
  '中文名候选应包含 Lightning Bolt / 闪电击',
);
const alias = await client.autocomplete('边哥');
assert.ok(
  alias.items.some((item) => item.name === 'Griselbrand'),
  '别称候选应包含 Griselbrand',
);

console.log(
  `mtgch smoke test passed: ${raw.length} raw records, ${records.length} deduplicated records, `
  + `${chinese.items.length} Chinese-name and ${alias.items.length} alias suggestions.`,
);

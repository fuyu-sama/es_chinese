import { JSDOM } from 'jsdom';
import { normalizeName } from '../src/util.js';

export function makeDom(body = '') {
  return new JSDOM(`<!doctype html><html><head></head><body>${body}</body></html>`, {
    url: 'https://endstep.cc/',
  });
}

export function delay(milliseconds = 0) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function settle(rounds = 4) {
  for (let index = 0; index < rounds; index += 1) {
    await Promise.resolve();
  }
  await delay(0);
}

export function createMemoryStore() {
  const data = new Map();
  return {
    data,
    async get(key, fallback) {
      return data.has(key) ? data.get(key) : fallback;
    },
    async set(key, value) {
      data.set(key, value);
    },
  };
}

export function createCatalog(values = {}, { onLookup } = {}) {
  const calls = [];
  return {
    calls,
    async lookup(name) {
      calls.push(name);
      if (onLookup) await onLookup(name);
      const value = values[normalizeName(name)];
      if (typeof value === 'function') return value(name);
      if (value instanceof Promise) return value;
      return value ?? { status: 'missing' };
    },
  };
}

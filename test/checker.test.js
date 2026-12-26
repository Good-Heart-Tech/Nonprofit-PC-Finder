// Runs the whole nightly check on TechSoup items, which need no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'pc-finder-'));
const { checkAll } = await import('../lib/checker.js');
const { getState } = await import('../lib/store.js');

test('the full check finishes and keeps the last good price when none can be read', async () => {
  const catalog = {
    slots: { s: { label: 'S' } },
    products: ['a', 'b'].map((id) => ({ id, name: id, slot: 's', source: 'techsoup', url: `https://www.techsoup.org/${id}` })),
  };
  getState().status.a = { state: 'unverified', url: catalog.products[0].url, price_usd: 500, price_at: '2026-12-01T10:00:00Z' };
  getState().status.b = { state: 'unverified', url: 'https://www.techsoup.org/old', price_usd: 700, price_at: '2026-12-01T10:00:00Z' };
  await checkAll(catalog);
  assert.ok(getState().lastRun);
  assert.equal(getState().status.a.price_usd, 500);
  assert.equal(getState().status.a.price_at, '2026-12-01T10:00:00Z');
  assert.equal(getState().status.b.price_usd, undefined); // price was for an old link
});

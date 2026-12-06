import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slotFor, cleanAnswers, recommend } from '../lib/recommend.js';
import { validateCatalog, loadCatalog } from '../lib/catalog.js';

test('defaults give the standard Windows laptop', () => {
  assert.equal(slotFor(cleanAnswers({})), 'win-laptop-mid');
});

test('heavy work ignores budget', () => {
  assert.equal(slotFor(cleanAnswers({ use: 'heavy', b: 'budget' })), 'win-laptop-heavy');
});

test('mac answers map to mac slots', () => {
  assert.equal(slotFor(cleanAnswers({ os: 'mac' })), 'mac-laptop-office');
  assert.equal(slotFor(cleanAnswers({ os: 'mac', t: 'desktop' })), 'mac-desktop');
});

test('junk answers fall back to defaults', () => {
  assert.deepEqual(cleanAnswers({ t: 'tablet', os: 'linux' }), cleanAnswers({}));
});

test('hidden products are skipped and fallback slots used', () => {
  const catalog = {
    slots: { a: { label: 'A', platform: 'windows', fallback: 'b' }, b: { label: 'B', platform: 'windows' } },
    products: [{ id: 'x', slot: 'a', rank: 1 }, { id: 'y', slot: 'b', rank: 1 }],
  };
  const r = recommend({ ...catalog, slots: { ...catalog.slots, 'win-laptop-mid': { label: 'M', platform: 'windows', fallback: 'a' } } }, {}, { x: { state: 'hidden' } });
  assert.equal(r.top.id, 'y');
  assert.equal(r.usedFallback, true);
});

test('validator rejects Windows Home and low RAM', () => {
  const errors = validateCatalog({
    slots: { s: { label: 'S', platform: 'windows' } },
    products: [{ id: 'bad', slot: 's', source: 'amazon', url: 'https://www.amazon.com/dp/X', os: 'Windows 11 Home', ram_gb: 8, storage_gb: 256, reviewed_on: '2026-12-06' }],
  });
  assert.ok(errors.some((e) => e.includes('Windows 11 Pro')));
  assert.ok(errors.some((e) => e.includes('ram_gb')));
  assert.ok(errors.some((e) => e.includes('storage_gb')));
});

test('validator blocks big-box stores', () => {
  const errors = validateCatalog({
    slots: { s: { label: 'S', platform: 'windows' } },
    products: [{ id: 'c', slot: 's', source: 'dell', url: 'https://www.costco.com/x', os: 'Windows 11 Pro', ram_gb: 16, storage_gb: 512, reviewed_on: '2026-12-06' }],
  });
  assert.ok(errors.some((e) => e.includes('costco')));
});

test('the real catalog is valid', () => {
  assert.deepEqual(loadCatalog().errors, []);
});

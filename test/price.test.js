import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPrice, priceLooksRight, currentPrice } from '../lib/price.js';
import { recommend } from '../lib/recommend.js';

const refurb = (sku) => ({ url: `https://www.dellrefurbished.com/item/${sku}/x/1.html`, ram_gb: 16, storage_gb: 512 });
const item = (sku, price, ram, disk, ok = true) => ({ sku, store_price: price, spec_memory: ram, spec_hdd: disk, can_be_purchased: ok, note: 'a } in "text"' });
const page = `<script>"price": "459.000"; mpd[7] = ${JSON.stringify({ parent_data: {
  1: item('pc-1', '$459.00', '8 GB (1x 8GB)', '256 GB (1x 256 GB SSD)'),
  2: item('pc-2', '$1,079.00', '16 GB (1x 16GB)', '512 GB (1x 512 GB SSD)'),
  3: item('pc-3', '$999.00', '16 GB (2x 8GB)', '1.0 TB (1x 1 TB SSD)'),
  4: item('pc-4', '$899.00', '16 GB (1x 16GB)', '512 GB (1x 512 GB SSD)', false),
} })}; </script>`;

test('Dell Refurbished: reads the price of our version, not the first one', () => {
  assert.equal(readPrice(refurb('pc-2'), page).price, 1079);
  assert.equal(readPrice(refurb('pc-3'), page).price, 999);
});

test('Dell Refurbished: sold out, missing, or weaker versions count as gone', () => {
  for (const sku of ['pc-1', 'pc-4', 'pc-9']) assert.equal(readPrice(refurb(sku), page).gone, true);
  assert.equal(readPrice(refurb('pc-2'), '<html></html>').gone, undefined);
});

test('Dell: ignores the price when Dell shows another version', () => {
  const p = { url: 'https://www.dell.com/en-us/shop/laptop-computers/spd/model/abc_1' };
  const html = (code) => `{"url":"https://www.dell.com/en-us/shop/laptop-computers/spd/model/${code}","price":1305}`;
  assert.equal(readPrice(p, html('abc_1')).price, 1305);
  assert.equal(readPrice(p, html('abc_2')).price, null);
});

test('Amazon: reads the item price, not other dollar amounts', () => {
  const p = { url: 'https://www.amazon.com/dp/X' };
  assert.equal(readPrice(p, 'credit up to $5,000 {"priceAmount":298.99}').price, 299);
  assert.equal(readPrice(p, 'credit up to $5,000').price, null);
});

test('odd prices are rejected and a price for an old link is not used', () => {
  assert.equal(priceLooksRight(124, 418), false);
  assert.equal(priceLooksRight(879, 699), true);
  const p = { url: 'new', approx_price_usd: 500, reviewed_on: '2026-12-26' };
  assert.equal(currentPrice(p, { url: 'old', price_usd: 900 }).price, 500);
  assert.equal(currentPrice(p, { url: 'new', price_usd: 520 }).price, 520);
});

test('over-budget picks drop out while others fit, and TechSoup stays last', () => {
  const catalog = {
    slots: { 'win-laptop-mid': { label: 'M', platform: 'windows', max_price_usd: 1000 } },
    techsoup_links: { laptop: { name: 'Laptops' }, desktop: {}, heavy: { name: '32 GB' }, dell: {} },
    products: ['a', 'b'].map((id, i) => ({ id, url: id, slot: 'win-laptop-mid', rank: i + 1, source: 'dell', approx_price_usd: 900 })),
  };
  const up = (id) => ({ url: id, price_usd: 1100 });
  assert.equal(recommend(catalog, {}, { a: up('a') }).top.id, 'b');
  assert.equal(recommend(catalog, {}, { a: up('a'), b: up('b') }).top.approx_price_usd, 1100);
  assert.equal(recommend(catalog, {}).techsoup.pick, null);
  assert.equal(recommend(catalog, {}).techsoup.list.href, '/go/techsoup-laptop');
  assert.equal(recommend(catalog, { use: 'heavy' }).techsoup.list.name, '32 GB');
  assert.equal(recommend(catalog, { os: 'mac' }).techsoup, null);
  catalog.products.push({ id: 'ts', url: 'ts', slot: 'win-laptop-mid', rank: 1, source: 'techsoup' });
  const r = recommend(catalog, {});
  assert.equal(r.techsoup.pick.id, 'ts');
  assert.ok(![r.top, ...r.backups].some((p) => p.id === 'ts'));
});

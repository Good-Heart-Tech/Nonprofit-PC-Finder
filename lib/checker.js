// Nightly link checker. For each catalog product it fetches the page and decides:
//   ok          page loads, looks in stock
//   warn        loads, but specs or price not found, or the price is over budget
//   unverified  the store blocked our check (common for Amazon/Dell); still shown
//   hidden      gone (404/410), out of stock (per the store's own data), or
//               redirected away; hidden after
//               2 bad checks in a row so one flaky night does not hide a pick
import { getState, save } from './store.js';
import { notify } from './notify.js';
import { readPrice, priceLooksRight } from './price.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const BLOCKED = [/captcha/i, /robot check/i, /access denied/i, /are you a human/i];
const HIDE_AFTER = 2;

export async function checkOne(p) {
  const result = { checked_at: new Date().toISOString(), url: p.url, http: null, problems: [] };
  // TechSoup blocks automatic checks, so a volunteer looks at those by hand.
  if (p.source === 'techsoup') { result.kind = 'unverified'; result.problems.push('TechSoup blocks checks; review by hand'); return result; }
  let res, body = '';
  try {
    if (p.source === 'ctl') return await checkShopify(p, result);
    res = await fetch(p.url, {
      redirect: 'follow',
      headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9', accept: 'text/html' },
      signal: AbortSignal.timeout(20000),
    });
    result.http = res.status;
    body = (await res.text()).slice(0, 1_500_000);
  } catch (err) {
    result.kind = 'unverified';
    result.problems.push(`fetch failed: ${err.cause?.code || err.name}`);
    return result;
  }

  if ([404, 410].includes(res.status)) { result.kind = 'bad'; result.problems.push(`page gone (${res.status})`); return result; }
  if ([401, 403, 429, 503].includes(res.status) || BLOCKED.some((r) => r.test(body.slice(0, 20000)))) {
    result.kind = 'unverified';
    result.problems.push(`store blocked the check (${res.status})`);
    return result;
  }
  if (!res.ok) { result.kind = 'bad'; result.problems.push(`HTTP ${res.status}`); return result; }

  // Redirected to a home or category page usually means the product is gone.
  const finalPath = new URL(res.url).pathname.replace(/\/+$/, '');
  const origPath = new URL(p.url).pathname.replace(/\/+$/, '');
  if (finalPath !== origPath && finalPath.split('/').filter(Boolean).length <= 1) {
    result.kind = 'bad';
    result.problems.push(`redirected to ${res.url}`);
    return result;
  }

  const text = body.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');

  // Stock: trust the store's structured data (schema.org "availability"), which
  // Dell, Dell Refurbished, and Apple all publish. Page text is full of menu
  // words like "Out of Stock" and "Sold Out", so we never guess from it.
  const stock = schemaStock(body);
  if (stock === 'out') { result.kind = 'bad'; result.problems.push('store says out of stock'); return result; }

  // Spec hints. Many store pages render specs with JavaScript, so a miss is
  // only a warning for a volunteer to look at, never a reason to hide.
  if (p.os === 'Windows 11 Pro' && !/windows\s*11\s*pro/i.test(text)) result.problems.push('"Windows 11 Pro" not found on page');
  if (!new RegExp(`\\b${p.ram_gb}\\s*GB`, 'i').test(text)) result.problems.push(`${p.ram_gb} GB not found on page`);

  const found = readPrice(p, body);
  if (found.gone) { result.kind = 'bad'; result.problems.push(found.problem); return result; }
  if (found.problem) result.problems.push(found.problem);
  savePrice(p, found.price, result);
  result.kind = result.problems.length ? 'warn' : 'ok';
  return result;
}

// First schema.org availability on the page belongs to the main product.
function schemaStock(html) {
  const m = html.match(/"availability"\s*:\s*"(?:https?:\/\/schema\.org\/)?(\w+)"/i);
  if (!m) return 'unknown';
  return /^(OutOfStock|SoldOut|Discontinued)$/i.test(m[1]) ? 'out' : /^(InStock|LimitedAvailability|InStoreOnly|OnlineOnly|PreOrder|PreSale|BackOrder)$/i.test(m[1]) ? 'in' : 'unknown';
}

// price_usd is what shoppers see. A price less than half or more than double the
// catalog price is probably a misread, so keep the catalog price and flag it.
function savePrice(p, price, result) {
  if (!price) return;
  if (priceLooksRight(price, p.approx_price_usd)) { result.price_usd = price; result.price_at = result.checked_at; }
  else result.problems.push(`price looks wrong: $${price} (catalog says about $${p.approx_price_usd})`);
}

// CTL Reuse Store runs on Shopify, which offers a small JSON view of each
// product. It is lighter than the page and says plainly if it is available.
async function checkShopify(p, result) {
  const res = await fetch(p.url.replace(/\/?(\?.*)?$/, '.js'), { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  result.http = res.status;
  if (res.status === 404) { result.kind = 'bad'; result.problems.push('page gone (404)'); return result; }
  if (!res.ok) { result.kind = 'unverified'; result.problems.push(`store blocked the check (${res.status})`); return result; }
  const data = await res.json();
  if (!data.available) { result.kind = 'bad'; result.problems.push('store says sold out'); return result; }
  savePrice(p, Math.round((data.price || 0) / 100), result);
  result.kind = result.problems.length ? 'warn' : 'ok';
  return result;
}

export async function checkAll(catalog) {
  const st = getState();
  const changes = [];
  for (const p of catalog.products || []) {
    const prev = st.status[p.id] || { fails: 0 };
    const r = await checkOne(p);
    // Could not read a price tonight: keep the last good one, with its own date.
    if (!r.price_usd && prev.url === p.url && prev.price_usd) Object.assign(r, { price_usd: prev.price_usd, price_at: prev.price_at });
    const max = catalog.slots[p.slot]?.max_price_usd;
    if (max && r.price_usd > max) {
      r.problems.push(`now $${r.price_usd}, over the $${max} budget`);
      if (r.kind === 'ok') r.kind = 'warn';
    }
    const fails = r.kind === 'bad' ? (prev.fails || 0) + 1 : 0;
    const state = r.kind === 'bad' ? (fails >= HIDE_AFTER ? 'hidden' : 'warn') : r.kind;
    if (state !== prev.state && prev.state) changes.push(`${p.name} (${p.slot}): ${prev.state} -> ${state}. ${r.problems.join('; ')}`);
    st.status[p.id] = { ...r, state, fails };
    await new Promise((ok) => setTimeout(ok, 1500)); // be polite to stores
  }
  st.lastRun = new Date().toISOString();
  save();

  // Slots with nothing left to show are urgent.
  const empty = Object.keys(catalog.slots).filter(
    (id) => !(catalog.products || []).some((p) => p.slot === id && p.source !== 'techsoup' && st.status[p.id]?.state !== 'hidden'),
  );
  if (changes.length || empty.length) {
    await notify('PC Finder link check', [
      ...changes,
      ...empty.map((id) => `EMPTY SLOT: ${id} has no visible products. Shoppers only see the filter links.`),
    ]);
  }
  return { checked: (catalog.products || []).length, changes, empty };
}

// Reads the price of the exact version we list from a store page.
// Returns { price, problem, gone }:
//   price    whole dollars, or null when we could not read it
//   problem  a short note for /admin
//   gone     true when the store no longer sells that version

export function readPrice(p, html) {
  const host = new URL(p.url).hostname;
  if (host.endsWith('dellrefurbished.com')) return dellRefurbished(p, html);
  if (host.endsWith('amazon.com')) return found(html.match(/id="twister-plus-price-data-price"\s+value="([\d.]+)"/) || html.match(/"priceAmount":([\d.]+)/));
  if (host.endsWith('dell.com')) {
    // Dell quietly swaps a retired version for another one at the same address.
    const code = p.url.split('/').pop();
    const shown = html.match(/"url"\s*:\s*"https:\/\/www\.dell\.com\/[^"]*\/spd\/[^"/]+\/([^"/?]+)"/)?.[1];
    if (shown && shown !== code) return { price: null, problem: `Dell now shows a different version (${shown})` };
  }
  return found(html.match(/"price"\s*:\s*"?(\d+(?:\.\d+)?)/));
}

function found(match) {
  const price = Math.round(Number(match?.[1] || 0));
  return price ? { price } : { price: null, problem: 'price not found on page' };
}

// One Dell Refurbished page sells many versions. The page carries a list of
// them ("parent_data") with the specs, price, and stock of each item number.
function dellRefurbished(p, html) {
  const start = html.search(/mpd\[\d+\]\s*=\s*\{/);
  let items;
  try { items = Object.values(JSON.parse(jsonAt(html, html.indexOf('{', start))).parent_data); } catch { /* handled below */ }
  if (start < 0 || !items) return { price: null, problem: 'price not found on page' };
  const sku = new URL(p.url).pathname.split('/')[2];
  const item = items.find((i) => i.sku === sku);
  if (!item || !item.can_be_purchased) return { price: null, gone: true, problem: 'this version is sold out' };
  const ram = parseInt(item.spec_memory, 10);
  const size = parseFloat(item.spec_hdd) * (/^[\d.]+\s*TB/i.test(item.spec_hdd) ? 1024 : 1);
  if (ram < p.ram_gb || size < p.storage_gb) return { price: null, gone: true, problem: `this version is now ${item.spec_memory}, ${item.spec_hdd}` };
  return found([null, String(item.store_price).replace(/[$,]/g, '')]);
}

// The JSON object that starts at html[start], found by matching its braces.
function jsonAt(html, start) {
  let depth = 0;
  let inText = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inText) {
      if (c === '\\') i++;
      else if (c === '"') inText = false;
    } else if (c === '"') inText = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  return '';
}

export function priceLooksRight(price, expected) {
  return !expected || (price >= expected / 2 && price <= expected * 2);
}

// The price to show: the last reading if it is for this exact link, else the catalog's.
export function currentPrice(p, s = {}) {
  return s.price_usd && s.url === p.url
    ? { price: s.price_usd, checked: s.price_at }
    : { price: p.approx_price_usd, checked: p.reviewed_on };
}

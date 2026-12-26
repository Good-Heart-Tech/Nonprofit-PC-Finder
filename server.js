// Nonprofit PC Finder: one small Node server, no framework.
//   /                  the wizard (public/index.html + app.js)
//   /api/recommend     answers -> picks (JSON)
//   /go/<id>           counts the click, then sends the shopper to the store
//   /admin             link-check status for volunteers (Cloudflare Access sign-in)
//   /healthz           Sliplane health check
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog, reviewDue } from './lib/catalog.js';
import { recommend, SOURCE_LABELS } from './lib/recommend.js';
import { currentPrice } from './lib/price.js';
import { getState, bump } from './lib/store.js';
import { checkAll } from './lib/checker.js';

const PORT = Number(process.env.PORT || 3000);
const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
const AMAZON_TAG = (process.env.AMAZON_ASSOCIATE_TAG || '').trim();
const CHECK_HOUR = Number(process.env.CHECK_HOUR ?? 3); // America/Denver
const GIT_SHA = process.env.GIT_SHA || 'dev';

const catalog = loadCatalog();
if (catalog.errors.length) {
  console.error('Catalog problems:\n' + catalog.errors.join('\n'));
  process.exit(1);
}
const productsById = new Map(catalog.products.map((p) => [p.id, p]));
const shopLinks = (catalog.shop_links || []).map((s, i) => ({ ...s, id: `shop-${i}` }));
catalog.shop_links = shopLinks.map((s) => ({ ...s, href: `/go/${s.id}` }));

// Cloudflare and browsers keep app.js and the css for hours. Adding a tag made
// from each file's contents (app.js?v=1a2b3c4d) makes them fetch it again when it changes.
const INDEX_HTML = readFileSync(join(PUBLIC, 'index.html'), 'utf8').replace(/"\/([\w-]+\.(?:js|css))"/g, (_, file) => {
  const v = createHash('sha256').update(readFileSync(join(PUBLIC, file))).digest('hex').slice(0, 8);
  return `"/${file}?v=${v}"`;
});

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const SECURITY_HEADERS = {
  'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'self' https://nonprofittools.org https://*.nonprofittools.org",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
};

function send(res, status, body, type = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(status, { 'content-type': type, ...SECURITY_HEADERS, ...extra });
  res.end(body);
}

function withAmazonTag(url) {
  if (!AMAZON_TAG) return url;
  const u = new URL(url);
  if (!u.hostname.endsWith('amazon.com')) return url;
  u.searchParams.set('tag', AMAZON_TAG);
  return u.toString();
}

const server = createServer(async (req, res) => {
  // Bots send addresses like "//?x=1" that URL cannot read. Answer 400 instead of crashing.
  let url;
  try { url = new URL(req.url, 'http://local'); } catch { return send(res, 400, 'Bad address'); }
  const path = url.pathname;
  try {
    if (path === '/healthz') return send(res, 200, JSON.stringify({ ok: true, sha: GIT_SHA, products: catalog.products.length, lastCheck: getState().lastRun }), 'application/json');

    if (path === '/api/recommend') {
      const r = recommend(catalog, Object.fromEntries(url.searchParams), getState().status);
      bump('results', r.slot.id);
      r.amazonDisclosure = Boolean(AMAZON_TAG);
      return send(res, 200, JSON.stringify(r), 'application/json', { 'cache-control': 'no-store' });
    }

    if (path.startsWith('/go/')) {
      const id = path.slice(4);
      const target = productsById.get(id)?.url || shopLinks.find((s) => s.id === id)?.url
        || catalog.techsoup_links?.[id.replace(/^techsoup-/, '')]?.url;
      if (!target) return send(res, 404, 'Not found');
      bump('clicks', id);
      return send(res, 302, '', 'text/plain', { location: withAmazonTag(target), 'cache-control': 'no-store' });
    }

    if (path === '/admin') return send(res, 200, adminPage(), 'text/html; charset=utf-8', { 'cache-control': 'no-store' });

    if (path === '/admin/check' && req.method === 'POST') {
      const last = Date.parse(getState().lastRun || 0);
      if (Date.now() - last < 15 * 60 * 1000 || running) return send(res, 429, 'A check ran in the last 15 minutes. Try again later.');
      runChecks();
      return send(res, 303, '', 'text/plain', { location: '/admin' });
    }

    // Static files from public/
    const file = path === '/' ? 'index.html' : normalize(path).replace(/^([/\\])+/, '');
    if (file.includes('..')) return send(res, 400, 'Bad path');
    if (file === 'index.html') return send(res, 200, INDEX_HTML, TYPES['.html'], { 'cache-control': 'no-cache' });
    const body = await readFile(join(PUBLIC, file));
    return send(res, 200, body, TYPES[extname(file)] || 'application/octet-stream', { 'cache-control': 'public, max-age=3600' });
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'EISDIR') return send(res, 404, 'Not found');
    console.error(err);
    return send(res, 500, 'Something went wrong');
  }
});

// ---- Link checks: nightly at CHECK_HOUR Mountain time, and once soon after a fresh start.
let running = false;
async function runChecks() {
  if (running) return;
  running = true;
  try {
    const r = await checkAll(catalog);
    console.log(`link check done: ${r.checked} checked, ${r.changes.length} changes, ${r.empty.length} empty slots`);
  } catch (err) {
    console.error('link check failed:', err);
  } finally {
    running = false;
  }
}
function mountainNow() {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', hour: 'numeric', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  return { hour: Number(get('hour')), day: `${get('year')}-${get('month')}-${get('day')}` };
}
let lastRunDay = null;
setInterval(() => {
  const { hour, day } = mountainNow();
  if (hour === CHECK_HOUR && lastRunDay !== day) { lastRunDay = day; runChecks(); }
}, 10 * 60 * 1000).unref();
// Check soon after start when any product or link is new to us.
const unchecked = catalog.products.some((p) => getState().status[p.id]?.url !== p.url);
if (unchecked && process.env.CHECK_ON_START !== 'false') setTimeout(runChecks, 60 * 1000).unref();

// ---- Admin page (read-only, no secrets on it)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function adminPage() {
  const st = getState();
  const rows = catalog.products.map((p) => {
    const s = st.status[p.id] || {};
    const { price } = currentPrice(p, s);
    const due = reviewDue(p) ? '<b>review due</b>' : esc(p.reviewed_on);
    return `<tr class="st-${esc(s.state || 'unchecked')}"><td>${esc(p.slot)}</td><td>${esc(p.rank)}</td><td><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.name)}</a></td><td>${esc(SOURCE_LABELS[p.source])}</td><td>$${esc(price)}${s.price_usd ? '' : ' (catalog)'}</td><td>${esc(s.state || 'unchecked')}</td><td>${esc((s.problems || []).join('; '))}</td><td>${esc(s.checked_at?.slice(0, 16).replace('T', ' '))}</td><td>${due}</td><td>${st.clicks[p.id] || 0}</td></tr>`;
  }).join('');
  const results = Object.entries(st.results).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)}: ${v}`).join(' &middot; ');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PC Finder admin</title><link rel="stylesheet" href="/ght-variables.css"><link rel="stylesheet" href="/styles.css"></head>
<body class="admin"><main><h1>PC Finder: link status</h1>
<p>Last check: ${esc(st.lastRun || 'never')} (nightly at ${CHECK_HOUR}:00 Mountain). Build ${esc(GIT_SHA.slice(0, 7))}. To change products, edit <code>catalog/products.yaml</code> in GitHub.</p>
<form method="post" action="/admin/check"><button class="btn" type="submit">Check all links now</button></form>
<p>Results shown by slot: ${results || 'none yet'}</p>
<div class="table-wrap"><table><thead><tr><th>Slot</th><th>Rank</th><th>Product</th><th>Source</th><th>Price</th><th>State</th><th>Problems</th><th>Checked (UTC)</th><th>Reviewed</th><th>Clicks</th></tr></thead><tbody>${rows}</tbody></table></div>
</main></body></html>`;
}

server.listen(PORT, () => console.log(`PC Finder on :${PORT} (${catalog.products.length} products, Amazon tag ${AMAZON_TAG ? 'on' : 'off'})`));

// Turns wizard answers into a slot, then picks the products to show.
// Answers come from the URL: t (laptop|desktop), os (win|mac),
// use (office|heavy), b (budget|mid|high), q (1|few|many).

export const DEFAULTS = { t: 'laptop', os: 'win', use: 'office', b: 'mid', q: '1' };
const ALLOWED = {
  t: ['laptop', 'desktop'],
  os: ['win', 'mac'],
  use: ['office', 'heavy'],
  b: ['budget', 'mid', 'high'],
  q: ['1', 'few', 'many'],
};

export function cleanAnswers(input = {}) {
  const a = {};
  for (const [k, allowed] of Object.entries(ALLOWED)) {
    a[k] = allowed.includes(input[k]) ? input[k] : DEFAULTS[k];
  }
  return a;
}

export function slotFor(a) {
  if (a.os === 'mac') {
    if (a.t === 'desktop') return 'mac-desktop';
    return a.use === 'heavy' ? 'mac-laptop-heavy' : 'mac-laptop-office';
  }
  const tier = a.use === 'heavy' ? 'heavy' : a.b;
  return `win-${a.t}-${tier}`;
}

// status: map of product id -> { state: 'ok'|'warn'|'unverified'|'hidden', ... }
export function recommend(catalog, input, status = {}) {
  const answers = cleanAnswers(input);
  const wanted = slotFor(answers);

  // Walk the fallback chain until a slot has at least one visible product.
  let slotId = wanted;
  const seen = new Set();
  let picks = [];
  while (slotId && !seen.has(slotId)) {
    seen.add(slotId);
    picks = (catalog.products || [])
      .filter((p) => p.slot === slotId && status[p.id]?.state !== 'hidden')
      .sort((x, y) => (x.rank ?? 99) - (y.rank ?? 99));
    if (picks.length) break;
    slotId = catalog.slots[slotId]?.fallback;
  }

  const slot = catalog.slots[slotId] || catalog.slots[wanted];
  const kind = `${answers.os === 'mac' ? 'mac' : 'windows'}-${answers.t}`;
  return {
    answers,
    slot: { id: slotId || wanted, ...slot },
    usedFallback: slotId !== wanted,
    top: picks[0] ? toCard(picks[0], status) : null,
    backups: picks.slice(1, 3).map((p) => toCard(p, status)),
    shopLinks: (catalog.shop_links || []).filter((s) => s.for === kind || s.for === 'any'),
    bulk: answers.q === 'many',
  };
}

function toCard(p, status) {
  const s = status[p.id] || {};
  return {
    id: p.id,
    name: p.name,
    source: p.source,
    sourceLabel: SOURCE_LABELS[p.source] || p.source,
    condition: p.condition,
    os: p.os,
    cpu: p.cpu,
    ram_gb: p.ram_gb,
    storage_gb: p.storage_gb,
    screen: p.screen,
    approx_price_usd: p.approx_price_usd,
    notes: p.notes,
    checked_at: s.checked_at || null,
    state: s.state || 'unchecked',
    href: `/go/${p.id}`,
  };
}

export const SOURCE_LABELS = {
  techsoup: 'TechSoup',
  dell: 'Dell',
  hp: 'HP',
  lenovo: 'Lenovo',
  ctl: 'CTL Reuse Store',
  amazon: 'Amazon',
  apple: 'Apple',
  microsoft: 'Microsoft',
};

// Loads catalog/products.yaml and checks every entry against the
// Nonprofit Tech Navigator spec floor. Used by the server and by CI.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

export const CATALOG_PATH = fileURLToPath(new URL('../catalog/products.yaml', import.meta.url));

// The spec floor. Change these only when the Navigator page changes:
// https://learn.goodhearttech.org/tech-recommendations/hardware/computers-and-servers
export const FLOOR = {
  windows: { os: 'Windows 11 Pro', ram_gb: 16, storage_gb: 512 },
  mac: { ram_gb: 16, storage_gb: 512 },
};

export const SOURCES = ['techsoup', 'dell', 'hp', 'lenovo', 'ctl', 'amazon', 'apple', 'microsoft'];
// Big-box stores we never link to (bloatware, Windows Home).
const BLOCKED_HOSTS = ['walmart.com', 'costco.com', 'bestbuy.com', 'samsclub.com'];

export function loadCatalog(path = CATALOG_PATH) {
  const data = parse(readFileSync(path, 'utf8'));
  const errors = validateCatalog(data);
  return { ...data, errors };
}

export function validateCatalog(data) {
  const errors = [];
  const slotIds = new Set(Object.keys(data.slots || {}));
  const ids = new Set();

  for (const [id, slot] of Object.entries(data.slots || {})) {
    if (!slot.label) errors.push(`slot ${id}: missing label`);
    if (!['windows', 'mac'].includes(slot.platform)) errors.push(`slot ${id}: platform must be windows or mac`);
    if (slot.fallback && !slotIds.has(slot.fallback)) errors.push(`slot ${id}: fallback ${slot.fallback} does not exist`);
  }

  for (const p of data.products || []) {
    const where = `product ${p.id || '(no id)'}`;
    if (!p.id || !/^[a-z0-9-]+$/.test(p.id)) errors.push(`${where}: id must be lowercase letters, numbers, dashes`);
    if (ids.has(p.id)) errors.push(`${where}: duplicate id`);
    ids.add(p.id);
    const slot = data.slots?.[p.slot];
    if (!slot) { errors.push(`${where}: unknown slot ${p.slot}`); continue; }
    if (!SOURCES.includes(p.source)) errors.push(`${where}: source must be one of ${SOURCES.join(', ')}`);
    let host = '';
    try { host = new URL(p.url).hostname; } catch { errors.push(`${where}: bad url`); }
    if (BLOCKED_HOSTS.some((h) => host.endsWith(h))) errors.push(`${where}: we do not link to ${host}`);
    if (p.source === 'amazon' && /[?&]tag=/.test(p.url)) errors.push(`${where}: remove the affiliate tag from the url (the app adds it)`);

    const floor = FLOOR[slot.platform];
    if (slot.platform === 'windows' && p.os !== floor.os) errors.push(`${where}: os must be "${floor.os}"`);
    if (!(p.ram_gb >= floor.ram_gb)) errors.push(`${where}: ram_gb must be at least ${floor.ram_gb}`);
    if (!(p.storage_gb >= floor.storage_gb)) errors.push(`${where}: storage_gb must be at least ${floor.storage_gb}`);
    if (slot.min_ram_gb && !(p.ram_gb >= slot.min_ram_gb)) errors.push(`${where}: slot ${p.slot} needs ram_gb >= ${slot.min_ram_gb}`);
    if (!p.reviewed_on) errors.push(`${where}: missing reviewed_on (YYYY-MM-DD)`);
  }

  // An empty slot shows shoppers a cheaper or pricier group than they asked for.
  for (const id of slotIds) {
    if (!(data.products || []).some((p) => p.slot === id && p.source !== 'techsoup')) errors.push(`slot ${id}: needs at least one product`);
  }

  for (const id of ['laptop', 'desktop', 'heavy', 'dell']) {
    const l = data.techsoup_links?.[id];
    if (!l?.name || !l?.label || !l?.url) errors.push(`techsoup_links ${id}: needs name, label, url`);
  }

  for (const s of data.shop_links || []) {
    if (!s.label || !s.url || !s.for) errors.push(`shop link ${s.label || '?'}: needs label, url, for`);
  }
  return errors;
}

// Entries are due for a human look this many days after reviewed_on.
export const REVIEW_DAYS = 60;
export function reviewDue(p, now = new Date()) {
  const d = new Date(p.reviewed_on);
  return Number.isNaN(d.getTime()) || (now - d) / 86400000 > REVIEW_DAYS;
}

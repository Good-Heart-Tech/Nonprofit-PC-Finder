// CI check: fails if any catalog entry breaks the spec floor or is malformed.
// Run: npm run validate
import { loadCatalog, reviewDue } from '../lib/catalog.js';

const c = loadCatalog();
const due = (c.products || []).filter((p) => reviewDue(p));
for (const p of due) console.warn(`review due: ${p.id} (reviewed_on ${p.reviewed_on})`);
for (const id of Object.keys(c.slots)) {
  const n = c.products.filter((p) => p.slot === id && p.source !== 'techsoup').length;
  if (n < 2) console.warn(`thin slot: ${id} has ${n} product(s); aim for 3`);
}
if (c.errors.length) {
  console.error(c.errors.map((e) => `ERROR ${e}`).join('\n'));
  process.exit(1);
}
console.log(`catalog OK: ${c.products.length} products in ${Object.keys(c.slots).length} slots`);

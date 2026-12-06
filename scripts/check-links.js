// Run the link checker once from your machine and print results.
// Run: npm run check-links   (writes to ./.data/state.json)
process.env.DATA_DIR ||= new URL('../.data', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const { loadCatalog } = await import('../lib/catalog.js');
const { checkOne } = await import('../lib/checker.js');
const c = loadCatalog();
for (const p of c.products) {
  const r = await checkOne(p);
  await new Promise((ok) => setTimeout(ok, 2000));
  console.log(`${r.kind.padEnd(10)} ${String(r.http).padEnd(4)} ${p.id}  ${r.problems.join('; ')}`);
}

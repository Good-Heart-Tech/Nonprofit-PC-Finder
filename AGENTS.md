# Agent guide: Nonprofit PC Finder

- Plain Node 22, no framework, one dependency (`yaml`). Keep it that way.
- Front end: `public/` (vanilla JS, no build). Colors and fonts only from `public/ght-variables.css`. No em dashes in any text.
- CSP blocks inline scripts and inline style attributes; set styles via the DOM or `styles.css`.
- Spec floor lives in `lib/catalog.js` (`FLOOR`). Change it only when the Navigator page changes.
- Products only in `catalog/products.yaml`; run `npm run validate && npm test` before pushing.
- Never add Walmart, Costco, Best Buy, or Sam's Club links. Never put an Amazon `tag=` in the catalog.
- Audience is non-technical nonprofit staff: short sentences, plain words.

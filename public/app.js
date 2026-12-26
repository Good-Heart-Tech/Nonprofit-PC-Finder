// Nonprofit PC Finder wizard. Plain JavaScript, no build step.
// To change a question, edit QUESTIONS below. The first option marked
// recommended is pre-selected, so clicking Next all the way gives our default.

const QUESTIONS = [
  {
    key: 't',
    title: 'Laptop or desktop?',
    options: [
      { value: 'laptop', label: 'Laptop', recommended: true, why: 'Works at the office, at home, and at events.' },
      { value: 'desktop', label: 'Desktop', why: 'Good for a front desk or a shared office computer that never moves.' },
    ],
  },
  {
    key: 'os',
    title: 'Windows or Mac?',
    options: [
      { value: 'win', label: 'Windows', recommended: true, why: 'Works best with Microsoft 365 and is easiest for us to set up, secure, and support.' },
      { value: 'mac', label: 'Mac', why: 'Choose this only if your team already uses Macs.' },
    ],
  },
  {
    key: 'use',
    title: 'What will it mostly be used for?',
    options: [
      { value: 'office', label: 'Everyday office work', recommended: true, why: 'Email, documents, spreadsheets, and video calls. This is most nonprofit staff.' },
      { value: 'heavy', label: 'Heavy work', why: 'Very large spreadsheets, photo or video editing, or design work.' },
    ],
  },
  {
    key: 'b',
    title: 'What is your budget per computer?',
    options: [
      { value: 'mid', label: '$600 to $1,000', recommended: true, why: 'Newer business-grade computers, usually refurbished.' },
      { value: 'budget', label: 'Under $600', why: 'Refurbished business computers. Still a great choice.' },
      { value: 'high', label: 'Over $1,000', why: 'Lighter, faster, longer battery life.' },
    ],
    skipIf: (a) => a.use === 'heavy' || a.os === 'mac',
  },
  {
    key: 'q',
    title: 'How many do you need?',
    options: [
      { value: '1', label: 'Just one', recommended: true },
      { value: 'few', label: '2 to 5' },
      { value: 'many', label: '6 or more', why: 'We will suggest talking with us first about bulk pricing and setup.' },
    ],
  },
];

const app = document.getElementById('app');
const fmtMoney = (n) => (n ? `$${Number(n).toLocaleString('en-US')}` : '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function defaults() {
  const a = {};
  for (const q of QUESTIONS) a[q.key] = (q.options.find((o) => o.recommended) || q.options[0]).value;
  return a;
}
function readUrl() {
  const p = new URLSearchParams(location.search);
  const a = defaults();
  for (const q of QUESTIONS) if (q.options.some((o) => o.value === p.get(q.key))) a[q.key] = p.get(q.key);
  return { answers: a, step: p.has('results') ? 'results' : Math.max(0, Math.min(QUESTIONS.length - 1, Number(p.get('step') || 0))) };
}
function writeUrl(answers, step, push = true) {
  const p = new URLSearchParams(answers);
  if (step === 'results') p.set('results', '1'); else p.set('step', String(step));
  history[push ? 'pushState' : 'replaceState'](null, '', `?${p}`);
}
const visible = (a) => QUESTIONS.filter((q) => !q.skipIf || !q.skipIf(a));

function render() {
  const { answers, step } = readUrl();
  if (step === 'results') return renderResults(answers);
  renderQuestion(answers, step);
}

function renderQuestion(answers, stepIndex) {
  const qs = visible(answers);
  const i = Math.min(stepIndex, qs.length - 1);
  const q = qs[i];
  app.innerHTML = `
    <header class="intro">
      <h1>Find the right computer for your nonprofit</h1>
      <p>${qs.length} quick questions. We picked the best answer for most nonprofits, so you can just click <strong>Next</strong>.</p>
    </header>
    <form class="question" id="qform">
      <p class="progress-label">Question ${i + 1} of ${qs.length}</p>
      <div class="progress" aria-hidden="true"><span></span></div>
      <fieldset>
        <legend><h2>${esc(q.title)}</h2></legend>
        ${q.options.map((o) => `
          <label class="option${o.recommended ? ' is-recommended' : ''}">
            <input type="radio" name="answer" value="${esc(o.value)}" ${answers[q.key] === o.value ? 'checked' : ''}>
            <span class="option-body">
              <span class="option-label">${esc(o.label)}${o.recommended ? ' <span class="badge">Recommended</span>' : ''}</span>
              ${o.why ? `<span class="option-why">${esc(o.why)}</span>` : ''}
            </span>
          </label>`).join('')}
      </fieldset>
      <div class="nav">
        ${i > 0 ? '<button type="button" class="btn btn-secondary" id="back">Back</button>' : '<span></span>'}
        <button type="submit" class="btn">${i === qs.length - 1 ? 'Show my computer' : 'Next'}</button>
      </div>
    </form>`;
  // CSP blocks inline style attributes, so set the progress width through the DOM.
  app.querySelector('.progress span').style.width = `${((i + 1) / qs.length) * 100}%`;

  document.getElementById('qform').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = new FormData(e.target).get('answer');
    if (val) answers[q.key] = val;
    const next = visible(answers);
    const idx = next.indexOf(q);
    writeUrl(answers, idx >= next.length - 1 ? 'results' : idx + 1);
    render();
    window.scrollTo(0, 0);
  });
  document.getElementById('back')?.addEventListener('click', () => history.back());
  app.querySelector('h2').focus?.();
}

async function renderResults(answers) {
  app.innerHTML = '<p class="loading">Finding your computer...</p>';
  let r;
  try {
    const res = await fetch(`/api/recommend?${new URLSearchParams(answers)}`);
    r = await res.json();
  } catch {
    app.innerHTML = '<p>Sorry, something went wrong. Please refresh the page.</p>';
    return;
  }
  document.getElementById('amazon-disclosure').hidden = !r.amazonDisclosure;
  const isMac = answers.os === 'mac';

  app.innerHTML = `
    <header class="intro">
      <h1>Our pick for you</h1>
      <p>${esc(r.slot.label)}. ${esc(r.slot.summary || '')}</p>
    </header>
    ${r.bulk ? `
      <section class="callout callout-primary">
        <h2>Buying 6 or more? Talk to us first.</h2>
        <p>We can help you get bulk pricing, pick one model for everyone, and set them up so they are secure and easy to manage.</p>
        <a class="btn" href="https://goodhearttech.org/contact/" target="_blank" rel="noopener">Contact Good Heart Tech</a>
      </section>` : ''}
    ${r.top ? card(r.top, true, isMac) : `
      <section class="callout"><h2>Our picks are being refreshed</h2><p>Use the store links below to shop for a computer that meets the checklist.</p></section>`}
    ${r.backups.length ? `<h2 class="section-title">If that one is sold out</h2><div class="backups">${r.backups.map((b) => card(b, false, isMac)).join('')}</div>` : ''}
    ${r.techsoup ? `<h2 class="section-title">Also check TechSoup</h2><p>TechSoup offers discounts for nonprofits. You need a free nonprofit account.</p>${r.techsoup.program ? programCard(r.techsoup) : card(r.techsoup, false, isMac)}` : ''}
    ${r.shopLinks.length ? `
      <section class="shop">
        <h2 class="section-title">Or browse matching computers</h2>
        <ul>${r.shopLinks.map((s) => `<li><a href="${esc(s.href)}" target="_blank" rel="noopener">${esc(s.label)}</a>${s.note ? ` <span class="muted">${esc(s.note)}</span>` : ''}</li>`).join('')}</ul>
      </section>` : ''}
    <section class="callout">
      <h2>Is another listing okay? Check these ${isMac ? '3' : '4'} things</h2>
      <ul class="checklist">
        ${isMac
          ? '<li>Apple M-series chip (not Intel)</li><li>16 GB memory or more</li><li>512 GB storage or more</li>'
          : '<li><strong>Windows 11 Pro</strong> (not Home, not Windows 10)</li><li>16 GB RAM or more</li><li>512 GB SSD or more</li><li>Full HD (1920 x 1080) screen or better</li>'}
      </ul>
    </section>
    <section class="callout callout-warn">
      <h2>Skip Costco, Best Buy, and Walmart</h2>
      <p>Computers from big-box stores usually come with Windows Home and lots of pre-installed extra programs. They slow the computer down and make it harder to secure and support. Business models from TechSoup, Dell, or the stores above are a better buy.</p>
    </section>
    ${!isMac && answers.t === 'laptop' ? `
      <section class="callout">
        <h2>Using it at a desk with monitors?</h2>
        <p>A Plugable dock connects your monitors, keyboard, mouse, and internet with one cable. See our <a href="https://learn.goodhearttech.org/tech-recommendations/hardware/computers-and-servers#docking-stations-dual-monitors-mixed-laptops" target="_blank" rel="noopener">dock picks</a>.</p>
      </section>` : ''}
    <section class="callout callout-primary">
      <h2>Want help setting it up?</h2>
      <p>Good Heart Tech volunteers set up nonprofit computers for free, so they are secure from day one.</p>
      <a class="btn" href="https://goodhearttech.org/for-nonprofits" target="_blank" rel="noopener">Get free help</a>
    </section>
    <div class="nav nav-results">
      <button type="button" class="btn btn-secondary" id="restart">Start over</button>
      <button type="button" class="btn btn-secondary" id="copy">Copy link to these results</button>
      <button type="button" class="btn btn-secondary" id="print">Print</button>
    </div>`;

  document.getElementById('restart').addEventListener('click', () => { writeUrl(defaults(), 0); render(); });
  document.getElementById('print').addEventListener('click', () => window.print());
  document.getElementById('copy').addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(location.href); e.target.textContent = 'Link copied'; }
    catch { e.target.textContent = 'Copy the address bar'; }
  });
}

function card(p, isTop, isMac) {
  const checks = isMac
    ? [['Apple M-series chip', true], [`${p.ram_gb} GB memory`, p.ram_gb >= 16], [`${p.storage_gb} GB storage`, p.storage_gb >= 512]]
    : [[p.os, p.os === 'Windows 11 Pro'], [`${p.ram_gb} GB RAM`, p.ram_gb >= 16], [`${p.storage_gb >= 1024 ? p.storage_gb / 1024 + ' TB' : p.storage_gb + ' GB'} SSD`, p.storage_gb >= 512]];
  if (p.screen) checks.push([p.screen, true]);
  // A plain date like 2026-12-26 means midnight UTC, which is the day before in Boise. Use noon.
  const day = p.price_checked?.length === 10 ? `${p.price_checked}T12:00` : p.price_checked;
  const checked = day ? new Date(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null;
  const showPrice = p.approx_price_usd && p.source !== 'amazon'; // Amazon's rules do not let us show prices
  return `
    <article class="card${isTop ? ' card-top' : ''}">
      ${isTop ? '<p class="eyebrow">Top pick</p>' : ''}
      <h3>${esc(p.name)}</h3>
      <p class="muted">${esc(p.condition === 'refurbished' ? 'Refurbished' : 'New')}${p.cpu ? ` &middot; ${esc(p.cpu)}` : ''}</p>
      <ul class="checks">${checks.map(([t, ok]) => `<li class="${ok ? 'ok' : 'no'}">${esc(t)}</li>`).join('')}</ul>
      ${p.notes ? `<p>${esc(p.notes)}</p>` : ''}
      <p class="price">${showPrice ? `About ${fmtMoney(p.approx_price_usd)}` : 'See the price at Amazon'}${checked && showPrice ? ` <span class="muted">&middot; checked ${checked}</span>` : ''}</p>
      <a class="btn" href="${esc(p.href)}" target="_blank" rel="noopener">View at ${esc(p.sourceLabel)}</a>
      <p class="muted small">Prices change often. Confirm the specs on the store page before you buy.</p>
    </article>`;
}

function programCard(p) {
  return `
    <article class="card">
      <h3>${esc(p.name)}</h3>
      <p>${esc(p.notes)}</p>
      <a class="btn" href="${esc(p.href)}" target="_blank" rel="noopener">View at ${esc(p.sourceLabel)}</a>
    </article>`;
}

window.addEventListener('popstate', render);
if (!location.search) writeUrl(defaults(), 0, false);
render();

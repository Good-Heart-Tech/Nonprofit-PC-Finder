# Nonprofit PC Finder

A 5-question wizard that tells nonprofit staff which computer to buy. Every recommendation meets the [Nonprofit Tech Navigator](https://learn.goodhearttech.org/tech-recommendations/hardware/computers-and-servers) spec floor:

- **Windows:** Windows 11 Pro (not Home, not Windows 10), 16 GB RAM, 512 GB SSD, 1080p screen
- **Mac:** Apple M-series, 16 GB memory, 512 GB SSD

Live at **https://pcfinder.nonprofittools.org** and as a tab on [nonprofittools.org](https://nonprofittools.org). Made by [Good Heart Tech](https://goodhearttech.org).

## How it works

1. The wizard asks 5 questions. The recommended answer is pre-selected on every step.
2. The answers map to a **slot** (for example `win-laptop-mid`).
3. The app shows the top 3 products in that slot that the link checker has not hidden, plus "browse" links that always work.

All products live in [`catalog/products.yaml`](catalog/products.yaml).

## Changing recommendations (volunteers)

1. Edit `catalog/products.yaml` on GitHub and open a pull request.
2. CI (`npm run validate`) rejects anything that misses the spec floor or links to a big-box store.
3. Merge to `main`. Sliplane redeploys automatically.

Keep 3 or more products per slot. Set `reviewed_on` to the date you checked the listing. Entries older than 60 days are flagged on `/admin`.

## Prices

You do not need to update prices by hand. The nightly check reads the store's price for the exact version we list ([`lib/price.js`](lib/price.js)) and shows it with the date it was read. `approx_price_usd` in the catalog is the starting point, used until a price has been read.

- A price less than half or more than double the catalog price is treated as a misread. The old price stays and `/admin` flags it.
- If a price rises above the slot's `max_price_usd`, that pick drops out while others still fit the budget.
- Amazon prices are read but never shown (Amazon's rules).

**TechSoup** always shows last, under our picks. It blocks automatic checks, so review those prices by hand. Every Windows result also links to the matching TechSoup page in `techsoup_links` (laptops, desktops, or 32 GB for heavy work) and to the Dell nonprofit discount.

## Keeping links and prices fresh

A link check runs nightly at 3:00 Mountain time (and about 1 minute after a deploy with new links):

| Result | Meaning | Shown? |
|---|---|---|
| ok | Page loads, looks in stock | Yes |
| warn | Specs or price not found, price over budget, or 1 bad check | Yes, a volunteer should look |
| unverified | The store blocked the check (always for TechSoup) | Yes |
| hidden | Gone, out of stock, or redirected away 2 nights in a row | No, the next product moves up |

Status changes and empty slots post to Teams when `TEAMS_WEBHOOK_URL` is set. `/admin` shows every product's status and has a "check now" button (limited to once per 15 minutes).

## Amazon Associates

Set `AMAZON_ASSOCIATE_TAG` (for example `goodhearttech-20`) and every Amazon link gets the tag through `/go/<id>`. The required disclosure then shows in the footer. Leave it unset to send plain links. Never put the tag in the catalog.

## Run it

```
npm install
npm test
DATA_DIR=./.data PORT=3000 node server.js
npm run check-links     # one-off link check from your machine
```

## Environment variables

| Name | Default | Purpose |
|---|---|---|
| `PORT` | 3000 | HTTP port |
| `DATA_DIR` | /data | Where `state.json` (link checks, counters) lives. Mount a volume here. |
| `CHECK_HOUR` | 3 | Hour (Mountain time) for the nightly check |
| `CHECK_ON_START` | true | Set `false` to skip the first-start check |
| `TEAMS_WEBHOOK_URL` | | Teams Workflows webhook for alerts (secret) |
| `AMAZON_ASSOCIATE_TAG` | | Amazon Associates tracking ID |

## Hosting

- Sliplane, project "GHT Services", private service (no public port). Builds the `Dockerfile` from `main` with auto-deploy. Volume at `/data`.
- Exposed through the Cloudflare tunnel "Sliplane Server Tunnel (Primary)": hostname `pcfinder.nonprofittools.org` routes to `http://nonprofit-pc-finder.internal:3000`.
- `/admin` is behind Cloudflare Access (app "Nonprofit PC Finder - admin", policy "Default GHT (new)"). The rest of the site is public.
- The app allows iframing only from `nonprofittools.org`.

## Privacy

No accounts, no cookies, and no personal data. The app only counts which result slots are shown and which links are clicked.

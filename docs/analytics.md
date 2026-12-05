# Visitor analytics

The site uses [Umami Cloud](https://umami.is) (free Hobby plan: about 100K events a month, 6 months of history). It sets no cookies, so no cookie banner is needed. Until a website ID is set in `src/data/site.ts`, no analytics script loads at all.

## One-time setup

1. Sign up at <https://cloud.umami.is> (free, no card).
2. **Add website** → name `Portfolio`, domain `atharrrrr.github.io`.
3. Open the website's settings and copy its **Website ID** (a UUID).
4. Paste it into `src/data/site.ts` → `analytics.umamiId`, commit and push. The site has to be deployed (GitHub Pages) before visits show up. Local dev and previews are ignored on purpose (`analytics.domains`).

## What you'll see

Out of the box (dashboard): visitors, visits, views, bounce rate, visit duration, pages, referrers (LinkedIn, Google, GitHub…), country / region / city, browser, OS and device.

Custom events (**Events** tab; click an event to see its properties):

| Event | Properties | Fired when |
|---|---|---|
| `visit-from` | `ref` | Someone opens a tagged link (below), once per visit |
| `journey` | `step` | Each chapter of the 3D journey a visitor scrolls to (shows how far people get) |
| `game-open` | `from` | The campaign is opened (`campaign` or `level N`) |
| `level-start` | `level` | A level is started |
| `level-finish` | `level`, `stars`, `score` | A level ends |
| `contact` | `via` | Email, phone, LinkedIn or GitHub is clicked |
| `outbound` | `to` | Any other link leaving the site |

Project pages show up as normal page views (`/athar-portfolio/projects/...`).

## Tagged links: knowing *who* opened it

Add `?ref=<tag>` to the link whenever you share the site. The tag appears as a `visit-from` event and in the page URL list, so you can tell which application or post a visit came from.

| Where | Link |
|---|---|
| Résumé PDF | `https://atharrrrr.github.io/athar-portfolio/?ref=resume` |
| LinkedIn profile / posts | `https://atharrrrr.github.io/athar-portfolio/?ref=linkedin` |
| GitHub profile | `https://atharrrrr.github.io/athar-portfolio/?ref=github` |
| A job application | `https://atharrrrr.github.io/athar-portfolio/?ref=<company>` (e.g. `?ref=acme-robotics`) |
| A specific person | `https://atharrrrr.github.io/athar-portfolio/?ref=<company>-<role>` (e.g. `?ref=acme-hm`) |

Tags are lowercased and cut to 60 characters. `utm_source=` works too.

## Code

- `src/layouts/Base.astro`: loads the Umami script when an ID is set.
- `src/scripts/track.js`: `track()` / `trackOnce()`, the `?ref=` event and link-click events.
- `src/scripts/scene/journey.js`: `journey` events.
- `src/scripts/scene/simulation.js`: game events.

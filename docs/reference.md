# La Cultureta: technical reference

How La Cultureta works, in detail: development, the importer, notifications, analytics and the production server. For an overview of the project, see the [README](../README.md).

The production app is in `web/` and uses Next.js 16, React 19 and TypeScript. The previous Laravel application remains in the repository for reference. It is not included in deployments.

Live site: https://lacultureta.com

## Development

Use Node.js 22 or 24 LTS. Production uses Node 24.

```sh
npm run setup
npm run scrape
npm run dev
```

Open http://localhost:3100/es or http://localhost:3100/eu. The first import creates `web/data/lacultureta.sqlite`. Set `DATABASE_PATH` to use another location. Do not point a development or test process at the production database.

```sh
npm test
npm run typecheck
npm run build
```

## What changed

- Server-rendered Next.js pages, typed JSON routes and a responsive React frontend replace Laravel and jQuery in production.
- On a computer (at least 900 × 600 px), the agenda and the event pages appear inside a phone frame, next to a note that the site is better on a phone and a QR code (`web/src/components/phone-stage.tsx`). The code always leads to lacultureta.com: to the same event from an event page, and to the agenda from the other views. The phone uses the small-screen styles: their media queries include the same condition. The privacy pages stay full width.
- Event discovery fits one mobile viewport, with a date dropdown, a category dropdown and an additional filters button. The bottom menu opens Discover, Map, Saved plans and Notifications. The profile selector above the cards opens profiles and the project introduction. There is no search field or scrolling event grid.
- A welcome card explains the project and swipe directions. Actual event cards are mounted and preloaded underneath the active card. Discovery supports gestures, buttons, keyboard arrows and undo. Saved plans also use cards with previous/next controls.
- Saved events stay in browser storage. Spanish and Basque use the same event IDs. There is no account or cross-device sync.
- Individual event pages have language alternatives, social metadata, structured event data and calendar downloads in the Europe/Madrid time zone.
- SQLite uses WAL mode, foreign keys, date/category indexes, parameterised queries and transactional upserts. Filters and pagination run in SQL instead of loading every event into PHP. Spanish and Basque translations have a composite primary key.
- Scraping runs outside HTTP requests. Imports update changed events, detect incomplete feeds, retry network errors and retain the previous data when a request fails. A complete snapshot expires events removed from the feed.
- The old anonymous user/rating endpoints, public scraper route and legacy tracking scripts are not deployed. Usage analytics now use the explicitly configured Rybbit instance described below.

## Donostia Kultura and Tabakalera

The scheduled importer reads **both organisers directly**, in Spanish and Basque:

- Donostia Kultura: `https://www.donostiakultura.eus/es/agenda` and `/eu/agenda`. The agenda embeds its full event list as JSON-LD, including descriptions, dates, places, images and prices. This includes events beyond the 24 visible cards, so detail pages are not needed. Only the cards carry the type label, such as "Infantil" or "Danza", so the importer also reads the other Spanish agenda pages (`?paglimitstart=24`, `48` and so on; robots.txt allows them). If one of these pages fails, the events are still imported and earlier labels stay.
- Tabakalera: `https://www.tabakalera.eus/es/agenda-cultural-san-sebastian/` and its Basque version. The importer reads the public Gatsby page-data JSON used by the agenda and its “Ver más” button. It selects published activities and exhibitions, expands upcoming sessions and matches language variants by the stable node/session IDs. Calls for applications are excluded. An event's official link is Tabakalera's own page, with the final slash that its site needs. Some activities link to an external page instead, often at Kutxa Fundazioa, the Basque Film Archive or the Basque Institute of Architecture. Tabakalera has no page of its own for these (its address returns 404), so the external page is used. An internal reference that the agenda data cannot resolve, such as `entity:node/14305`, uses the agenda page. Kutxa Fundazioa events at Tabakalera are also in Kulturklik, and the shared external page lets the importer merge the two copies. Long descriptions and prices absent from this public dataset can be filled from Kulturklik.

Three fetching methods are available:

1. Normal HTTP, using `LaCulturetaBot/2.1 (+https://lacultureta.com)`.
2. Chrome-compatible HTTP through Python `curl_cffi`, using a stock browser TLS/HTTP profile and matching user agent. This method has been verified against both sites from the production server.
3. Optional headless Chromium through Playwright, configured with `SCRAPER_CHROME_PATH`. It runs in a dedicated browser context, blocks images/media/fonts/trackers, allows the page's JavaScript to run, and reports a remaining challenge as a failure. It never clicks or solves a CAPTCHA. The initial local Chromium probe remained blocked by Cloudflare; the HTTP methods succeeded. Chromium is not required or installed on the production server while the HTTP methods work.

The worker makes sequential page requests, with **at least five seconds between requests to the same host**. It reads and respects robots.txt, including crawl delays. HTTP 429/503 responses stop all alternate transports for that host. The cooldown respects Retry-After and is saved across runs. A run has a 100-request budget. Public page bodies are cached for four hours, robots policies for 24 hours, and stale cache entries use conditional ETag/Last-Modified requests. Headless browser subresources are normal page assets; the five-second interval governs top-level fetches.

Kulturklik / Open Data Euskadi remains a fallback and supplies other Donostia organisers. Its feed is filtered to province `20`, municipality `82` (the API's Nora code for Donostia). Documentation: https://opendata.euskadi.eus/api-culture/?api=culture_events

Direct records take priority when updating events. Matching preserves existing event IDs, favourites and calendar links. Each provider's origin key and last-seen state are stored separately. A failed or unexpectedly small source response cannot retire the previous catalogue. Explicit source cancellations and withdrawn direct records cannot be restored by a stale fallback feed. Ticket availability can change between source updates; original links are kept on every event.

```sh
# Normal import: direct agendas first, then the fallback/supplementary feed.
npm run scrape

# Check direct parsing and matching without changing stored events.
SCRAPER_PYTHON_PATH=/path/to/venv/bin/python npm --prefix web run scrape -- --direct-only --dry-run

# Force a transport during diagnosis. A zero TTL bypasses the page cache.
SCRAPER_FETCH_METHOD=chrome-http SCRAPER_CACHE_TTL_MS=0 npm --prefix web run scrape -- --source=donostia-kultura --dry-run
```

Install the Python helper with `python3 -m venv /path/to/venv` and `/path/to/venv/bin/pip install -r ops/requirements-scraper.txt`. On the production server the helper lives at `/opt/lacultureta/scraper-venv`. `ops/deploy.sh` prepares this dependency when needed. `ops/setup-scraper.sh` can also prepare it directly on Ubuntu. Python helper requests and browser fallback navigation are restricted to the two source hosts.

Useful optional settings: `SCRAPER_FETCH_METHOD` (`http`, `chrome-http`, `chromium` selects the first method), `SCRAPER_INTERVAL_MS`, `SCRAPER_MAX_REQUESTS`, `SCRAPER_CACHE_TTL_MS`, `SCRAPER_PYTHON_PATH`, `SCRAPER_CHROME_PATH`. The health endpoint reports the most recent result for each importer under `sources`.

### Fever

Fever sells tickets for, and organises, events such as the Candlelight concerts at the Aquarium. The importer (`web/src/lib/scrapers/fever.ts`) reads them through Fever's official MCP server, `https://data-search.apigw.feverup.com/mcp/` ([developer portal](https://developer.feverup.com/en/)). It needs machine-to-machine credentials. Fever gives them on request: write to data-ai@feverup.com and say what you are building. Then, on the server:

```sh
sudo install -m 600 -o root -g root /dev/null /etc/lacultureta/fever.env
sudoedit /etc/lacultureta/fever.env    # FEVER_CLIENT_ID=… and FEVER_CLIENT_SECRET=…, one per line
sudo systemctl start lacultureta-scrape   # the next import includes Fever
```

Without the credentials, the import skips Fever, and the status page does not list it. Once Fever has run, the status page shows it like the other importers.

- Fever's own "San Sebastián" city also lists events in Bilbao, Logroño and Pamplona. The importer searches around the centre of Donostia (12 km) and keeps only events whose location names the city.
- Fever returns at most three sessions of an event for each search, so the importer searches one week at a time, for the next 120 days.
- An event becomes one event for each day with sessions, as Kulturklik lists them (`fv-<id>-<yyyymmdd>`). An event with sessions on more than six days, such as an exhibition, becomes one event from its first day to its last (`fv-<id>`).
- Gift cards, tours, exploration games, escape rooms and sport are left out.
- Fever has no Basque texts: the Basque page shows the Spanish text, unless Kulturklik gives a Basque one.
- Kulturklik already lists the Candlelight concerts, with the link `https://feverup.com/m/<id>`. Fever's events use the same link, so the merge joins the two records and keeps Kulturklik's Basque text.
- Events from Fever show a "Fever" label on the card, in the event details, on the event page and on the map (`labelledSources` in `web/src/lib/types.ts`).
- Fever is a direct source: when Fever stops listing a session (for example, because it is sold out), that day leaves the agenda, even if Kulturklik still lists it.

To earn a commission on the tickets that La Cultureta sells, join the [Fever Affiliate Program](https://business.feverup.com/en/partner-programs/affiliate-program/), then tell data-ai@feverup.com. Fever then adds the affiliate code to the links that its MCP server returns, and the "Entradas" button uses them.

### Duplicate events

Two sources sometimes list the same event as two records that the import does not match. For example, Tabakalera lists Kutxa Fundazioa concerts at Tabakalera, and Kutxa Fundazioa also publishes them in Kulturklik. After each import, and in the same transaction, the import compares the stored upcoming events and merges duplicates (`web/src/lib/scrapers/dedupe.ts`). Two events are one event only when they have the same start and end dates, no conflicting catalogue venue and no conflicting start time. They also need one of these kinds of evidence:

- the same event page and the same title;
- the same event page and the same start time, when no other date uses that page;
- the same title, start time and venue;
- the same title over a run of a week or more, such as an exhibition.

Titles match when every word of the shorter title is in the other title, in Spanish or Basque. "San Sebastián" counts as "Donostia". A page loses its language marker (`/es/`, `/eu_ES/`) before the comparison. A listing page, such as an agenda, or a page that more than two events use on one day is not evidence. Start times up to 30 minutes apart, as when one source gives the time the doors open, count only with the same page and title. Two records from one organiser agenda are never merged, because an organiser lists separate sessions as separate records.

The kept event is one that an organiser agenda lists, then the oldest one. It takes the other event's source records, fills its own empty fields from it, and keeps the earlier first-seen time, so a merge does not announce the event as new. The removed ID stays in `event_aliases`. Its page redirects (308) to the kept event, the event API and calendar file answer for it, and saved-plan notifications follow it. A device that opens its saved plans receives the new IDs and replaces the old ones. The next imports keep the two records on the kept event.

The rules were checked against the 588 upcoming events stored on 10 December 2026. They merge the 21 duplicates found by review and none of the look-alikes, such as different sessions of one activity or different shows at the same time and venue. That review is the fixture in `web/tests/fixtures/stored-duplicates.json`. One known miss: "Kea Vocal Ensemble" and "KEA AHOTS TALDEA" share only one title word, so they stay separate. A looser rule would also merge different films that start at the same time in Tabakalera's two cinemas.

```sh
# List what the next import would merge among the stored events. It changes nothing.
npm --prefix web run duplicates
```

The status page lists the latest merges. A dry run of the import also lists the duplicates among the stored events.

### Invalid records

One invalid record does not stop a source. Organisers sometimes publish a record with a typo, such as an end date before its start date. That record is skipped and stored with the import run, and the rest of the source is imported. A session is ignored only when both of its dates are in the past, so a typo with a future date is reported, not dropped. More than three invalid records, and more than 10% of the valid ones, usually mean that the source changed its format. Then the whole source fails and its previous records stay active. Before this rule, one Tabakalera typo stopped both Tabakalera and Kulturklik (which republishes Tabakalera's data) from 26 November to 10 December 2026. Skipped records are listed on the status page below.

### Importer status page

`/status` shows each importer's last import, last success, the upcoming events it supplies, its recent imports and any skipped records. It also shows when a source started failing and its last error, and the duplicates that imports merged. It is a route handler, not a site page, so it loads no analytics.

The page needs a key. On the server, `STATUS_KEY` is read from `/etc/lacultureta/status.env` (root-owned, mode 600). Without that file the page returns 404. The key is not in this repository, because the repository is public. To change the key, edit the file and run `sudo systemctl restart lacultureta`.

Open `/status` and enter the key in the form. `/status?key=…` also works, but the key then appears in the web server's access log. Either way, the server sets an HttpOnly cookie for 30 days and redirects to `/status`, so the key does not stay in the address bar or the browser history.

## Profiles and mobile notifications

The bottom menu contains Discover, Map, Saved plans and Notifications. The profile selector above the cards also stays available in Saved plans. Its panel opens the project introduction. Five category profiles are available: family plans, music, cinema, art and ideas, and theatre/dance. Family plans start with the coming weekend selected. An event is for children when a source labels it so: "Infantil" at Donostia Kultura, "Infantil y familias" at Tabakalera, or type 14 ("Actividad Infantil") at Kulturklik. The label is stored in `event_family_labels`. One source is enough. Not every source gives a label, so conservative child/family audience evidence in the title or description, in Spanish or Basque, also counts. This is automatic classification, not a verified age rating. The text rule recognises child-oriented activity names, audience wording and child age recommendations. It excludes incidental family references, adult restrictions, biographies, general programmes and mentions of parallel activities. A general admission threshold of 8+ alone is not enough. The agenda, the map and the notifications use the same rule (`web/src/lib/audience-sql.ts`). Users can change the date. A profile is stored on the device and carried in the URL and language links. Saved plans remain available across profiles.

The five illustration sheets are in `design/illustrations/`: `a-editorial.png`, `b-risograph.png`, `c-line.png`, `d-paper.png` and `e-clay.png`. Each is a two-row, three-column grid with the Lacultureta woman and five profiles. `lacultureta-directions.png` is the initial comparison sheet. `brief.json` and `variants.json` record the image generation prompts.

**Papel is the selected production style.** An optimised WebP copy of the approved sheet is served from `web/public/illustrations/papel-v1.webp`. `PaperIllustration` crops the six scenes in CSS, sharing one image download and excluding the review sheet's labels. Profile choices and the selected-profile label above the cards use circular portraits. The welcome card uses the first Lacultureta illustration, with a compact portrait layout on short screens. The original sheet and the other style options stay in `design/` for reference.

Notifications use standard Web Push, a push-only service worker and an installable web app manifest. iPhone/iPad users must add the website to the Home Screen and open that app before enabling notifications (iOS/iPadOS 16.4 or later). The browser permission dialog appears only after the user presses Activate. A blocked permission is explained without repeated prompts.

Each device has a list of up to ten **alerts**, which the user can add, edit and delete at any time in the Notifications panel. The model is in `web/src/lib/alerts.ts`. An alert says which events it wants:

- audience: everything, or only events for children (the same evidence as the family profile);
- categories and venues: none selected means all of them. Several venues or categories mean any of them;
- days: any day, or only events that are on from Friday to Sunday.

It also says when to send them:

- `instant`: new events, at the first check after an import, outside quiet hours. An event found at night waits until 09:00.
- `daily`: one digest of the new events, from 18:00.
- `weekend`: Friday from 17:00, what is on this weekend.
- `week`: Sunday from 17:00, what is on from Monday to Sunday.

Alerts that are due together share one message. An event is never announced as new twice to the same device, even if several alerts match it (`push_announced`). `push_alert_checks` holds the time up to which each alert has looked for new events. A new alert starts at the moment it is saved, so it does not announce the existing agenda. The editor shows how many current events match (`POST /api/notifications/preview`, which stores nothing). `GET /api/venues` lists the venues to choose from.

Until the user changes something or turns notifications on, the suggested alerts follow the cultural profile: a daily digest and the weekend summary. After that, changing the profile does not change the alerts. Preferences saved before alerts existed are converted when they are read: "new events" becomes a `daily` alert and "weekend ideas" a `weekend` alert, with the same profile and categories.

A message about one event opens its page. The page has a save button, which also tells the server, so that the reminder works. A message about more events opens `/es?ids=…`, a list of exactly those events by day, including the ones that the device already swiped or saved. Events that started before today go last. It does not change the stored profile. Above 80 events, the message opens the agenda instead, because push services accept about 4 KB.

There are also two switches for saved plans:

- Saved-event reminders: the previous evening from 18:00.
- Saved-event changes: changes of date, time, place, title or explicit cancellation/withdrawal. The baseline is captured at opt-in and when a saved plan is added. Normal expiry after an event's scheduled end does not generate an alert.

Times use `Europe/Madrid`, including daylight-saving changes. The dispatcher checks every 15 minutes. Quiet hours are 21:00–09:00. Provider queue lifetimes are limited to two hours and shortened to expire by 21:00. A device receives at most two notifications per Madrid calendar day, with at least 30 minutes between alerts. Changes take priority, then reminders, the weekend and week summaries, and new events. News about new events keeps a place free for a reminder or summary that is still due that day. New events that do not fit in the daily limit wait for the next day; they are not lost. Importing remains a separate six-hour job, so source changes can only be detected at the next successful import. Provider delivery and device settings can add delays.

Inactive users see an invitation card after eight event cards in an eligible session. It starts at session three, then requires at least three more sessions and seven days since the last invitation. A session starts after 30 minutes of inactivity. Saving and skipping both count as viewing an event; welcome cards and saved-list navigation do not. "Never ask again", blocked browser permission and active subscriptions suppress invitations. The policy is defined in `web/src/lib/notification-preferences.ts`.

The server stores the push endpoint, encryption keys, selected preferences and saved event IDs only after opt-in. A random device secret authorises preference changes and deletion; only its hash is stored on the server. Endpoints are limited to recognised push services, mutation requests require the site's origin, and new subscriptions have a per-client limit. Turning notifications off deletes the subscription, saved-event baseline and delivery history from the live database. The device's local saved plans are retained. Local database backups may retain deleted records until the 14-copy rotation expires. Expired provider subscriptions are removed automatically. Provider Retry-After cooldowns persist across runs. Delivery records are kept for 90 days.

VAPID keys are generated once on deployment in `/etc/lacultureta/push.env` (root-owned, readable by the application group). The private key is never returned by an API or included in a release. The database backup also keeps a protected copy of this file. Preserve the key when restoring subscriptions. The public configuration is available at `/api/notifications`; notification preferences and endpoints are never listed by a public route.

```sh
# Inspect planned sends without delivery or changes to notification state.
npm --prefix web run notify -- --dry-run

# Test on this computer, with real pushes to your own browser. The keys go to web/.env.development.local.
npm --prefix web run push:local setup
npm run dev                              # then activate notifications at http://localhost:3100/es
npm --prefix web run push:local sample   # every alert now, ignoring hours and limits
npm --prefix web run push:local new      # mark some plans as just added…
npm --prefix web run notify              # …and send them by the normal rules (09:00-21:00)

ssh agent 'sudo systemctl status lacultureta-notify.timer --no-pager'
ssh agent 'sudo journalctl -u lacultureta-notify.service -n 30 --no-pager'
```

## MCP server and llms.txt

AI agents can read the agenda in two ways. Both use the same queries as the website, so they give the same events.

**MCP server:** `https://lacultureta.com/mcp` (Streamable HTTP). The route is `web/src/app/mcp/route.ts` and the tools are in `web/src/lib/mcp.ts`. It uses the official SDK, `@modelcontextprotocol/server`. It answers clients of the 2026-07-28 protocol and, without sessions, clients of the 2025 versions.

- `search_events`: filters by period or dates, category, family plans, free events, venue, neighbourhood and words. It returns up to 50 events per page, with a short summary of each one.
- `get_event`: the full description, the venue with its address and coordinates, and the official, ticket and calendar links. It also accepts the ID of a merged duplicate.
- `list_venues`: the places that have upcoming events.

The server is public and read-only, with no account, key or cookies. For this reason it accepts requests from any origin. It keeps no state between requests. A request body can have up to 16 KB. Ticket links have the same `utm_source=lacultureta` tag as on the website. Rybbit does not count these requests, because it only runs in the browser.

**JSON API:** `GET /api/events` and `GET /api/events/:id`, for agents that can only open a URL.

**`/llms.txt`** tells agents when to use La Cultureta and how to use the MCP server and the JSON API. It follows the [llms.txt proposal](https://llmstxt.org). The file is `web/public/llms.txt`. A test checks that it names every tool, category and neighbourhood, so update it when you change one of them. Every page links to it with `<link rel="describedby">`.

`robots.txt` blocks `/api/`, except `/api/events`, because `llms.txt` sends agents there. All API answers have the `X-Robots-Tag: noindex` header, which keeps them out of search results.

Two filters work in the MCP server and in the JSON API. The website does not use them:

- Words (`query` in MCP, `q` in the API): every word must appear in the title, place or description. Accents, capital letters and word order do not matter.
- Venue (`venue`): part of a venue name, in Spanish or Basque. It uses the venue registry, so "Tabakalera" also finds the events listed under a room, such as "Sala 1".

```sh
# List the tools from a terminal.
curl -s https://lacultureta.com/mcp -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

### MCP statistics and the `intent` argument

Each tool call sends one Rybbit custom event, `mcp_tool_called`, from the server (`web/src/lib/mcp-analytics.ts`). The event goes to the same Rybbit site as the website, with the path `/mcp/<tool>`, so the MCP calls appear in the Pages report. Its properties are:

- `tool`, `client` (the app's own name, such as `claude-ai`, or the first word of its user agent for 2025 clients), `protocol`, `language`, `status` (`ok`, `no_results`, `not_found` or `invalid`) and `results`.
- For `search_events`: `period` (or `custom` with `date_from` and `date_to`), `category`, `family`, `free`, `venue`, `neighbourhood`, `page` and `query_used`. The search words (`query`) are sent only when the search finds nothing: they show what the agenda is missing.
- For `get_event`: `event_id`, `category` and `organizer`.
- `intent`, only when `MCP_ASK_INTENT=1`: an optional argument of every tool, like the `context` argument of PostHog's MCP server. The assistant can describe the person's goal in one sentence, without personal data. It does not change the results. It is off by default, because connector directories do not allow fields that only collect data (see [Publishing the MCP server](#publishing-the-mcp-server)).

Free text (`intent`, `query` and `venue`) loses email addresses, links, IP addresses, ID numbers and long numbers, and is shortened, before it is sent. No IP address is sent. Rybbit counts each assistant app as one visitor (`anonymous_id` is `mcp:<client>`), and its locations are those of our server. A slow or failed send never delays or changes a tool result.

The events need a Rybbit API key with the `ingest:write` scope, so that Rybbit trusts the server's user agent. Without the key, the server sends nothing: this keeps development and tests out of the production reports. Create the key in Rybbit, under Settings, Organization, API keys. Then, on the server:

```sh
sudo install -m 600 /dev/null /etc/lacultureta/analytics.env
sudoedit /etc/lacultureta/analytics.env    # one line: RYBBIT_INGEST_KEY=<the key>
sudo systemctl restart lacultureta
```

`RYBBIT_HOST` and `RYBBIT_SITE_ID` override the defaults. `MCP_ASK_INTENT=1` adds `intent` to the tool schemas and to the server instructions. Keep it off while a directory that does not allow it lists the server; if you turn it on, describe it on the privacy page first. Rybbit 2.9 drops most server user agents as bots, even with a key, so the events use `Mozilla/5.0 (compatible; La Cultureta MCP)`.

### Privacy page

The privacy policy is at `/es/privacidad`, `/eu/privacidad` and `/privacy` (English, for connector directories and for people who use the MCP server). Mikel Torres Ugarte is the controller, and the contact for privacy requests is mikeltorresugarte@gmail.com. The text is in `web/src/lib/privacy.ts`. The three languages must have the same sections, paragraphs, lists, links and code; `web/tests/privacy.test.ts` checks this, and also that the page names every key the website keeps in the browser. When the website, the notifications or the MCP server collect something new, update the policy and its date. The footer, the profile panel, the notification panel, the sitemap and `llms.txt` link to it.

### Publishing the MCP server

Three places list MCP servers. All of them need the server to be public and working, and they link to `https://lacultureta.com/privacy`.

**Official MCP Registry** ([registry.modelcontextprotocol.io](https://registry.modelcontextprotocol.io)). Other directories copy their lists from it. The server's record is `server.json`, at the root of the repository, with the name `com.lacultureta/agenda`. The registry checks that we own `lacultureta.com`: `https://lacultureta.com/.well-known/mcp-registry-auth` holds the public half of an Ed25519 key (`web/public/.well-known/mcp-registry-auth`). The private half is not in the repository: it is in `~/.config/lacultureta/mcp-registry/` on the development machine (`key.pem`, and `key.hex` for `mcp-publisher`). If you lose it, make a new pair and replace the public key file.

```sh
# Install mcp-publisher: https://github.com/modelcontextprotocol/registry/releases (or: brew install mcp-publisher)
mcp-publisher login http --domain=lacultureta.com --private-key-file="$HOME/.config/lacultureta/mcp-registry/key.hex"
mcp-publisher publish            # from the repository root; reads server.json
curl -s 'https://registry.modelcontextprotocol.io/v0.1/servers?search=com.lacultureta'
```

Each publication needs a new `version` in `server.json`. Publish again only when the record changes (name, description, URL), not when a tool changes.

**Claude Connectors Directory.** Submit at [claude.ai/directory/manage](https://claude.ai/directory/manage), from a paid Claude account. The guide is [Submit a connector to the directory](https://claude.com/docs/connectors/building/submission). Every tool already has a `title` and `readOnlyHint`. The listing needs a documentation URL, the privacy policy URL, a support contact and an icon.

**ChatGPT.** Submit a plugin ZIP at [platform.openai.com/plugins](https://platform.openai.com/plugins), after the organisation's identity is verified. The guide is [Upload and submit your plugin](https://developers.openai.com/apps-sdk/deploy/submission). The ZIP holds `plugin.json` and `mcp.json` (with `auth.type` `"none"`), and the review needs a terms of service URL, a support URL, a demo video, five positive and three negative test prompts, and a domain check: a token at `https://lacultureta.com/.well-known/openai-apps-challenge`.

Keep `MCP_ASK_INTENT` off while a directory lists the server: both directories refuse fields that only collect data.

## Usage analytics

The production site loads `https://analytics.mtorr.es/api/script.js?siteId=339fd640cc48` with Next.js Script after hydration. Tracking is enabled only on `lacultureta.com` and `www.lacultureta.com`, so local previews and tests do not populate the production reports. The Rybbit dashboard controls automatic pageviews, SPA navigation and outbound tracking. The app avoids replacing an unchanged URL when paginating cards.

Custom events use the following groups:

- Discovery: `welcome_viewed`, `welcome_started`, `event_viewed`, `event_details_opened`.
- Decisions: `event_saved`, `event_skipped`, `event_removed`, `event_undo`. Card decisions include `method=button`, `swipe` or `keyboard`; saving from details or the saved list has its own method. Repeated saves include `status=already_saved`.
- Preferences and navigation: `filter_changed`, `filters_opened`, `profile_selected`, `profile_menu_opened`, `navigation_changed`, `language_changed`.
- Event actions: `ticket_link_clicked`, `official_link_clicked`, `calendar_download_clicked`, `event_shared`. These measure clicks and successful native-share/clipboard actions; they do not claim that a ticket purchase completed.
- Notifications: `notifications_opened`, `notification_invitation_shown`, `notification_invitation_dismissed`, `notification_enable_requested`, `notification_permission_result`, `notifications_enabled`, `notifications_disabled`, `notification_preferences_saved`, `notification_error`.
- Push opens: `push_opened`, with `kind=changes`, `reminders`, `weekend`, `week` or `new`, and `event_id` for a change alert. Every notification URL carries `?ref=push&kind=…`. The page reads this marker once when it loads, then removes it from the address bar, so a reload or a copied link is not counted again. The kinds are the same values as `push_deliveries.kind`, so opens can be compared with sends.
- Empty results: `results_empty`, with `view=discover` or `map` and the active filters: `profile`, `category`, `period`, `date_from`/`date_to` for a custom range, `neighbourhood`, `place` (`selected` or `all`, never the venue name) and `free`. `status=no_events` means that nothing matches the filters, so it shows where the supply of events is missing. `status=all_seen` means that the device already swiped or saved every match. On the map, `status=no_locations` means that matches exist but none has an exact location. Each filter combination is reported once; the map's five-minute refresh does not report it again.

Properties are allowlisted: interface language, profile, public event ID, category, organiser, view, interaction method, filter, selected value, status, notification kind, the active filters listed above and aggregate counts. Push endpoints, device tokens, saved-plan inventories and descriptions are excluded. Events wait up to 15 seconds for the asynchronous SDK, with a maximum of 100 queued events. Tracker failures never block navigation or saving a plan. SDK-level privacy settings continue to apply.

Useful funnels include `welcome_viewed → welcome_started → event_saved`, `event_viewed → event_details_opened → ticket_link_clicked`, and `notification_invitation_shown → notification_enable_requested → notifications_enabled`. `event_details_opened` distinguishes `view=page` from discovery/saved-list modal openings.

Ticket links send `utm_source=lacultureta` to the organiser, so the organiser's own analytics can show the visits and sales that La Cultureta brings. `utm_medium=referral` is added only when the link has no `utm_medium`. Some organisers already add `utm_medium` and `utm_campaign` for partners, and those values are kept. The rest of the link stays as written. The tag is added when the page shows the link; stored URLs and the API do not change. Links to an organiser's official page (`official_link_clicked`) are not tagged.

The app icon is a simplified Papel portrait generated with built-in imagegen. Its source and prompt are in `design/illustrations/lacultureta-icon-v2.png` and `icon-v2.json`. Run `node ops/build-icons.mjs` to export the favicon, Apple touch icon, standard PWA icons and maskable icon under `web/public/branding/`. Versioned filenames prevent old favicon caches from hiding the new design.

## Production server

The target is `agent`, IP `51.178.28.241`, host `vps-a518857d`, Ubuntu 24.04. Caddy terminates HTTPS and proxies to `127.0.0.1:3100`. Both the apex and `www` DNS records point to this server. `www` redirects to the apex domain.

- App releases: `/opt/lacultureta/releases/<UTC timestamp>`
- Active release: `/opt/lacultureta/current`
- Runtime: `/opt/lacultureta/runtime/bin/node`
- Database: `/var/lib/lacultureta/lacultureta.sqlite`
- Backups: `/var/backups/lacultureta/` (14 copies, on the same server)
- Units and timers: `ops/lacultureta*`
- Caddy virtual hosts: `ops/Caddyfile`

```sh
# Build locally, upload a standalone release, import events and restart the app.
npm run deploy

# Server operations
ssh agent 'sudo systemctl status lacultureta --no-pager'
ssh agent 'sudo systemctl start lacultureta-scrape'
ssh agent 'sudo journalctl -u lacultureta -u lacultureta-scrape -n 60 --no-pager'
ssh agent 'sudo systemctl list-timers "lacultureta*"'
curl --fail https://lacultureta.com/api/health
```

The deployment helper expects this server's existing Node/npm installation for preparing the SQLite native binary. It copies the Node runtime into the app directory and installs the native module for that runtime. The service runs as a dedicated system user with a read-only application directory and a writable database directory. A failed application health check restores the previous release when available.

The Node HTTP importer uses the server’s trusted CA bundle through `NODE_EXTRA_CA_CERTS`. The Euskadi API uses an Izenpe certificate chain that is trusted by Ubuntu but is absent from this Node build’s bundled CA set. TLS verification stays enabled.

Imports run every six hours at 00:15, 06:15, 12:15 and 18:15 **server time (UTC)**, with up to two minutes of delay. A daily online SQLite backup runs at 03:35 UTC. The health route returns HTTP 503 if the last successful import is over 36 hours old or no upcoming events remain. It is ready for an external uptime monitor; no external alert service is configured.

To roll back, point `/opt/lacultureta/current` to a previous release and restart `lacultureta.service`. Database changes are additive. No legacy production database was present on this server, so no historical users or ratings were migrated.

### Returning visitors and venues

Swipes in either direction are kept in `lacultureta.swiped.v1` in the browser. They survive visits, languages, profiles, filters and event rescheduling. Undo removes the current decision. Saved plans remain available in Mis planes. Swipe history stays on the device; clearing site data removes it. Skips made before this release cannot be recovered.

Cards open details from any point on the card, including the image, with Enter/Space support and drag suppression. The filter bar contains date and category dropdowns plus the extra filters button. Organiser is no longer a user filter.

The SQLite venue registry stores bilingual aliases, addresses, optional longitude/latitude, neighbourhoods, sources and verification status. The municipal culture snapshot seeds verified points. Venue websites supply additional confirmed addresses. Existing events are backfilled and each import updates links. Unresolved places keep null location fields. No venue or neighbourhood filter is added by this change. See [venue data and attribution](../web/src/data/venues/README.md).

### Neighbourhood filter and event map

The extra filters panel includes a neighbourhood selector. Neighbourhood codes stay the same in both languages; labels use Spanish or Basque. The place selector narrows to that neighbourhood. The filter applies to discovery and the map, and is preserved when changing language or switching between those two views.

The Map button opens the full active agenda for the selected filters, including ongoing and upcoming events. Viewed and saved plans can be found explicitly on the map; swipe history still prevents those cards from appearing again in discovery. Markers group events at each verified venue and cluster nearby venues. The scrollable venue/event panel provides keyboard access and opens the existing event dialog. Plans without exact coordinates remain in the cards and are counted in the map's coverage notice. Selecting a neighbourhood never invents coordinates for its unlocated venues.

`GET /api/events/map` returns the complete compact snapshot, independently of card pagination. It shares parameterised filters with `/api/events`, including `neighbourhood`. `GET /api/events/:id?lang=es|eu` retrieves full details only when requested. Expired, cancelled and withdrawn events are excluded. Map data refreshes every five minutes while visible, and on return after one minute. A shareable map URL uses `view=map`, alongside the existing filters.

The map uses Leaflet 1.9.4 and the compatible MarkerCluster 1.5.3, with OpenStreetMap standard raster tiles initially. The map library and tiles load only when the map is opened. Browsers cache tiles normally. There is no offline download, tile prefetch, proxy, geocoding call, or user location request. OpenStreetMap attribution remains visible on the map, and municipal venue attribution links to its CC BY-SA source.

OpenStreetMap's public tile service is best effort. For higher traffic, select a hosted tile provider with suitable capacity. Set the public browser tile URL and its required attribution in `/etc/lacultureta/map.env`, then restart `lacultureta.service`:

```
MAP_TILE_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png
MAP_TILE_ATTRIBUTION='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
MAP_TILE_MAX_ZOOM=19
```

A provider can be changed without rebuilding the app. These settings are public in the map response; any provider key must be intended for browser use with suitable domain restrictions. Do not put private credentials in the tile URL. Follow the [tile provider's policy](https://operations.osmfoundation.org/policies/tiles/).

Rybbit records `map_view_opened`, `map_venue_selected`, neighbourhood filter changes, and detail openings with `view: map`. Venue selection sends a public venue ID, not user coordinates.

### Relative dates and custom ranges

Cards, map event lists and event details retain the absolute date and add a relative label in the interface language. Examples are `Mañana 26 nov - 19.00`, `Este jueves`, `El próximo miércoles`, `Bihar`, `Ostegun honetan` and `Datorren asteazkenean`. Current and following calendar weeks use weekday labels. More distant dates keep their absolute date. Ongoing events use `En curso` / `Abian`. Labels follow the Madrid date and update after midnight or when the page returns to focus. Display formatting never changes stored event hours or calendar downloads.

The date dropdown has `Personalizado…` / `Aukeratu datak…`. A dialog provides native From/To date calendars. Apply commits the draft; Cancel or Escape keeps the previous range. A calendar button reopens the selected range. Both endpoints are inclusive, and ongoing events are included when their dates overlap the selection. The API validates real calendar dates and rejects reversed or incomplete ranges. Expired-only ranges return no events. `period=custom&from=YYYY-MM-DD&to=YYYY-MM-DD` is shared by cards, maps and language links. Explicit URL dates take priority over a stored profile's default weekend.

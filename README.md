# La Cultureta

**The cultural agenda of Donostia / San Sebastián, made easy.** Concerts, cinema, theatre, exhibitions and talks from the city's organisers, in Spanish and Basque. Swipe right to save a plan. Swipe left to see the next one.

**Live: https://lacultureta.com**

![La Cultureta on a phone: the welcome card, an event card and the map](docs/screenshots.jpg)

## Features

- **Swipe to discover.** One event card at a time. Swipe, use the buttons or the arrow keys, and undo a decision. Events that you have already seen do not come back.
- **Filters.** Date (today, tomorrow, this weekend, this week or a custom range), category, neighbourhood, venue and free events.
- **Profiles.** Family plans, music, cinema, art and ideas, and theatre and dance. Family plans are detected automatically from the event text, in Spanish and Basque.
- **Map.** All the matching events on an OpenStreetMap map, grouped by venue.
- **Saved plans.** Kept in the browser. There is no account.
- **Notifications** (Web Push), only after the user turns them on. Each user creates their own alerts: which plans (for children, by category, by venue, only at the weekend) and when to hear about them (soon after they are added, once a day, on Friday for the weekend or on Sunday for the next week). There are also reminders for saved plans and alerts when a saved plan changes. There are quiet hours and a limit of two a day. On iPhone and iPad, they work when the site is added to the Home Screen.
- **Event pages** with a calendar download, sharing, and links to tickets and to the organiser's page.
- **For AI agents.** A public [MCP server](#for-ai-agents) and an [llms.txt](https://lacultureta.com/llms.txt) file, so that assistants can answer questions about what to do in Donostia.
- **Two languages.** Spanish (`/es`) and Basque (`/eu`), with relative dates such as "Este jueves" or "Ostegun honetan".

## For AI agents

La Cultureta has a public MCP server. It is read-only and needs no account or key:

```
https://lacultureta.com/mcp
```

Add this address as a custom connector in an assistant that supports remote MCP servers. In Claude Code:

```sh
claude mcp add --transport http lacultureta https://lacultureta.com/mcp
```

An agent can then search events by date, category, venue, neighbourhood, price or words, get the details of an event, and list the venues. Agents without MCP can use the JSON API. [llms.txt](https://lacultureta.com/llms.txt) explains both. Details: [MCP server and llms.txt](docs/reference.md#mcp-server-and-llmstxt).

The server counts anonymous statistics about its tool calls. The [privacy policy](https://lacultureta.com/privacy) explains what it records.

## Where the events come from

An importer runs on the server every six hours:

- **Donostia Kultura** and **Tabakalera**: read directly from their public agendas, in Spanish and Basque.
- **Kulturklik / Open Data Euskadi**: the open data feed of the Basque Government, filtered to Donostia. It fills gaps in the two direct sources and adds other organisers.
- **Fever**: its events in Donostia, such as the Candlelight concerts, through Fever's official API. It needs credentials from Fever. These events show a "Fever" label.

The importer respects `robots.txt`, waits at least five seconds between two requests to the same site, caches pages and stops when a site asks it to slow down. It merges events that two sources list twice. It skips invalid records without stopping the whole source, and it keeps the previous events when an import fails. Every event links to the original page.

Details: [the importer](docs/reference.md#donostia-kultura-and-tabakalera), [duplicate events](docs/reference.md#duplicate-events) and [the status page](docs/reference.md#importer-status-page).

## Technology

- **Web app:** Next.js 16 (App Router), React 19 and TypeScript. Server-rendered pages and typed JSON routes.
- **Data:** SQLite (better-sqlite3), with the venue catalogue and neighbourhoods of Donostia.
- **Importer:** TypeScript, cheerio and zod. A Python helper (curl_cffi) and an optional headless Chromium are other ways to fetch a page.
- **MCP server:** the official TypeScript SDK (`@modelcontextprotocol/server`), in a Next.js route.
- **Map:** Leaflet and Leaflet.markercluster, with OpenStreetMap tiles.
- **Notifications:** Web Push (VAPID) with a service worker. The site is an installable web app.
- **Analytics:** a Rybbit instance, on the production domain only.
- **Server:** Ubuntu, Caddy and systemd services and timers for the app, the imports, the notifications and the backups.

## Repository layout

```
web/                the application
  src/app/            pages and API routes
  src/components/     discovery cards, map, date range dialog, profiles, notifications
  src/lib/            database, events, dates, profiles, notifications
  src/lib/scrapers/   importers, merging and duplicate detection
  src/data/venues/    venue catalogue (see its README for the licence)
  scripts/            jobs: scrape, notify, duplicates, backup, setup-push
  tests/              tests (node:test)
ops/                deployment script, systemd units and timers, Caddyfile, icon builder
design/             illustration sheets and the app icon, with their prompts
docs/               technical reference and screenshots
```

The other folders at the top level (`app/`, `resources/`, `routes/`, `public/`, `database/` and more) are the original Laravel application from 2017. They stay for reference and are not deployed.

## Development

Use Node.js 22 or 24 LTS.

```sh
npm run setup     # install the dependencies of web/
npm run scrape    # import events into web/data/lacultureta.sqlite
npm run dev       # http://localhost:3100/es or /eu
```

```sh
npm test
npm run typecheck
npm run build
```

Do not point a development or test process at the production database. The [technical reference](docs/reference.md) explains all the settings, the notification rules and the analytics events.

## Deployment

```sh
npm run deploy
```

This builds the app locally, uploads a standalone release to the production server, imports events and restarts the app. If the health check fails, the previous release comes back, when there is one. See [Production server](docs/reference.md#production-server) for the server layout, the timers and how to roll back.

## History

La Cultureta started in January 2017 as a Laravel and jQuery app with swipe cards and events from donostia.eus. In November 2026 it was rebuilt with Next.js, with more sources, profiles, a map and notifications. [What changed](docs/reference.md#what-changed) lists the differences.

## Data and credits

- Events: Donostia Kultura, Tabakalera, [Fever](https://feverup.com/es/san-sebastian) and [Kulturklik / Open Data Euskadi](https://opendata.euskadi.eus/api-culture/?api=culture_events). The events belong to their organisers, and every event links to its source.
- Venues: © Donostiako Udala – Ayuntamiento de Donostia / San Sebastián, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). See [venue data](web/src/data/venues/README.md).
- Map: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

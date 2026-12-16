# Event sources for Gipuzkoa, Bizkaia, Araba and Navarre

A study of how La Cultureta could cover more than Donostia: Gipuzkoa first, then Bizkaia, Araba and Navarre. The numbers come from live checks on 16 December 2026.

## Summary

- **Kulturklik already covers the three Basque provinces.** We use it for Donostia only. Without the Donostia filter, it gives 1,116 upcoming events in Gipuzkoa (565 outside Donostia, in 53 towns), 1,361 in Bizkaia and 478 in Araba. This is the cheapest first step, and it needs no new scraper.
- **Navarre is not in Kulturklik**, and I found no open data feed for its cultural agenda. It needs scrapers of individual agendas, or an agreement with the Government of Navarre.
- **Fever** (now a La Cultureta source, waiting for credentials) also sells events in Bilbao, Vitoria-Gasteiz and Pamplona. The same importer can cover them with other coordinates.
- **Recommended order:** (1) Gipuzkoa through Kulturklik, with an "area" choice in the website and the MCP server; (2) fill the gaps of Kulturklik in Gipuzkoa; (3) Bizkaia and Araba; (4) Navarre.

## What La Cultureta reads now

| Source | Coverage | Access |
| --- | --- | --- |
| Donostia Kultura | Donostia's municipal programme | Public web agenda (JSON-LD) |
| Tabakalera | Tabakalera | Public web agenda (page data JSON) |
| Fever | Fever's events in Donostia | Official MCP API, needs credentials |
| Kulturklik / Open Data Euskadi | Other organisers in Donostia | Open API, filtered to province `20`, town `82` |

The Donostia filter is in `web/src/lib/scrapers/kulturklik.ts` (`requestPage` and `parseItem`).

## Sources by territory

### All three Basque provinces: Kulturklik

The Basque Government's cultural agenda, open to any organiser. The API is `https://api.euskadi.eus/culture/events/v1.0/events/upcoming` ([documentation](https://opendata.euskadi.eus/api-culture/?api=culture_events)). It filters by province (`provinceNoraCode`: `20` Gipuzkoa, `48` Bizkaia, `01` Araba) and by town (`municipalityNoraCode`).

Each record has the town's name and code, the **coordinates of the town centre** (`municipalityLatitude`, `municipalityLongitude`), the venue name (`establishmentEs`), Spanish and Basque texts, prices, opening hours and the organiser's link. It has no venue coordinates.

Upcoming events on 16 December 2026:

| Province | Events | Towns | Largest towns |
| --- | --- | --- | --- |
| Gipuzkoa | 1,116 | 54 | Donostia 551, Zarautz 54, Tolosa 53, Errenteria 52, Arrasate 33, Legazpi 29, Bergara 29, Irun 26, Azpeitia 24, Oñati 19 |
| Bizkaia | 1,361 | 55 | Bilbao 709, Getxo 99, Durango 79, Santurtzi 53, Barakaldo 52, Basauri 40, Portugalete 40, Ermua 28 |
| Araba | 478 | 20 | Vitoria-Gasteiz 409, Amurrio 12, Llodio 11, Salvatierra 9 |

The ten towns around Donostia (Errenteria, Pasaia, Lezo, Oiartzun, Hernani, Lasarte-Oria, Astigarraga, Usurbil, Urnieta, Andoain) have 134 events.

Data quality: Kulturklik depends on what each organiser enters. Some large towns look thin: Irun has 26 events and Eibar 14, although both have busy theatres (Amaia KZ, Coliseo). Some records have errors. For example, a Candlelight concert titled "Vitoria-Gasteiz" is listed at Donostia's Aquarium.

### All territories: commercial sources

- **Fever.** Fever's "San Sebastián" city also lists Bilbao, Logroño and Pamplona. The importer (`web/src/lib/scrapers/fever.ts`) searches around one point and keeps the events of one city. To cover more cities, it needs a list of points and city names instead of one. Same credentials.
- **Ticketmaster Discovery API** ([documentation](https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/)). A free API key. It filters by `countryCode` and `city`. It is useful for large concerts (arenas, festivals). Its documentation does not confirm the coverage of Spain, so test it with a key before building on it.

### Gipuzkoa

- **Kulturklik** (above): the base.
- **Town agendas**, to fill the gaps of Kulturklik. Example: [irun.org/es/agenda](https://www.irun.org/es/agenda) answers normally, with no structured event data, so it needs an HTML scraper. Before writing scrapers, compare each town's own agenda with Kulturklik for a month, and write one only where the gap is large (Irun and Eibar first).
- **Donostia's tourism agenda** ([sansebastianturismoa.eus](https://sansebastianturismoa.eus)). It is WordPress, and its REST API has an `evento` type (`/wp-json/wp/v2/evento`, 6,172 records in all languages). The dates are not in the API fields, so dates need the HTML pages. Low priority: it covers Donostia, which we already cover.
- **Provincial Council of Gipuzkoa** (gipuzkoakultura.eus): the site did not answer, and I found no agenda in Gipuzkoa's open data. To check again.

### Bizkaia

- **Kulturklik** (above): 1,361 events, half of them in Bilbao.
- **Bilbao open data, "Agenda municipal de Bilbao"** ([catalogue record](https://datos.gob.es/es/catalogo/l01480209-agenda-municipal-de-bilbao)): JSON and XML, CC BY 3.0 ES licence, daily updates according to the catalogue (record last changed in May 2024). On 16 December 2026, Bilbao's firewall refused our requests with an error 504. Ask Bilbao's open data team ([bilbao.eus/opendata](https://www.bilbao.eus/opendata)) before building on it.
- **Fever** (Bilbao).

### Araba

- **Kulturklik** (above): 478 events, 409 of them in Vitoria-Gasteiz.
- **Vitoria-Gasteiz, municipal activities** ([catalogue record](https://datos.gob.es/eu/catalogo/l01010590-agenda-de-actividades-culturales-de-la-ciudad)): an RSS feed that works (109 current items; title, link and date). It has few fields, so it is useful mainly to find events that are missing from Kulturklik.
- **Fever** (Vitoria-Gasteiz).

### Navarre

- **Not in Kulturklik.**
- **Government of Navarre open data** ([datosabiertos.navarra.es](https://datosabiertos.navarra.es), CKAN): no events dataset. Searches for "agenda", "eventos culturales" and "cultura" return tourism registers and directories only.
- **Cultura Navarra** (culturanavarra.es, the Government's cultural agenda): answers 403 (blocked) to our requests, although its `robots.txt` does not forbid the agenda. Ask the Department of Culture for a feed; do not work around the block.
- **Pamplona**: the [open data catalogue](https://opendata.pamplona.es/default.htm) has no agenda. The [web agenda](https://www.pamplona.es/actualidad/eventos) is a Drupal page without structured event data: an HTML scraper.
- **Venues and tourism**: [Baluarte](https://baluarte.com/es/programacion) and [Visit Navarra](https://www.visitnavarra.es/es/agenda) answer normally, with HTML only.
- **Fever** (Pamplona) and possibly Ticketmaster (Navarra Arena).

## How to integrate it into La Cultureta

### Data

- Add the town and province to each event (`municipality_code`, `municipality`, `province`). Kulturklik gives them. Each direct source sets its own (for example, Fever from its location text).
- The venue registry covers Donostia only (`web/src/data/venues/donostia-culture.json`). Outside Donostia, show the event on the map at the town centre from Kulturklik, marked as an approximate location. Geocode the venues of the largest towns later.
- Neighbourhoods stay a Donostia filter.
- The duplicate merge works by date, title and link, across sources, so it needs no change. About 3,000 upcoming events instead of 576 is no problem for SQLite.

### Importers

- `kulturklik.ts`: replace the fixed Donostia check with a list of areas (provinces and towns) in the configuration. Read one province at a time (12 pages for Gipuzkoa, 14 for Bizkaia, 5 for Araba). Use the town's name instead of "Donostia" when a record has no venue.
- New direct sources: one module each, like Tabakalera and Fever, with the same rules (`robots.txt`, five seconds between requests, a status page entry).

### Website

- An **area** choice, with Donostia as the default: Donostia, Donostialdea (Donostia and the ten towns around it), Gipuzkoa, and later Bizkaia, Araba and Nafarroa. Save it in the profile (browser storage) and in the address (`area=`), so links keep it. Filters, the map and "today/this weekend" follow it.
- Event details and the event page show "Donostia / San Sebastián" as fixed text (`web/src/components/discovery.tsx`, `web/src/app/[lang]/eventos/[id]/page.tsx`), and so do the calendar file and the structured data. Show the event's town instead.
- Notifications: add the area to the notification choices.
- Later, pages for each town (`/es/gipuzkoa/zarautz`) help people find the agenda in search engines.

### MCP server and llms.txt

- `search_events`: a new `municipality` filter (a town name, like `venue`), and the town in each result. `list_venues`: the venues of the chosen area.
- Update the server's instructions, `llms.txt` and the MCP Registry description (new `version` in `server.json`) when the coverage grows.

### Plan

| Step | What | Rough effort |
| --- | --- | --- |
| 1 | Kulturklik for all of Gipuzkoa; town on each event; area choice in the website and the MCP server | 2 to 3 days |
| 2 | Measure the gaps of Kulturklik in the largest Gipuzkoa towns; a scraper only where the gap is large (Irun, Eibar first) | 1 to 2 days for each source |
| 3 | Bizkaia and Araba through Kulturklik; the Vitoria-Gasteiz feed; Fever for Bilbao and Vitoria-Gasteiz; Bilbao open data when it answers | 2 to 3 days |
| 4 | Navarre: ask the Government of Navarre for a feed; scrapers for Pamplona and Baluarte; Fever for Pamplona | 3 to 5 days, plus the time to get answers |

## Decisions for you

1. The default area, and whether "Donostialdea" is a useful middle step between Donostia and Gipuzkoa.
2. The brand text: the website says "Tu próximo gran plan en Donostia". Keep it for Donostia and add the area name, or change it.
3. Navarre: write scrapers now, or wait for an answer from the Government of Navarre.
4. Who contacts Bilbao's open data team and the Government of Navarre.

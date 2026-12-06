# Places, photos, bubble tea, "similar places" — research (2026-12-06)

Goal (0.9.0): search a place to go → suggest similar places on the map; bubble-tea finder; user-added "want to go" places; more photos on the map. Static Firebase site, no login, no paid API.

## Decisions (owner, 2026-12-06)
- Photos: **open licences only** (CC0, CC BY, CC BY-SA, public domain) with author + licence + source link, as in `assets/img/credits.json`. Commercial travel sites (Klook, KKday, TripAdvisor, Trip.com, blogs): take name/coords/link only, **never images**. Existing `remote` reference images stay as they are; add no new ones.
- User places: stored on the device (localStorage, like `ghim.saved.v1`) + export/import JSON file. No cloud, no login.
- Ships in 0.9.0, after 0.8.0 (T-008b → T-010) is out.

## How others do it
| Project | Add place | Photos | Map | Storage | Notes |
| --- | --- | --- | --- | --- | --- |
| TREK (mauriceboe/TREK, AGPL-3.0) | Search own "Places index" + OpenStreetMap (no key); Google Places/Amap with key; import Google Maps lists/links; drop a pin | Wikipedia / Wikidata / Wikimedia Commons; user can set a custom image | Leaflet or MapLibre, OpenFreeMap tiles (no token) | SQLite/Postgres; GPX/ICS export; public read-only page | "Explore": nearby by category, own index with **Overpass as fallback**. https://github.com/mauriceboe/TREK |
| TRIP (itskovacs/trip) | not stated | not stated | not stated | Docker volume | Minimal POI map + filters. https://github.com/itskovacs/trip |
AGPL: read for ideas only, copy no code.

## Sources we will use
| Need | Source | Licence / limits | Verified? |
| --- | --- | --- | --- |
| POIs (attractions, cafés, bubble tea, books, records, markets, museums, viewpoints) | OpenStreetMap via Overpass, **built offline into a static JSON snapshot** (never queried from the page) | ODbL: show "© OpenStreetMap contributors" | 2026-12-06: overpass-api.de and 2 mirrors returned 502 "at capacity" → the builder needs retry with exponential backoff + mirror list, and must keep the last good snapshot on failure |
| Bubble tea tagging | `cuisine=bubble_tea` (usually `amenity=cafe`, sometimes `amenity=fast_food`), `drink:bubble_tea=yes`; in Taiwan many shops are tagged `shop=beverages` | wiki.openstreetmap.org/wiki/Tag:cuisine=bubble_tea | wiki yes; Taipei count not measured (Overpass down) |
| Photos for POIs | Wikidata `P18` image / `wikidata=*` tag on the OSM object → Commons file → `extmetadata` (LicenseShortName, Artist) via the Commons API; keep only CC0/CC BY/CC BY-SA/PD | per file | method used by TREK; not yet run here |
| Place search box | Local snapshot first (offline, instant); fallback Photon (photon.komoot.io, OSM-based, no key) limited to the Taiwan bbox, debounced ≥ 400 ms | fair use, no bulk | not yet run |
| Taiwan Tourism open data (data.gov.tw/dataset/7777, TDX) | Attractions/restaurants with `Picture` fields; Open Government Data License v1.0 | **picture rights unclear** (third-party photographers); TDX needs registration and may become paid → do not use photos until the licence of the picture fields is confirmed | no |

## "Similar places" without an LLM
Score each snapshot POI against the chosen one: same app category (+3), shared OSM tags such as `cuisine`, `tourism`, `historic`, `shop` (Jaccard × 3), distance decay (`1 / (1 + km)`), +0.5 if it has an open photo or Wikidata. Return the top 8, drawn as a separate marker layer with a "Tương tự" list. Runs in the browser in < 50 ms for ≤ 5 000 POIs.

## Verified lessons (agents: read BEFORE any web search)
| Date | Source | Finding | Verified? |
| --- | --- | --- | --- |
| 2026-12-06 | Overpass public servers | Often 502 at capacity; one bbox query for Taipei failed on 3 servers. Build offline, backoff, keep last snapshot. Send a generic User-Agent. | yes |
| 2026-12-06 | TREK README | Photos from Wikidata/Commons, Explore uses Overpass fallback, OpenFreeMap tiles need no token. | yes |

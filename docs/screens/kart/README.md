# The map comparison (M2 step 12, #55, D16)

The same scene in each option, taken on «iPhone 17» (default text size) on 2026-12-07/08 with the
local API: a 1 km place «E2E kart» at Tøyen skole, on Nytt sted, and on Hendelse with the test
incident `e2e-kart` (±200 m, 500 m north-east). Each screenshot is cropped to the map. All six side
by side: `sammenligning.png` (today, A, B from left to right; Nytt sted on top).

| | Nytt sted | Hendelse |
|---|---|---|
| **Today:** Kartverket `topograatone` | `0-grey-nytt-sted.png` | `0-grey-hendelse.png` |
| **A:** Kartverket `topo` | `1-topo-nytt-sted.png` | `1-topo-hendelse.png` |
| **B:** OpenFreeMap, Kring's own style | `2-ofm-nytt-sted.png` | `2-ofm-hendelse.png` |

C (MapTiler, Stadia, or Protomaps hosted by us) was not drawn: it is only for the case where B looks
right but OpenFreeMap doesn't fit. B's style uses the OpenMapTiles schema, which MapTiler also
serves, so moving B to MapTiler would change the source URL and add a key, not the style.

## The points

| | Today (grey) | A: Kartverket `topo` | B: OpenFreeMap + Kring style |
|---|---|---|---|
| **The place circle (teal)** | Clear. | Readable, but teal meets red roads, orange built-up areas and blue water. | Clearest: the only strong colour on the map. |
| **The incident ring (brown)** | Clear. | Weak: it sits on orange-brown built-up areas and next to red roads of nearly the same tone. | Clear, also where it falls on a park. |
| **PrecisionBadge colours** (teal tint, severe tint) | Fine beside the map. | The map's orange and red come close to the severe tint. | Fine: the map has no warm colours except pale yellow on motorways. |
| **Labels** | Raster: drawn into the tiles at a fixed size, large and partly cut at the tile edges; they don't follow the app's text size. | As grey. | Vector: crisp, drawn by the app, placed so they don't collide. At the small maps' zoom (about 12.7 for 1 km) the tiles carry district names, not street names; zoom in on the full-screen map and street names and buildings appear. Font Noto Sans (served by OpenFreeMap), not Inter. |
| **Looks like FINN** | No colour. | Topographic paper map; busy. | Close in feel: light land, white streets, soft green and blue. |
| **Terms** | CC BY 4.0, commercial use allowed. Geovekst data at zoom 12+: show through the service as it is; no bulk download, offline packs, prefetching or re-hosting. | Same as grey. | Free, commercial use allowed. «No limits on the number of map views or requests». Automated collection is forbidden except user-started offline downloads (max 3,000 tiles / 50 MB each). |
| **Limits at beta and M4 volume** | None published, no key. | Same. | None on views or requests. No SLA; the operator «may discontinue it at any time without notice». |
| **What the provider sees** (§8.8) | Kartverket (Norway): the IP address and the tiles, so the map area around each place shown. | Same. | OpenFreeMap (Hyperknot Software Kft., Hungary; servers at Hetzner in Germany and Finland), through **Cloudflare** (the tile responses come from Cloudflare's Oslo edge): the IP address and the map area. OpenFreeMap's access logs have no IP address; error logs may have the IP and URL, deleted after 7 days. Cloudflare's own processing applies. |
| **Attribution** | «© Kartverket», linked to kartverket.no. | Same. | «© OpenMapTiles © OpenStreetMap» on the map, linked to openstreetmap.org/copyright. A link to openfreemap.org is asked for but optional; it can go in Innstillinger › Om. |
| **Cost** | 0 | 0 | 0 (donations welcome) |
| **Freshness** | Kartverket's update cycle. | Same. | OpenStreetMap data, rebuilt about weekly (the build in use: 2026-11-22). |
| **Fallback if the provider goes away** | — | — | Switch `MAP` in `mobile/lib/tiles.ts` back to Kartverket (one line, kept in the code), or move the same style to MapTiler. |

## The pick

You picked B on 2026-12-09 (D16). It is in spec §8.1 and §8.8.

## My recommendation

B. It is the only option where the place circle and the incident ring stay the strongest colours on
screen, which is what M1 D11 chose greyscale for, and it adds the colour you asked for. A makes the
ring harder to see, because its built-up areas and roads use the same warm tones as `severe`.

The cost of B: a second company (and Cloudflare) sees the IP address and map area, outside Norway
but inside the EU/EEA, with Cloudflare as a US company. The privacy policy (step 13) has to name
them. And it has no SLA, so the Kartverket option stays in the code as the fallback.

## The full-screen map

Both options get it the same way. `full-b.png` shows it with B, on Hendelse: at the default text
size, zoomed in with a double tap, and at the largest text size. The close button, the place name,
«Tilbake til stedet» and the credit stay clear of the circle and the ring.

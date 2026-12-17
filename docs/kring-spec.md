# Kring — Product brief, analysis & build specification

**Calm, place-based alerts from the Norwegian police log (Politiloggen)**
v0.1 · 11 November 2026 · name «Kring» (decided 2026-11-14; the v0.1 working name was «stedSafe»; not yet checked for trademark)

Bundle contents: this file · `screens/` (prototype screenshots + static HTML) · `research/presisjonstest.py` (v4 reference geocoder)

### What this document is

A complete rundown of the Kring idea written from the perspective of a product manager and startup advisor, and a build specification precise enough to hand to a coding agent. It consolidates the research, the precision test of the police-log data, the competitive scan and the chosen prototype design (direction A).

> **How to read it**
>
> **Sections 1–6** explain why and what: summary, problem, market, data findings, strategy, MVP scope.  
> **Sections 7–9** are the normative build spec. Words in capitals (MUST, SHOULD, MAY) are requirements.  
> **Sections 10–15** cover go-to-market, business model, risks, KPIs, roadmap and open questions.  
> **Appendices** hold reference data: full test tables, parsing rules, test fixtures, glossary, sources.  

> **For the coding agent: start here**
>
> - Read section 8 (Architecture) and section 9 (Geocoding & classification) first; they are the core.
> - The reference implementation of the geocoder is `research/presisjonstest.py` (v4). Port its logic; do not reinvent it. Appendix C lists fixtures it must pass.
> - Politiloggen field names are NOT officially documented. Inspect a live response before writing parsers and keep parsing defensive (section 8.3).
> - Never cache failed external lookups. Never push the same event twice to the same place.

## Contents

- [1. Executive summary](#1-executive-summary)
  - [Verdict](#verdict)
  - [What to build first](#what-to-build-first)
  - [Biggest risks](#biggest-risks)
  - [Next 6 weeks in one line](#next-6-weeks-in-one-line)
- [2. Problem & users](#2-problem--users)
  - [2.1 The problem](#21-the-problem)
  - [2.2 Target users](#22-target-users)
  - [2.3 What «good» looks like for the user](#23-what-good-looks-like-for-the-user)
- [3. Market & competition](#3-market--competition)
  - [3.1 Where Kring wins](#31-where-kring-wins)
  - [3.2 Honest assessment](#32-honest-assessment)
- [4. Data foundation & precision analysis](#4-data-foundation--precision-analysis)
  - [4.1 Sources](#41-sources)
  - [4.2 Method](#42-method)
  - [4.3 Results (v4)](#43-results-v4)
  - [4.4 Manual review of street matches](#44-manual-review-of-street-matches)
  - [4.5 What cannot be placed (18 %)](#45-what-cannot-be-placed-18-)
  - [4.6 Product implications](#46-product-implications)
- [5. Product strategy](#5-product-strategy)
  - [5.1 Positioning](#51-positioning)
  - [5.2 Product principles](#52-product-principles)
  - [5.3 Explicit non-goals for the MVP](#53-explicit-non-goals-for-the-mvp)
- [6. MVP scope (product requirements)](#6-mvp-scope-product-requirements)
  - [6.1 Templates](#61-templates)
  - [6.2 Normative event rules](#62-normative-event-rules)
- [7. UX & design specification (direction A)](#7-ux--design-specification-direction-a)
  - [7.1 Design tokens](#71-design-tokens)
  - [7.2 Components](#72-components)
  - [7.3 Screens](#73-screens)
  - [7.4 Notification copy rules](#74-notification-copy-rules)
  - [7.5 Accessibility](#75-accessibility)
  - [7.6 Prototype screens (guidance only)](#76-prototype-screens-guidance-only)
- [8. Technical architecture](#8-technical-architecture)
  - [8.1 Stack](#81-stack)
  - [8.2 Components & data flow](#82-components--data-flow)
  - [8.3 Politiloggen ingestion](#83-politiloggen-ingestion)
  - [8.4 Database schema](#84-database-schema)
  - [8.5 Matching query](#85-matching-query)
  - [8.6 REST API (v1)](#86-rest-api-v1)
  - [8.7 Notifications](#87-notifications)
  - [8.8 Privacy & security](#88-privacy--security)
  - [8.9 Repository layout](#89-repository-layout)
- [9. Geocoding & classification specification](#9-geocoding--classification-specification)
  - [9.1 Pipeline](#91-pipeline)
  - [9.2 Place-name rules](#92-place-name-rules)
  - [9.3 Text parsing rules](#93-text-parsing-rules)
  - [9.4 External-call hygiene](#94-external-call-hygiene)
  - [9.5 Quality gates (CI)](#95-quality-gates-ci)
  - [9.6 Re-geocoding stored events](#96-re-geocoding-stored-events)
- [10. Go-to-market](#10-go-to-market)
- [11. Business model & costs](#11-business-model--costs)
- [12. Risks & mitigations](#12-risks--mitigations)
- [13. Success metrics](#13-success-metrics)
- [14. Roadmap & milestones](#14-roadmap--milestones)
- [15. Open questions](#15-open-questions)
- [Appendix A · Precision test details](#appendix-a--precision-test-details)
- [Appendix B · Category mapping & UI strings](#appendix-b--category-mapping--ui-strings)
- [Appendix C · Geocoder test fixtures](#appendix-c--geocoder-test-fixtures)
- [Appendix D · Glossary](#appendix-d--glossary)
- [Appendix E · Sources](#appendix-e--sources)

---

# 1. Executive summary

**Kring** turns the Norwegian police operations log (*Politiloggen*) into calm, precise alerts for the specific places a person cares about: a child's school, home, the cabin, the office. The official Politiloggen app only lets users follow a whole police district or municipality, which in Oslo means a steady stream of irrelevant traffic messages. Users have asked for map views and alerts near a location; independent competitors already offer radius alerts (Politipuls on iOS, Sivil on iOS and Android), but none lets a user save several named places or shows how precise a placement is (updated 2026-11-17, §3).

| **63 %** | **28 %** | **~2 / day** | **0 kr** |
|---|---|---|---|
| of relevant Oslo incidents placeable within ~1 km | placeable within 500 m (street level) | non-traffic incidents in all of Oslo, so alerts per place are rare | data cost: Politiloggen and Kartverket are open (NLOD) |

## Verdict

**Worth building as a focused MVP.** The demand is visible, the data is free and good enough for *neighbourhood-level* alerts, and the competitive bar is low on experience. The idea is not defensible on data (anyone can call the same API), so the advantage must come from a better, calmer and more trustworthy product, speed of execution, and Android plus iOS from day one.

## What to build first

- Named places created from templates (Skole, Hjem, Hytte, Jobb, Annet), each with radius, categories and a time window.
- **1 km as the default radius**. Below 1 km, only street-level incidents count, and the app says so.
- Honest precision on every incident: *Gatenivå*, *Nabolag* or *Bydel*.
- Push **only** for serious incidents inside a place; everything else goes into a weekly digest.
- Planned traffic controls are filtered out; traffic is off by default for schools.
- Expo (iOS + Android), FastAPI, PostgreSQL + PostGIS, Expo Push. No user accounts.

## Biggest risks

- **Platform risk:** the police could add radius alerts to their own app, or change the unversioned API.
- **Precision ceiling:** about 1 in 4 incidents can be placed at street level; 18 % cannot be placed at all.
- **Fear dynamics:** crime-alert apps (e.g. Citizen) are criticised for creating anxiety. Calm design is a requirement, not a style choice.
- **Privacy:** a child's school plus a home location is sensitive. Data minimisation and easy deletion are mandatory.

## Next 6 weeks in one line

Interview 3–5 parents with the prototype while building the ingestion + geocoding backend; ship an internal build with push in week 4; closed beta with 20–30 Oslo users in week 6.

# 2. Problem & users

## 2.1 The problem

- Politiloggen is the police's primary channel for live incident information, but its app filters only by police district or municipality plus category. For Oslo that is far too coarse: a parent who cares about one school gets the whole city.
- Police messages carry no coordinates. Location is a free-text `area` field (e.g. «Grünerløkka», «E6 Furuset») plus street names inside the message text.
- Generic «crime near you» apps tend to maximise engagement through fear. People want awareness without anxiety.

## 2.2 Target users

| Segment | Job to be done | Priority |
|---|---|---|
| **Parents** (school, kindergarten, after-school) | «Tell me if something serious happens near my child's school during school hours, and nothing else.» | Primary |
| **Residents** (home, rental property) | «Let me know about break-ins, fires or violence in my neighbourhood.» | Primary |
| **Cabin owners** | «I'm not there. Tell me about break-ins and fires near the cabin.» | Secondary |
| **Commuters** | «Is something blocking my route today?» (needs road data; v2) | Later |
| **Home buyers** | «What has happened in this area over the past year?» (history view; v2) | Later |
| **Organisations** (FAU, housing co-ops, cabin associations) | Shared alerts for a school or estate (B2B; later) | Later |

## 2.3 What «good» looks like for the user

- Setting up a place takes under 30 seconds.
- Before saving, the user sees roughly how many alerts that place would have produced in the last 30 days.
- A push arrives within ~2 minutes of the police publishing, and only when it matters.
- Every incident says how precisely it is placed and why the user received it.
- A quiet week is reported as «Rolig», which is reassuring rather than empty.

# 3. Market & competition

*Snapshot from web research on 11 November 2026, updated 17 November 2026 (Sivil, Hendelseslogg and TryggeVeier added; Politiloggen and Politipuls re-checked). Ratings and features change; re-check before launch.*

| Product | Area model | Alerts | Notes |
|---|---|---|---|
| **Politiloggen** (Politiet, official) | Police district or municipality + category | Push per district/municipality | Free, no login, iOS + Android. App Store NO shows ~11k ratings, 4.7, No. 3 in News. Reviews ask for a map, «alerts only near my GPS position» and English. Latest version 1.8.1 (3 Nov 2026): no map, radius or location feature in any recent release note. |
| **Politipuls** (independent, solo developer) | Map, municipality pages, radius around a chosen centre; up to 20 municipalities | Push by district / municipality / radius | Web + iOS, launched May 2026, 5 ratings. Adds road data from Statens vegvesen; open read-only API. Founder test (11 Nov): no visible way to set own radius, weak UI/UX. By 17 Nov the App Store listing says radius alerts store a chosen centre and radius, and it shipped four versions in three weeks (1.0.13–1.0.16: Alerts tab, rebuilt notifications). No Android app found. |
| **Sivil** (Sivil AS) | Live map + radius around the user's position; the user sets the distance | «Proximity notifications» near the user | iOS + Android, BankID login, free. Shows events from authorities (sources not named); user posts with comments added in 1.0.1. 1.0.0 on 31 Mar 2026, 1.0.1 on 21 Oct 2026; too few ratings to show. Not confirmed: whether places other than the current position can be saved. Closest direct competitor. |
| **Hendelseslogg** (hendelseslogg.no) | Map, filter by municipality | Unknown | Web map of Politiloggen in near real time. Maker and features unknown (client-rendered page). |
| **TryggeVeier** | Route and driving direction | Push on or near the route | iOS + Android traffic app with a Politiloggen tab, CarPlay/Android Auto. Paused in Nov 2026, aims to return before New Year. Adjacent. |
| **Allemannsdata** | Place-name search incl. sub-areas | None (developer tool) | MCP server wrapping Politiloggen for AI agents. |
| **Politikontroller** | Location-based | Push near location | Crowdsourced police checks, 500k+ Norwegian drivers. Adjacent; proves demand for location-based police info. |
| **Poliskollen** (Sweden) | Region + incident type | Push | Map, AI assistant and gamification; Pro subscription. |
| **Brottsplatskartan** (Sweden) | Map + area | Home Assistant sensor | Shows enthusiasts automate area tracking. |
| **Nabohjælp** (Denmark) | Up to two addresses (e.g. home + summer house) | Neighbour warnings | ~290k users; piloting police burglary data in the app. |
| **Citizen / Ring Neighbors** (US) | GPS radius | Real-time push | Large, but widely criticised for creating a «culture of fear». |

## 3.1 Where Kring wins

| Dimension | Politiloggen | Politipuls | Sivil | Kring (target) |
|---|---|---|---|---|
| Unit of interest | District / municipality | Municipality / radius around a chosen centre | Radius around current position | **Several named places** with templates |
| Precision shown | No | Partly (location field) | No | **Always**, as Gatenivå / Nabolag / Bydel |
| Noise control | Category filter | Category filter | Distance only (as far as shown) | **Severity-gated push**, time windows, weekly digest, control filter |
| Platforms | iOS + Android | iOS (+ web) | iOS + Android | iOS + Android (iOS only through M2, §6) |
| Tone | Neutral feed | Data/map | Local events + user posts | **Calm by design** |

## 3.2 Honest assessment

- «Radius alerts from Politiloggen» alone is no longer novel. Differentiation is **experience and trust**: templates, honest precision, calm notifications.
- Platform is no longer a differentiator (updated 2026-11-17): Sivil is on iOS and Android, and Politipuls now lets users set the centre of a radius. What no competitor shows today is several saved, named places, the precision of each placement, and push limited to serious incidents. If Sivil adds saved places, the overlap with Kring becomes large.
- No data moat. Defensibility comes from habit (places set up, digest read weekly), brand trust, and later from improved geocoding and multi-source coverage.
- The police adding a radius option is the main existential risk. Mitigation: be meaningfully better (multi-place, templates, digest, precision UX) and add sources the police app will not (roads, weather warnings).

# 4. Data foundation & precision analysis

## 4.1 Sources

| Source | Use | Access |
|---|---|---|
| Politiloggen API `api.politiloggen.politiet.no` | Incidents (threads of messages) | Open, NLOD 2.0, no key. Undocumented field names; format may change without notice. |
| Kartverket address API `ws.geonorge.no/adresser/v1` | Street → address points; exact addresses | Open, no key |
| Kartverket place-name API `ws.geonorge.no/stedsnavn/v1` | Area names → point + object type | Open, no key |
| Kartverket kommuneinfo API `ws.geonorge.no/kommuneinfo/v1` | Municipality name → number (needed outside Oslo) | Open, no key |

## 4.2 Method

A research script (`presisjonstest.py`, four iterations) fetched every Politiloggen thread in the API's `LastQuarter` window ending 11 Nov 2026, kept the 424 threads in Oslo municipality, and tried to place each incident with Kartverket data. Each placement gets an **uncertainty radius**: measured for streets (90th percentile distance from the centroid of the street's address points), fixed for exact addresses (25 m), computed from the gap between the two streets for crossings, and assumed per object type for place names. 28 planned traffic controls were identified and excluded, leaving **396 incidents**.

## 4.3 Results (v4)

| Placement method | Count | Share | Typical uncertainty |
|---|---|---|---|
| Exact address (street + house number) | 4 | 1 % | 25 m |
| Crossing of two streets | 12 | 3 % | 75–150 m |
| Street from area field | 24 | 6 % | measured per street |
| Street from message text | 77 | 19 % | measured per street |
| Long street limited to area | 14 | 4 % | ~500–900 m |
| Place name from area field | 195 | 49 % | assumed by type (mostly 1 km) |
| Municipality only (not placeable) | 70 | 18 % | n/a |

| Uncertainty ≤ | 300 m | 500 m | 1 000 m | 2 000 m |
|---|---|---|---|---|
| Share of 396 incidents | 21 % | 28 % | 63 % | 75 % |

| Category | Incidents | ≤ 500 m | ≤ 1 000 m |
|---|---|---|---|
| Trafikk | 195 | 23 % | 57 % |
| Brann | 66 | 44 % | 77 % |
| Voldshendelse | 42 | 31 % | 71 % |
| Ro og orden | 26 | 27 % | 54 % |
| Andre hendelser | 22 | 32 % | 64 % |
| Savnet | 21 | 5 % | 62 % |
| Tyveri | 10 | 50 % | 80 % |
| Others (Innbrudd, Ulykke, Skadeverk, …) | 14 | small samples | small samples |

## 4.4 Manual review of street matches

All 127 street-from-text matches from v3 were read by hand. The street name was right in roughly **95 %** of cases. The real problem was long streets: placing «Trondheimsveien 33» at the centroid of an 8 km road gave ±5.7 km. v4 fixed this with exact house numbers, crossings, and limiting long streets to the part near the area named in the area field. The ~6 genuine errors came from streets mentioned as a direction («avkjøringsrampen mot Maridalsveien»), multi-location announcements, and truncated names («Nedre Kalbakkvei» → «Kalbakkvei»); all are handled in v4.

## 4.5 What cannot be placed (18 %)

- No area field at all (16 incidents).
- Road-only messages: «E6», «Rv4», «E18 Bygdøylokket», «Ring 3 Økern» (~14). Better served by road data (Statens vegvesen DATEX II) later.
- Names spelled differently from the official register, e.g. «Majorstua» vs «Majorstuen», «Bryn», «Alfaset». Fixable with an alias table.
- Places outside Oslo municipality (Lysaker, Hosle in Bærum). Needs per-event municipality lookup.

> **Caveats**
>
> - The «≤ 1 km» figure depends on an assumption: 104 incidents placed on a *tettbebyggelse* name (e.g. Furuset) were given 1 000 m uncertainty. Real-world feedback should calibrate this.
> - One quarter, one municipality, one reviewer. Treat numbers as ±5 percentage points.

## 4.6 Product implications

- Promise neighbourhoods, not street corners: default radius 1 km; street level is a bonus.
- Small radii (< 1 km) MUST only count street-level incidents and MUST say so in the UI.
- Fire and violence, the categories parents care about most, are the best placed (≈ 70–77 % within 1 km).
- Volume is low: ~4.3 incidents/day in all of Oslo, ~2.2/day excluding traffic. A 1 km circle sees only a few per month. Design for quiet weeks.

# 5. Product strategy

## 5.1 Positioning

*For parents and residents who want to know when something serious happens near the places they care about, Kring is a calm alert app that turns the police log into precise, place-based notifications. Unlike the official Politiloggen app, it follows named places instead of whole municipalities, says honestly how precise each incident is, and only interrupts you when it matters.*

## 5.2 Product principles

| Principle | What it means in practice |
|---|---|
| **Calm by default** | Push only for serious incidents; digest for the rest; «Rolig» is a first-class state; no red sirens, no counters that reward checking. |
| **Honest precision** | Every incident carries a precision tier and uncertainty. Never draw a precise pin for an imprecise location. |
| **Place first** | The home screen is a list of the user's places with status, not a city-wide feed. |
| **Source-faithful** | Show police text as published, with time stamps and NLOD attribution. Never rewrite facts. |
| **Privacy by design** | No accounts, minimal data, one-tap delete, no names of children, no tracking SDKs. |
| **No crowd content** | No comments, user reports or person descriptions, which avoids the profiling problems seen in Neighbors-style apps. |

## 5.3 Explicit non-goals for the MVP

- No user accounts, social features or comments.
- No live GPS «near me» tracking: places are fixed points, chosen by the user.
- No incident data from other sources (roads, weather, transit) yet; the architecture must allow it.
- No monetisation in v1.

# 6. MVP scope (product requirements)

Platforms: iOS and Android via Expo (decided 2026-11-15: iOS only for the M1 internal build and the M2 beta; Android is decided at the end of M3, see §14). UI language: Norwegian Bokmål. Launch market: Oslo (the pipeline MUST handle any municipality; marketing starts in Oslo).

| ID | Feature | Pri. | Acceptance criteria |
|---|---|---|---|
| F1 | Create / edit / delete place | P0 | Search address or place (Kartverket), or drop a pin; choose template; label ≤ 40 chars; save in < 30 s; delete removes it server-side immediately. |
| F2 | Templates | P0 | Selecting a template sets categories and time window (table 6.1). User can override. |
| F3 | Radius + preview | P0 | Slider 300–2 000 m, step 100, default 1 000. Shows real count of matching incidents in last 30 days, hidden-traffic count, and the small-radius note when < 1 000 m. |
| F4 | Home overview | P0 | One card per place: label, template, radius, window, status («Rolig siste 7 dager» or «N ny»), newest incident with precision badge and distance. |
| F5 | Incident detail | P0 | Map with place circle + incident point/uncertainty ring; category; status; precision tier + explanation; «Hvorfor fikk jeg dette?»; all police updates with times; source line. |
| F6 | Push alerts | P0 | Only when rules in 6.2 say so; delivered ≤ 2 min after ingestion; tapping opens F5; never twice for the same place + incident. |
| F7 | Weekly digest | P1 | Sunday 18:00 Europe/Oslo push + in-app view: per place counts, severe count, imprecise-nearby count; sent even in quiet weeks. |
| F8 | Noise filters | P0 | Planned traffic controls never shown; «Trafikk» off by default for Skole/Hjem/Hytte/Jobb. |
| F9 | Settings & privacy | P0 | Toggle push; delete all data; privacy policy; source & licence screen. |
| F10 | «Feil plassering?» feedback | P1 | One tap on F5 logs event id + place id; used to tune the geocoder. |
| F11 | Family sharing, commuter routes, SEO pages, extra sources | P2 | Out of MVP; keep schema extensible. |

- (decided 2026-11-13) Places can be created anywhere in Norway. Incidents exist only for the ingested area (Oslo and Akershus in M1), so for a place outside it, Nytt sted says «Vi dekker foreløpig Oslo og Akershus».
- (decided 2026-11-13) A device can have at most 10 places, to stop abuse. A lower free limit (§11) is a later premium decision.
- (decided 2026-12-02, M2 D3, D9, D11) **F7, the weekly digest:**
  - The counts cover the 7 days ending Sunday 18:00 in the device's tz (§8.7). F7's «Europe/Oslo» is the default tz, so for the Oslo beta they are the same. The week is the ISO week of that Sunday.
  - One digest per device, summing its covered places. Places outside the ingested area are left out, since «rolig» for them would be misleading. District notices are not counted. «Hendelser» in the digest counts matched incidents only; severe and imprecise-nearby are given beside it.
  - The in-app view is a week screen, opened by «Se hele uken» on Hjem's digest card and by the digest push (§7.3). It lists, per place, the matched, severe and imprecise-nearby counts, and each place opens its 30-day list.
- (decided 2026-12-02, M2 D4) **F9, push switches:** Settings has two device-wide switches, «Varsler om alvorlige hendelser» and «Ukesammendrag», stored on the server. The per-place push switch stays, and an alert needs both the place's and the device's switch on. The digest switch doesn't depend on the per-place switches.
- (decided 2026-12-02, M2 D6) **F10** is built in M2, on Hendelse, so the «Feil plassering?» rate in §13 can be measured in the beta.

## 6.1 Templates

| Template | Default categories | Push time window |
|---|---|---|
| Skole | Vold, Brann, Savnet, Ro og orden | Weekdays 08:00–16:00 |
| Hjem | Innbrudd, Brann, Vold, Ro og orden | All day |
| Hytte | Innbrudd, Brann | All day |
| Jobb | Vold, Brann | Weekdays 07:00–17:00 |
| Annet | All except Trafikk | All day |

## 6.2 Normative event rules

**Precision tier** from uncertainty `u` (metres): **gate** if u ≤ 500 · **nabolag** if 500 < u ≤ 1 500 · **bydel** if u > 1 500 or no point. `u` is rounded half-up to whole metres before it is stored, and the tier is computed from the stored integer (decided 2026-11-12).

**Match** (incident counts for a place) when ALL hold:

1. Incident category is in the place's categories and the incident is not a planned control.
2. distance(place.center, incident.point) ≤ place.radius.
3. Tier is **gate** or **nabolag**, at any radius.

- (decided 2026-12-15, #63) A **nabolag** incident matches at every radius; before, it needed a radius of at least 1 000 m. Incidents the police log by a place name («Grønland», u = 1 000 m) are more than half of those in Oslo, and they vanished from smaller places altogether. The 1 000 m rule now applies to the push only (below).

**Imprecise nearby** (digest only, never push): tier **bydel** and the uncertainty circle overlaps the place circle, i.e. distance ≤ radius + u.

- (decided 2026-11-13) Town-level placements (tier **bydel** with a point, such as a town at ±2 500 m) follow these rules unchanged. They never match and never push. In the app they appear in a place's incident list only as imprecise nearby. Municipality-only events (no point) are not listed for any place. They only add to the count on the place card that says some incidents give only a district or larger area (the *Jobben* card in §7.6), counted over the place's municipality.

**Push** when the incident matches AND its tier is **gate**, or **nabolag** with a place radius ≥ 1 000 m (decided 2026-12-15, #63) AND it is **severe** AND the first police message is ≤ 30 min old at detection AND the first message time is inside the place's time window AND the place has fewer than 3 pushes today. Otherwise it goes to the digest. Updates to a thread never re-push.

- (decided 2026-12-16, M2 D18, #60) One exception: when a thread update makes an incident **severe** that wasn't when the notifier handled it, it is a push candidate again. «Detection» is then the time of that update, and the first police message may be up to 3 hours old in place of 30 min; the other rules apply unchanged. The title starts «Oppdatering: », as in «Oppdatering: Vold ca. 300 m fra Hjemme». A place, and a device, gets at most one push per incident, so later ups and downs never push again. District notices are not affected.

- (decided 2026-11-13) «At detection» means when the worker first stored the event (`events.ingested_at`, added in M1). «Today» for the 3-push limit is the calendar day in the device's tz, as for the time window.
- (decided 2026-12-02, #19) **One push per device.** When several places on the same device qualify for a push for the same incident, the device gets one push, for the qualifying place nearest the incident (on a tie, the oldest place). The other places still count the incident as matched. A place at its daily limit, or outside its time window, doesn't block the push: it goes to the next nearest place that qualifies.

**Severe** (v1 heuristic, tune in beta): category in {Brann, Voldshendelse, Savnet, Redning, Ulykke} OR text contains any of: `kniv, skudd, skyt, våpen, eksplosjon, evakuer, ran, trusselsituasjon, gissel`. Category Trafikk is severe only if the text contains `alvorlig skadd, omkommet, påkjørt barn`. Both keyword lists match case-insensitively at the start of a word, so stems work («skyt» → skyting) but «ran» does not match inside «brannvesenet» (decided 2026-11-12).

# 7. UX & design specification (direction A)

The chosen direction is **A: soft cards**, with deep teal as the accent. The interactive prototype (private to the founder) lives at `claude.ai/artifact/DGFiKYVJU8We7ut2o3zhLW`. Direction B («Loggbok») is parked; the notification copy rules from B are adopted here.

## 7.1 Design tokens

| Token | Value | Use |
|---|---|---|
| color.bg | `#F5F6F3` | App background |
| color.surface | `#FFFFFF` | Cards |
| color.border / border.strong | `#E2E5E0 / #C9CFC8` | Card borders / inputs, unselected chips |
| color.ink / ink2 / muted | `#16201C / #33433B / #5B6660` | Text levels (muted passes 4.5:1 on bg) |
| color.accent | `#007F82` | Primary buttons, selected chips, Gatenivå badge, map circles |
| color.accentStrong | `#00676A` | Accent-coloured TEXT on tints and links (5.9:1 on tint) |
| color.accentTint | `#E3F2F2` | «Hvorfor…» box, digest card, selected category chips |
| color.severe / severeTint | `#A4501A / #FBEDE3` | Severe category label and «N ny» badge only |
| color.calmTint | `#F2F4F1` | «Rolig» status rows |
| radius | `card 18 · inner 12 · button 14 · badge 6 · chip 999` |  |
| spacing | `screen 20 · card padding 16 · stack gap 16 / 12` |  |
| font.body | `Inter 400/500/600/700` | Body, labels |
| font.display | `Space Grotesk 600/700` | Screen titles, big numbers |

## 7.2 Components

| Component | Spec |
|---|---|
| PlaceCard | Icon tile 40×40 (accentTint bg, accent stroke icon) · label 16/600 · meta 13 muted «Kampen · 1 km · hele døgnet» · optional «N ny» severe badge · status row (calm or incident row). |
| IncidentRow | Category icon · title 14/600 · PrecisionBadge · «ca. 150 m unna · 08:23». Severe incidents use severeTint background. |
| PrecisionBadge | **Gatenivå**: filled accent, white text · **Nabolag**: white with 1.5 px accent outline, accent text · **Bydel**: white with 1.5 px dashed grey outline. Differ by shape/fill, not only colour. |
| TypeChip / CategoryChip | ≥ 40 px tall; selected = accent fill (type) or accentTint + check (category); aria-pressed / accessibilityState.selected. |
| RadiusSlider | 300–2 000 m, step 100; live label «1,0 km» / «700 m»; map circle updates live. |
| InfoNote | Dashed 1 px border, info icon, 13 px text. Used for the small-radius warning. |
| PrimaryButton | Height 52, radius 14, accent fill, white 16/600 text; pinned to bottom bar. |

## 7.3 Screens

| Screen | Content (top to bottom) |
|---|---|
| Hjem («Dine steder») | Logo row + settings · title «Dine steder» + «Oppdatert for N minutter siden» · PlaceCards · digest card «Ukesammendrag · uke N» · source line · bottom button «Legg til sted». |
| Nytt sted | «Avbryt» · search input + selected result · type chips · map with live radius circle · radius slider + label · small-radius InfoNote · preview card («Forhåndsvisning · siste 30 dager», count, hidden traffic) · category chips · «Når» / «Push-varsel» rows · bottom «Lagre sted». |
| Hendelse | Back «Dine steder» · category + status chips · title · «gate, område · dato tid» · map (place circle dashed + incident ring) · legend · «Hvor presist er dette?» card with badge, explanation, 3-tier legend · «Hvorfor fikk jeg dette?» · timeline «Oppdateringer fra politiet» · actions «Del med familien», «Færre slike varsler» · source line. |
| Push (OS-rendered) | The OS draws notifications. Only title/body text is ours. See 7.4. The prototype's custom-styled lock screen is illustrative only. |

- (decided 2026-11-13) Politiloggen threads have no title field. The incident title on Hjem and Hendelse is built from our own fields: category + place, such as «Brann · Hølandsgata». The place is the matched street or place name, otherwise the area field, otherwise the municipality; for a district-wide notice (§8.3) it is the district. Police text is never shortened into a title. The police text is shown in full under «Oppdateringer fra politiet».
- (decided 2026-11-15, M1 step 10) **Hjem as built:**
  - The status row is the newest matched incident of the last 7 days. Without one, a place under 1 km shows the small-radius note, counting the bydel-tier incidents nearby plus the municipality-only ones (D1): «Ingen hendelser her denne uken. N hendelser er bare oppgitt med bydel eller kommune og vises ikke i et så lite område.» Otherwise «Rolig siste 7 dager». From 1 km up, the bydel-only incidents are left to the digest, so the card can be calm.
  - «N ny» counts the matched incidents of the last 7 days that haven't been opened on this device. The opened ids stay on the device (a file, kept 30 days) and are never sent.
  - The card's top opens the place's edit screen; the incident row opens Hendelse. District notices from the last 24 h are listed once each, below the cards.
  - (decided 2026-12-16, M2 D17, #62) The card's top opens the place's 30-day list, the place's own screen; «Endre» there opens the edit screen. Deleting a place returns to Hjem.
- (decided 2026-12-02, M2 D1, D2, #44) **Hjem's place cards reach a 30-day list:**
  - A card's status row becomes a swipe row of the place's matched incidents from the last 7 days, newest first. Its last slide is «Se alle hendelser · Siste 30 dager», which opens the place's 30-day list, a new screen. A card with one incident has a swipe of 2, the incident and that slide, with dots, so every card with incidents reaches the list the same way (D1).
  - A calm card has a quiet «Se siste 30 dager» link under «Rolig siste 7 dager», and so does the small-radius note (D2).
- (decided 2026-12-02, M2 D3) **The digest card and the week screen:** the digest card «Ukesammendrag · uke N» has «Se hele uken», which opens the week screen: the week and its dates, then one row per covered place with its matched, severe and imprecise-nearby counts (§6, F7). Each row opens that place's 30-day list. The digest push opens the same screen.
- (decided 2026-12-02, M2 D5, #42) **Intro screen**, shown once at first launch, before Hjem: «Ingen konto. Ingen sporing. Vi vet ikke hvem du er.», what Kring stores and why (the places you add, and a push token), that alerts come from Politiloggen and Kring is not affiliated with the police, a link to the privacy policy, and «Kom i gang». «Kom i gang» is the consent (§8.8), and the device registers only after it. Devices registered before this screen existed count as having passed it.
- (decided 2026-11-13) «Del med familien» opens the OS share sheet with the title, time, police text and «Kilde: Politiloggen». There is no app link yet. «Færre slike varsler» opens the place's edit screen with this category highlighted.
- (decided 2026-11-16, M1 step 11) **Hendelse as built:**
  - The category chip uses the police category for Andre (D5), on severeTint when the incident is severe. The status chip comes from `is_active` and is left out when Politiloggen doesn't say.
  - The map is shown only for an incident with a point, always with its ring. Without a point (municipality only, or a failed lookup) the precision card says why. District notices have neither map nor precision card.
  - «Hvor presist er dette?» explains the `geocode_method` in one or two sentences, and says when a long street or a large place makes the ring wide (over 1 500 m).
  - «Hvorfor fikk jeg dette?» uses `for_place`. A matched incident says whether it was pushed. If not, it names the reason the app can see (push off for the place, or not severe); otherwise it lists the rules that may have held it back (new, time window, 3 a day), since the API doesn't say which. Imprecise nearby says such incidents are never pushed. A district notice says it covers the whole district. An incident opened without a place has no «Hvorfor».
  - «Færre slike varsler» is shown only when there is a place. The edit screen scrolls to the categories, outlines that chip, and says «Slå av … her for å få færre slike varsler».
  - If the place in a push has been deleted since, the incident is shown on its own.

## 7.4 Notification copy rules

- Title = what + distance + place: «Brann ca. 150 m fra Hjemme».
- Body = where + status + precision: «Hølandsgata, Kampen. Branntilløp i leilighet, nødetatene er på stedet. Presisjon: gate.»
- Never include names, ages, ethnicity or descriptions of people, even if the police text does. Max two lines.
- (decided 2026-11-13) The body contains no police text, so the rule above holds by construction. It has only place, category, status and precision: «Hølandsgata, Kampen. Brann, pågår. Presisjon: gate.» This replaces the body example above. The full police text is one tap away. A district-wide Savnet notice (§8.3) reads «Savnet i Oslo politidistrikt» / «Politiet ber om tips. Trykk for å lese meldingen.»
- Digest title: «Uke 46: rolig ved Skolen» or «Uke 46: 4 hendelser rundt stedene dine».
- (decided 2026-12-02, M2 D9, D11) **Digest copy:**
  - The week number is the ISO week of the Sunday the digest window ends (§8.7).
  - Titles: one place, «Uke 46: rolig ved Skolen» or «Uke 46: 2 hendelser ved Skolen»; several places, «Uke 46: rolig rundt stedene dine» or «Uke 46: 4 hendelser rundt stedene dine». «Hendelser» counts matched incidents only, with Norwegian plurals («1 hendelse», «4 hendelser»).
  - Body: the severe count and the imprecise-nearby count, such as «1 alvorlig. 2 til er bare oppgitt med bydel.», or «Ingen hendelser siste 7 dager.» in a quiet week.
  - Like a push, it has no police text, so the rule against describing people holds by construction.

## 7.5 Accessibility

- Contrast: white on #007F82 = 4.8:1 (pass); #00676A on #E3F2F2 = 5.9:1 (pass). Never put #007F82 text on the tint (4.3:1, fails).
- Touch targets ≥ 44 px. Every icon-only button has an accessibilityLabel.
- Precision and severity are never conveyed by colour alone (badge shape + text label).
- Support Dynamic Type / font scaling; cards grow, nothing truncates critical text.
- (decided 2026-11-15, M1 step 10) Text follows the system size up to 2× (headings 1.5×), so the largest accessibility sizes (about 3×) don't split words on a phone. From 1.4×, rows that sit side by side stack: the card's icon and «N ny» move above the label.

## 7.6 Prototype screens (guidance only)

These are the four screens from the clickable prototype (direction A, deep teal). They show **intent**: hierarchy, tone, copy and the precision badges. They are **not** pixel specs. Where a screen and the written spec disagree, **the written spec wins** (tokens in 7.1, components in 7.2, rules in 6.2 and 7.4).

Static HTML versions of each screen are in `screens/html/`. Open them in a browser or read the inline styles for exact values (colours, sizes, spacing). Fonts: Inter (body) and Space Grotesk (headings).

Images below are full-length (scrolled content included). Versions cropped to one phone screen (390×844) are in `screens/` without the `-full` suffix.

| Hjem («Dine steder») | Nytt sted |
|---|---|
| ![Hjem: dine steder](screens/02-hjem-full.png) | ![Nytt sted](screens/01-nytt-sted-full.png) |

| Varsel (illustrative) | Hendelse |
|---|---|
| ![Varsel på låseskjermen](screens/03-varsel.png) | ![Hendelsesdetaljer](screens/04-hendelse-full.png) |

**Notes per screen**

- **Hjem:** one card per place with status first. The *Jobben* card (500 m) shows how the app explains that district-level incidents are left out of small areas. The weekly digest card sits under the places; «Legg til sted» is pinned to the bottom.
- **Nytt sted:** shown in its default state (template *Skole*, radius 1 km). In the prototype the type chips, radius slider and category chips are interactive. The preview number there is a rough estimate; in the product it MUST come from `GET /v1/preview` (real counts for the last 30 days).
- **Varsel:** illustrative only. iOS and Android draw notifications themselves; the app controls only title and body text (rules in 7.4). Do not try to style notifications.
- **Hendelse:** map with the place circle (dashed) and the incident with its uncertainty ring. Then the precision card with the three-tier legend, «Hvorfor fikk jeg dette?», and the police updates with times. The incident is a real Politiloggen thread from the test data; the update times are invented for the mock.
- **Demo data:** place names, counts and times in all screens are sample data. Never hard-code them.

# 8. Technical architecture

## 8.1 Stack

| Layer | Choice | Why |
|---|---|---|
| Mobile | Expo (React Native, TypeScript), expo-router, MapLibre (`@maplibre/maplibre-react-native`) with OpenFreeMap vector tiles (Kartverket's raster tiles until M2, see Map tiles), expo-notifications (decided 2026-11-13: MapLibre instead of react-native-maps, so there is no Google Maps SDK or key and the same map on both platforms) | One codebase for iOS + Android; Expo Push is free |
| Map tiles | (decided 2026-12-09, M2 D16) **OpenFreeMap** vector tiles, drawn with Kring's own style: TileJSON `https://tiles.openfreemap.org/planet` (OpenStreetMap data in the OpenMapTiles schema, vector zoom 0–14, shown to zoom 18), glyphs from `https://tiles.openfreemap.org/fonts/`. The style is `kringStyle` in `mobile/lib/tiles.ts`, built from the §7.1 tokens: light land, green parks, blue water, white roads with grey casings, muted labels, and no colour close to `accent` or `severe`, so the place circle and the incident ring stay the strongest colours on screen. Picked over Kartverket `topo`, whose orange built-up areas and red roads compete with the ring, after the comparison in `docs/screens/kart/`. **Terms:** free, no key, commercial use allowed, no published limits; no SLA, and the operator may end the service. Automated collection is forbidden, so the app MUST NOT bulk-download, offline-pack, prefetch or re-host tiles; MapLibre's normal on-device cache is fine. The data is ODbL: the map MUST show «© OpenMapTiles © OpenStreetMap» and SHOULD link to openstreetmap.org/copyright. **Fallback:** if OpenFreeMap throttles or ends, `MAP` in `mobile/lib/tiles.ts` switches back to Kartverket (below) in one line, or the same style moves to MapTiler with a URL and key. Before M2 the map was Kartverket's raster WMTS, layer `topograatone` (greyscale) in `webmercator`: `https://cache.kartverket.no/v1/wmts/1.0.0/topograatone/default/webmercator/{z}/{y}/{x}.png` (note the `{y}/{x}` order), 256 px tiles, zoom 0–18. (Decided 2026-11-14.) **Terms:** CC BY 4.0, commercial use allowed. The map MUST show «© Kartverket» and SHOULD link to kartverket.no. At zoom 12–20 the tiles contain Geovekst data, which may be shown through the service as it is, but copying it needs separate permission (post@kartverket.no). So the app MUST NOT bulk-download, offline-pack, prefetch or re-host tiles. MapLibre's normal on-device cache is fine, and the server sends `Cache-Control: public, max-age=345600` (4 days). **Rate limits:** none published; no key and no registration. The URL lives in one constant in the app, so the layer (`topo` for colour) or the provider can be swapped in one place if Kartverket ever throttles us. Vector tiles are not an option: the test host `vectortiles.kartverket.no` from 2024 no longer resolves. | Free, no key; a calm colour map in Kring's own colours, closer to FINN's than Kartverket's, with the place circle and incident ring still the strongest colours on screen (until M2: Kartverket greyscale, the official Norwegian map) |
| API | FastAPI (Python 3.12), Pydantic v2, SQLAlchemy 2 / asyncpg | Matches founder's stack; geocoder is already Python |
| Database | PostgreSQL 17 + PostGIS (decided 2026-11-12: 17 instead of 16, because Homebrew's PostGIS is not built for 16) | Geography types, ST_DWithin, GiST indexes |
| Worker | Separate process (same codebase) with an asyncio loop / APScheduler | Polling, geocoding, matching, push, digest |
| Hosting | Render (web service + background worker + managed Postgres). Decided 2026-11-13: paid starter tiers for all three, in the Frankfurt region (EU). Render has since renamed them: `0.5c-512mb` for web and worker, `0.1c-256mb` for Postgres (2026-11-14, `render.yaml`). | Founder already uses it; low ops. Render has no free background worker, its free Postgres expires and its free web service sleeps. |
| Push | Expo Push API (+ receipts) | Handles APNs/FCM |

## 8.2 Components & data flow

```text
 Politiloggen API ──(poll 60 s)──► INGESTOR ──► events / event_messages (upsert)
                                       │
                                       ▼
                                  GEOCODER ──► Kartverket address / place-name APIs (cached)
                                       │        point + uncertainty_m + tier + method
                                       ▼
                                 CLASSIFIER ──► is_control, severity
                                       │
                                       ▼
                                   MATCHER ──► places (PostGIS ST_DWithin + tier rules)
                                       │
                                       ▼
                                  NOTIFIER ──► Expo Push (immediate) · digest (Sun 18:00)
 Mobile app ◄────── REST API (FastAPI) ◄────── same database
```

## 8.3 Politiloggen ingestion

```http
GET https://api.politiloggen.politiet.no/messagethreads
    ?take=100&skip=0&sortByEnum=LastMessageOn&timeSpanType=<see note>
Accept: application/json
→ { "messageThreads": [ ... ], "hasMoreResults": true|false }
```

- Field names inside a thread are NOT officially documented. Observed/expected: id, district, municipality, area, category, created/last-message timestamps, active flag, and a list of messages with text and timestamps. The agent MUST fetch a live sample first (the research script has `--sample`), then write a typed adapter with defensive, case-insensitive field lookup (see `pick()` in the reference script).
- Only `timeSpanType=LastQuarter` is verified. Check the API's Swagger for smaller windows; use the smallest that covers the poll interval with margin.
  - (decided 2026-11-12) The Swagger spec (`/swagger/v1/swagger.json`) lists `None, Custom, LastHour, LastDay, LastWeek, LastMonth, LastQuarter, LastYear`. `LastHour` and `LastDay` filter on the thread's last message time. `Custom` needs both `DateTimeFrom` and `DateTimeTo`. `Take` may be up to 1000. The poller uses `LastDay`: about 130 threads nationwide, one page. While the last successful poll is more than 23 h old, it uses `LastQuarter` instead, so an outage is caught up.
- Sort order is not globally reliable. Each cycle MUST read at least 3 pages (300 threads) and paginate by `skip += len(page)`. After the first 3 pages, continue only while a page still contains threads whose last message is newer than the last successful poll minus a safety margin of 15 minutes; always stop at `hasMoreResults=false` or an empty page (decided 2026-11-12).
- Message identity (decided 2026-11-12): a message id is `<threadId>-<n>`, and `n` is stored as `event_messages.seq`. Gaps in `n` are normal (removed messages). Messages are upserted by `(event_id, seq)`, so an «Edited» message (type `Edited`) replaces its text. Messages of type `Draft` or `Removed`, and messages whose id does not match the pattern, are skipped (the latter with a WARN).
- Upsert by thread id. New thread → geocode → classify → match → notify. Updated thread → store new messages; re-geocode if the area changed, there is no point yet, or the tier is still **bydel** or **nabolag** (so a later message with an address can improve the placement); never re-push (decided 2026-11-12), unless the update makes the incident severe (decided 2026-12-16, §6.2, D18).
  - (decided 2026-11-12) A thread counts as updated when any stored field or message differs. On update, `is_control` and `severity` are recomputed from the full thread text, and stored messages that are no longer in the thread (or are now of type Removed) are deleted, unless a message in the thread failed to parse that cycle.
  - (decided 2026-11-12) If a Kartverket lookup fails while placing an event, the event is stored without a point and with `geocode_method` NULL. Every cycle re-geocodes NULL-method events in the fetched window, whether or not they changed.
- An event's first message time (`first_message_at`) is the earliest message timestamp in the thread; fall back to the thread-level created field only if messages have no timestamps (decided 2026-11-12).
- Handle 429/5xx with exponential backoff (1, 2, 4, 8, 16 s). Alert (log at ERROR) if no successful poll for 10 min.
- Worker loop (decided 2026-11-12): `python -m app.worker` runs one cycle per transaction, starting a cycle every 60 s from the previous start. A cycle that runs over is followed at once by the next, with no catch-up. SIGINT or SIGTERM aborts the cycle in progress and rolls it back. A session-level Postgres advisory lock allows only one worker per database; a second one exits with status 1. (decided 2026-11-14) On Render, where a deploy starts the new worker ~60 s before the old one is stopped, the second worker waits for the lock instead (`KRING_WORKER_WAIT_FOR_LOCK`).
- Map the event's municipality name to a kommunenummer (kommuneinfo API, cached) and geocode within that municipality.
  - (decided 2026-11-12) Both the Norwegian and the Sámi names are matched, ignoring case. Names that don't resolve are skipped with one WARN per name: police districts in the municipality field («Oslo politidistrikt»), qualified names («Våler (Øst)», «Herøy (Nordland)») and «Kvam Herad». Only threads in the allowed fylker are stored.
  - (decided 2026-11-12, corrected after the M0 live run) A police district in the municipality field marks a district-wide notice with no area: missing persons, weather warnings, airspace restrictions and the like. «Oslo politidistrikt» and «Øst politidistrikt» (which covers part of Akershus) had 4 and 3 such threads in a month. They are skipped in M0; how to show them is open question 8 in §15.
  - (decided 2026-11-13) From M1, district-wide notices are stored if the district covers an allowed fylke. Each is stored with `events.scope = 'distrikt'` (the default is `'kommune'`), `kommunenummer` NULL and no point, and is never geocoded.
    - Which municipalities a district covers is read from stored events (district → kommunenummer), not hard-coded. In the recorded quarter, Oslo politidistrikt covers Oslo, Bærum and Asker, and Øst politidistrikt covers 17 Akershus municipalities.
    - Devices with a place in the district see the notice on Hjem for 24 h.
    - Savnet notices also push, under the place's normal push rules (§6.2): the place follows Savnet and has push on, the first message is ≤ 30 min old at detection, it is inside the time window, and the place is under the daily limit. They push at most once per device, to the device's oldest qualifying place. Other notices never push.
- Attribution: «Kilde: Politiloggen (NLOD 2.0)» on every screen showing police text.

## 8.4 Database schema

```sql
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE events (
  id               TEXT PRIMARY KEY,           -- Politiloggen thread id
  district         TEXT,
  municipality     TEXT,
  kommunenummer    TEXT,
  area             TEXT,
  category         TEXT NOT NULL,
  is_control       BOOLEAN NOT NULL DEFAULT false,
  severity         TEXT NOT NULL CHECK (severity IN ('severe','normal')),
  first_message_at TIMESTAMPTZ NOT NULL,
  last_message_at  TIMESTAMPTZ NOT NULL,
  is_active        BOOLEAN,
  geom             GEOGRAPHY(Point, 4326),
  uncertainty_m    INTEGER,
  precision_tier   TEXT CHECK (precision_tier IN ('gate','nabolag','bydel')),
  geocode_method   TEXT,   -- adresse|kryss|gate_area|gate_tekst|gate_omrade|stedsnavn|kommune
  geocode_match    TEXT,
  raw              JSONB NOT NULL,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- district-wide notices (§8.3, decided 2026-11-13; migration 0002): 'distrikt' rows have
  -- kommunenummer, geom, uncertainty_m, precision_tier and geocode_method all NULL
  scope            TEXT NOT NULL DEFAULT 'kommune' CHECK (scope IN ('kommune','distrikt'))
);
CREATE INDEX events_geom_gix  ON events USING GIST (geom);
CREATE INDEX events_first_idx ON events (first_message_at DESC);
CREATE INDEX events_distrikt_idx ON events (district, first_message_at DESC) WHERE scope = 'distrikt';
-- (decided 2026-11-14, M1 step 7; migration 0005) Detection (D7) and the notifier's progress.
-- ingested_at: set by the database when the event is first stored (default clock_timestamp());
-- NULL for events stored before migration 0005. notified_at: when the notifier handled the event
-- (NULL = still to do); every event stored before migration 0005 is marked handled.
ALTER TABLE events ADD COLUMN ingested_at TIMESTAMPTZ DEFAULT clock_timestamp();
ALTER TABLE events ADD COLUMN notified_at TIMESTAMPTZ;
CREATE INDEX events_notify_pending_idx ON events (ingested_at) WHERE notified_at IS NULL;
-- (decided 2026-12-16, M2 D18, #60; migration 0011) upgraded_at: when a thread update last made a
-- handled event severe; the ingestor sets it and clears notified_at (§6.2). NULL = never upgraded.
ALTER TABLE events ADD COLUMN upgraded_at TIMESTAMPTZ;

CREATE TABLE event_messages (
  event_id   TEXT REFERENCES events(id) ON DELETE CASCADE,
  seq        INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  text       TEXT NOT NULL,
  PRIMARY KEY (event_id, seq)
);
```

```sql
CREATE TABLE devices (
  id           UUID PRIMARY KEY,
  secret_hash  TEXT NOT NULL,          -- bearer secret, hashed
  push_token   TEXT,
  platform     TEXT CHECK (platform IN ('ios','android')),
  tz           TEXT NOT NULL DEFAULT 'Europe/Oslo',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ
);
-- Every request looks the device up by its secret's hash (decided 2026-11-14)
CREATE UNIQUE INDEX devices_secret_hash_key ON devices (secret_hash);
-- (decided 2026-12-02, M2 D4; migration 0007) The device-wide push switches (§6 F9).
-- An alert push needs alert_push and the place's push; the digest needs digest_push only.
ALTER TABLE devices ADD COLUMN alert_push  BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE devices ADD COLUMN digest_push BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE places (
  id          UUID PRIMARY KEY,
  device_id   UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  label       TEXT NOT NULL CHECK (char_length(label) <= 40),
  template    TEXT NOT NULL CHECK (template IN ('skole','hjem','hytte','jobb','annet')),
  center      GEOGRAPHY(Point, 4326) NOT NULL,
  radius_m    INTEGER NOT NULL CHECK (radius_m BETWEEN 300 AND 2000),
  categories  TEXT[] NOT NULL,  -- app categories (Appendix B), not police categories (decided 2026-11-12)
  time_window JSONB NOT NULL,   -- {"days":[1,2,3,4,5],"from":"08:00","to":"16:00"} | {"all":true}
  push        BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX places_center_gix ON places USING GIST (center);
-- (decided 2026-11-14, M1 step 5) The municipality of the centre, from Kartverket's reverse
-- point lookup; NULL when the point is in no municipality. Places outside the ingested
-- fylker are allowed and flagged as not covered (§6).
ALTER TABLE places ADD COLUMN kommunenummer TEXT;
CREATE INDEX places_device_idx ON places (device_id, created_at);
-- (decided 2026-11-15, M1 step 9; migration 0006) The name of the search result the place was
-- made from («Tøyen skole»), for the Hjem card meta and the edit screen. The label («Skolen») stays
-- the user's own name for the place. NULL for places made before migration 0006.
ALTER TABLE places ADD COLUMN place_name TEXT CHECK (char_length(place_name) BETWEEN 1 AND 100);

CREATE TABLE notifications (
  id         BIGSERIAL PRIMARY KEY,
  place_id   UUID REFERENCES places(id) ON DELETE CASCADE,
  event_id   TEXT REFERENCES events(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('push','digest')),
  sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ticket_id  TEXT,
  status     TEXT,
  UNIQUE (place_id, event_id, kind)       -- guarantees no duplicate pushes
);
-- (decided 2026-12-02, M2 D10) notifications keeps pushes only: it is keyed per place and
-- event, and its unique key doesn't hold for a NULL event_id. The unused 'digest' kind is
-- removed from its CHECK. Digests have their own table, one row per device and ISO week,
-- inserted before sending as for pushes (§8.7); status and receipts work as for pushes.
-- The digest's numbers are not stored: GET /v1/digest computes them again for the latest
-- window that has ended.
CREATE TABLE digest_sends (
  device_id  UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  iso_week   TEXT NOT NULL,                -- such as '2026-W46'
  sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ticket_id  TEXT,
  status     TEXT,
  UNIQUE (device_id, iso_week)            -- guarantees one digest per device and week
);

CREATE TABLE geocode_cache (
  key TEXT PRIMARY KEY, value JSONB, fetched_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE placement_feedback (
  event_id TEXT, place_id UUID, created_at TIMESTAMPTZ DEFAULT now()
);

-- Poll status for the 10-minute alarm and GET /v1/health (decided 2026-11-12)
CREATE TABLE ingest_state (
  id              BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),   -- single row
  last_success_at TIMESTAMPTZ,
  last_error_at   TIMESTAMPTZ,
  last_error      TEXT
);

-- (decided 2026-12-03, M2 step 4) The last day (Europe/Oslo) a daily job ran, so the
-- retention job (§8.8) runs at most once a day, across restarts.
CREATE TABLE job_runs (
  job          TEXT PRIMARY KEY,           -- 'retention'
  last_day     DATE NOT NULL,
  last_run_at  TIMESTAMPTZ NOT NULL
);
```

## 8.5 Matching query

```sql
-- places that should consider a new event :e
SELECT p.*
FROM places p
WHERE :e_category = ANY (p.categories)
  AND NOT :e_is_control
  AND ST_DWithin(p.center, :e_geom, p.radius_m)
  AND (:e_tier = 'gate' OR (:e_tier = 'nabolag' AND p.radius_m >= 1000));
-- (decided 2026-12-15, #63) This is the push query: a nabolag incident matches every place
-- within its radius, but is pushed only to places of at least 1 000 m.
```

(decided 2026-11-14, M1 step 6) As built in `app/match/rules.py`:
- **Index use:** the query above can't use the GiST index on `places.center`, because the radius varies per place. The index condition uses `ST_DWithin(p.center, e.geom, 2001)`, which is the largest radius allowed plus a margin, and the place's own radius is checked after that.
- **Distance:** distances are compared with `ST_Distance(...) <= radius`, the same distance the API reports. PostGIS's `ST_DWithin` is false when the distance equals the radius exactly; the difference is under a micrometre. §6.2 says «≤».
- **The other direction:** a place's list and the preview find events for a circle. They use the GiST index on `events.geom`, widening the radius by the largest stored uncertainty to find imprecise-nearby candidates.
- **Scope:** only events with `scope = 'kommune'` are considered.
- **Category «Andre»:** it also covers police categories that Appendix B doesn't list, so a new category in Politiloggen is shown, not lost.

`places.categories` holds app categories (Appendix B), so the matcher expands them to police categories before the `:e_category` comparison above, using one backend module that holds the Appendix B mapping (decided 2026-11-12).

## 8.6 REST API (v1)

| Method & path | Purpose |
|---|---|
| `POST /v1/devices` | Register anonymous device → {device_id, secret}. All other calls: Authorization: Bearer secret. |
| `PUT /v1/devices/me` | Update push_token, platform, tz. |
| `DELETE /v1/devices/me` | Delete device, places, notifications (GDPR erase). |
| `GET /v1/geocode/search?q=` | Proxy to Kartverket address + place-name search (cached, rate-limited). |
| `GET /v1/preview?lat&lon&radius_m&categories` | Counts for the last 30 days: matched, severe, hidden_traffic, imprecise_nearby. Replaces the prototype's estimate. |
| `GET/POST /v1/places · PATCH/DELETE /v1/places/{id}` | CRUD for places. |
| `GET /v1/places/{id}/events?days=30` | Matched + imprecise-nearby events with distance and tier. |
| `GET /v1/events/{id}` | Event with all messages, point, uncertainty, tier, method. |
| `POST /v1/events/{id}/feedback` | «Feil plassering?» (body: place_id). |
| `GET /v1/digest` | The latest weekly digest window that has ended, per covered place (added in M2). |
| `GET /v1/health` | Liveness + last successful poll time. |

Decided 2026-11-14 (M1 step 3):
- The secret is 32 random bytes (base64url), stored as SHA-256. A random high-entropy secret doesn't need a slow hash.
- Errors are JSON: `{"error": <code>, "message": <text>}`, plus `details` for 422 validation errors. 401 carries `WWW-Authenticate: Bearer`; 429 carries `Retry-After`.
- Rate limits, kept in memory (one web instance until M4): 120 requests a minute per device, and 20 registrations an hour per client IP.
- `PUT /v1/devices/me` changes only the fields sent; `push_token` and `platform` may be sent as null to clear them.
- `DELETE /v1/devices/me` also deletes the device's `placement_feedback` rows, which have no foreign key.
- `last_seen_at` is updated at most once an hour.
- `GET /v1/health` returns `{status, last_success_at, age_s}`: 200 when the last successful poll is at most 10 minutes old, else 503 (`stale`, or `db_unavailable`).
- `GET /v1/health/live` returns 200 whenever the process is up. Render's health check uses it, because a stale poll is not fixed by restarting the API (M1 step 4).

Decided 2026-11-14 (M1 step 5):
- **Places.**
  - A place is `{label, template, lat, lon, radius_m, categories, time_window, push}`. The response adds `id`, `kommunenummer`, `covered` and `created_at`.
  - Categories and time window are optional on create; the template fills them in (§6.1). Categories come back in Appendix B order.
  - «Annet» means all categories except Trafikk, as §6.1 says, so it includes Andre.
  - A time window has `from` before `to`. Windows across midnight are not supported in M1.
  - `PATCH` changes only the fields sent. Changing the template doesn't change the categories or the window. `lat` and `lon` are changed together, and the municipality is looked up again.
  - A Kartverket failure during that lookup returns 502 and saves nothing.
  - (decided 2026-12-09, M2 step 13) The lookup is not cached: the cache key was the place's centre, which outlived the place, also after «Slett alle data».
  - Errors: the 11th place returns 409 `place_limit`, and another device's place returns 404.
- **`GET /v1/geocode/search?q=`.**
  - Needs a device and is limited to 30 searches a minute per device. `q` is 2–100 characters.
  - It searches addresses and place names, with a trailing `*`, because Kartverket matches whole words only without it. It returns up to 10 results `{kind: adresse|sted, label, secondary, lat, lon, kommunenummer, covered}`.
  - Results are ranked as follows:
    - exact name first;
    - then results in the ingested fylker;
    - then area types (the §9.2 priority);
    - for addresses, the query's house number first.
  - A query with a digit lists addresses first; otherwise place names come first.
  - Kartverket's search APIs return no bydel, so `secondary` is the postcode and municipality for an address, and the place type and municipality for a place name.
  - Results are cached for 30 days per query and source. A Kartverket failure returns 502 and caches nothing.
  - (decided 2026-12-09, M2 step 13) The retention job (§8.8) deletes cached searches 30 days after they were fetched, so what people typed is not kept longer than the privacy policy says.
  - The API calls Kartverket without retries and with a 5 s timeout, since someone is waiting.

Decided 2026-11-14 (M1 step 6):
- **`GET /v1/preview?lat&lon&radius_m&categories`.**
  - `categories` is repeated or comma-separated, and uses app categories. The radius is validated as for places.
  - It returns `{days: 30, matched, severe, hidden_traffic, imprecise_nearby}`.
  - `severe` counts the matched events that are severe.
  - `hidden_traffic` counts the Trafikk events that would match if Trafikk were followed, and is 0 when it is.
- **`GET /v1/places/{id}/events?days=30`** (1–90 days) returns `{events, municipality_only, district_notices}`.
  - `events` are matched and imprecise-nearby events, newest first. Each has `title`, the app and police category, tier, `distance_m`, `relation` and `pushed`.
  - `municipality_only` counts the events in the place's municipality that have no point (D1).
  - `district_notices` are the last 24 h of notices for every police district that covers the place's municipality, read from the stored events (D2).
- **`GET /v1/events/{id}`** returns every message in order, plus the point, uncertainty, tier, method and title.
  - With `?place_id=`, the response adds `for_place: {distance_m, relation, category_followed, pushed}` for «Hvorfor fikk jeg dette?» and the push deep link.
  - Events are public data, so any device may read any event. A place belongs to its own device.
- **`POST /v1/events/{id}/feedback`** with `{place_id}` returns 204. There is one row per (event, place), so a second tap changes nothing.
- **Titles (D5):** the category in a title is the app category, except for Andre, which uses the police category («Ulykke · Lysaker»), since «Andre» says nothing. A district is written «Oslo politidistrikt», not Politiloggen's «Oslo Politidistrikt».

Decided 2026-11-15 (M1 step 9):
- **`place_name`** on places: optional, 1–100 characters after trimming. The app sends the label of the chosen search result («Tøyen skole»). `PATCH` may send it as null to clear it; it is not changed when it is left out, also not when `lat` and `lon` change.

Decided 2026-12-02 (M2):
- **Push switches (D4).** `PUT /v1/devices/me` also takes `alert_push` and `digest_push` (booleans; a field left out is unchanged). A new `GET /v1/devices/me` returns `{device_id, platform, tz, has_push_token, alert_push, digest_push}` for the settings screen. It never returns the token.
- **`GET /v1/digest`** (decided 2026-12-03, M2 step 2) returns the latest digest window that has ended for the device, in its tz: `{week, from, to, places: [{place_id, label, radius_m, matched, severe, imprecise_nearby}], totals: {matched, severe, imprecise_nearby}, hidden_traffic}`. `week` is written «2026-W46», as in the push payload. The totals and `hidden_traffic` count distinct incidents, so one incident at two places is one; an incident matched at one place and imprecise nearby at another counts as matched. Only covered places are listed, so `places` is empty without one. A new device sees last week's numbers, whether or not a digest was sent.
- **Usage counters (D6).** `POST /v1/usage` with `{name}` adds 1 to today's anonymous counter (§8.8, §13). The names are a fixed list (`digest_push_open`, `digest_view`, `incident_open`), and another name gets 422. It needs a device and counts towards its rate limit, so the counters can't be flooded anonymously, but the device is not recorded. The app drops a failed ping; it is never retried or queued.

## 8.7 Notifications

- Insert into `notifications` BEFORE sending; the unique constraint prevents duplicates across worker restarts.
- (decided 2026-11-13) Matching and push run in the worker, after each cycle's ingest transaction commits, for the events first stored in that cycle. Events that are placed or improved later (by a thread update, or by re-geocoding, §9.6) are never pushed. (decided 2026-12-16, D18, #60) The exception is an update that makes a handled event severe: the ingestor sets `events.upgraded_at` and clears `notified_at`, and the notifier applies the upgrade rule in §6.2.
- Send via Expo Push in batches of ≤ 100; poll receipts after 15 min; null the token on DeviceNotRegistered.
- Payload data: {event_id, place_id}. Deep link opens the incident detail.
  - (decided 2026-11-16, M1 step 11) Tapping a push opens Hendelse for that event and place, from a cold start and from the background. Each notification opens once; a payload without a valid `event_id` is ignored (`mobile/lib/pushLinks.ts`).
- (decided 2026-11-15, M1 step 9) **Push permission** is asked right after the device's first place is saved in Nytt sted, not at first launch, so the iOS prompt (shown only once) comes with a reason. First launch only registers the device. On every launch the app reads the permission without asking: if granted, it sends the current token; if refused, it clears the token on the server.
- (decided 2026-11-14, M1 step 7) As built (`app/notify/`):
  - **Which events are handled.** The notifier handles every event with `notified_at IS NULL`, not just the events from the cycle that just ran. So if the worker dies between ingest and notify, the next cycle catches up. An event the notifier first sees more than 10 minutes after it was stored is marked handled without a push.
  - **`notifications.status`:**
    - `pending`: inserted before sending;
    - `sent`: Expo accepted it, and `ticket_id` is set;
    - `ok` or `error:<code>`: from the receipt;
    - `error:send_failed`: Expo was unreachable after 2 retries. The push is never sent again.
    - `receipt_missing`: no receipt after a day;
    - `dry_run`: logged, not sent.
  - **`sent_at`** is when Expo accepted the push. Step 13 measures latency to it.
  - **Time windows** are half-open: 08:00–16:00 includes 08:00 and excludes 16:00.
  - **One push per device** (decided 2026-12-02, #19): a device with several qualifying places gets one push per incident, for the nearest one (§6.2). District Savnet notices are also once per device, to the oldest qualifying place (D2). Both lock the device row while deciding.
  - **The device switch** (decided 2026-12-03, M2 step 1): a device with `alert_push` off gets no push, for severe incidents or district Savnet notices, and no `notifications` row, so turning it on again never sends an old incident.
  - **Distances in the title** are rounded to 50 m under 1 km, and to 100 m above, written «1,2 km».
  - **Dry run** (`KRING_PUSH_DRY_RUN`, on by default) logs pushes instead of sending them. Render turns it off. Push tokens are never logged.
- Digest job: Sundays 18:00 in the device's tz. Per place: matched (7 days), severe, imprecise_nearby. Always send, even if zero («Rolig uke»).
  - (decided 2026-12-02, M2 D9, D11) **Digest timing and payload:**
    - The worker runs the digest every cycle, after the notifier. A device's digest is due from Sunday 18:00 in its tz and is sent up to 6 hours late, so a worker outage at 18:00 is caught up, but never later: there is no Monday-morning digest.
    - One push per device, for its covered places (§6, F7), counted by the same rules as `GET /v1/places/{id}/events` (§6.2). It is sent when `digest_push` is on, the device has a push token and at least one covered place, and it is sent in a quiet week too. A digest doesn't count towards the 3 pushes a day.
    - The copy is in §7.4; «Rolig uke» above is replaced by it. Payload data: `{kind: "digest", week}`, and tapping it opens the week screen (§7.3).

## 8.8 Privacy & security

- No accounts, no email, no analytics SDK that tracks individuals. Aggregate, anonymous usage counts only.
- Store the minimum: place center, radius, categories, user-chosen label. Advise in the UI: do not use children's names in labels.
- Device secret stored hashed; HTTPS only; rate limit per device.
- (decided 2026-12-09, M2 step 13) **Logs** hold no IP addresses, query strings or push texts. The API's access log keeps the method, the path without its query, the HTTP version and the status (`app/api/accesslog.py`), because the query can hold a searched address or a place's centre. The worker logs the event, place and device ids of a push, not its text, which holds the place's label. Render keeps the logs 7 days (Hobby). The registration rate limit keys on the IP address in memory only, for up to an hour.
- One-tap delete (DELETE /v1/devices/me). Retain events (public data) for 13 months; delete inactive devices after 12 months.
- Map tiles are fetched straight from the map provider (§8.1), so the provider sees the device's IP address and the map area around each place shown. No identifier or label is sent. The privacy policy MUST say so. (Decided 2026-11-14.) (decided 2026-12-09, M2 D16) The provider is OpenFreeMap (Hyperknot Software Kft., Hungary; servers at Hetzner in Germany and Finland), served through Cloudflare (a US company). OpenFreeMap's access logs keep no IP addresses; its error logs may keep the IP address and the URL for 7 days. Cloudflare sees each request as it passes. The privacy policy (M2 step 13) MUST name both.
- Privacy policy MUST explain that place locations are processed to send alerts (legal basis: consent). v2: evaluate on-device matching so the server never sees places.
- (decided 2026-12-02, M2 D5) **Consent** is given with «Kom i gang» on the intro screen (§7.3), and nothing is sent to the server before it: the device registers only then. It is withdrawn with «Slett alle data». The advice against children's names is a hint under «Navn» in Nytt sted: «Bruk gjerne et kallenavn, ikke barnets navn.»
- (decided 2026-12-02, M2 D6) **The anonymous usage counts** are a table of daily totals per name (`usage_daily (day, name, count)`, the day in Europe/Oslo), with no device id, through `POST /v1/usage` (§8.6). They count digest opens and incident opens for §13; the other metrics come from the existing tables.
- (decided 2026-12-02, M2 D7) **The privacy policy and support page** are published with GitHub Pages from `site/` in this repo, at `https://salamhh.github.io/Kring/`, until a real domain in M4 (§15 question 6). The app opens them in an in-app browser, so there is one text. The founder is named as the controller, with a contact address.
- (decided 2026-12-02, M2 D12) **Retention** is a daily job in the worker, built before the beta because the policy promises it:
  - devices with no activity for 12 months (`last_seen_at`, or `created_at` when it is NULL) are deleted, with their places, notifications, digest sends and feedback;
  - events whose last message is older than 13 months are deleted, with their notifications and feedback;
  - usage counters older than 13 months are deleted.
  - (decided 2026-12-09, M2 step 13) cached address searches (`sok|…` in `geocode_cache`) are deleted 30 days after they were fetched, and any cached place centres (`kpkt|…`, no longer written) at once.
  - The deleted counts are logged, and the job runs at most once a day, across restarts.
  - (decided 2026-12-03, M2 step 4) It runs in the worker after the digest. It claims the day (Europe/Oslo) in `job_runs` (§8.4) in the same transaction as the deletions, so a failed run is rolled back, claim included, and retried next cycle. «No activity» is `last_seen_at`, which the API updates at most hourly on any authenticated request. A device that gets pushes but never opens the app is inactive. `python -m app.retention` is a dry run: it prints what would be deleted now and rolls back.

## 8.9 Repository layout

The repository root (`Kring`) is the `kring/` level below (decided 2026-11-12).

```text
kring/
  backend/
    app/  api/  ingest/  geocode/  classify/  match/  notify/  digest/  db/  settings.py
    tests/  fixtures/politiloggen/  fixtures/kartverket/  test_geocode_golden.py
    alembic/
  mobile/   (Expo, TypeScript, expo-router)
    app/(tabs)/index.tsx  app/place/new.tsx  app/event/[id].tsx  components/  theme/tokens.ts
  research/presisjonstest.py      # v4 reference implementation
  docs/kring-spec.md               # this spec (decided 2026-11-14: renamed from kring-spec.md)
  docs/stedSafe-spec.pdf           # the v0.1 original, under its old name
```

(Decided 2026-11-15, M1 step 8.) The app has no tab bar, so Hjem is `mobile/app/index.tsx`, not `app/(tabs)/index.tsx`. Code that is not a screen is in `mobile/lib/`: the API client, the device and push setup, the map tiles, and the UI strings (`lib/strings.ts`, Appendix B first).

# 9. Geocoding & classification specification

Port the v4 logic of `presisjonstest.py`. Order is significant: the first step that succeeds wins, except for rule 9.4 which can downgrade a street to the area.

Where this section and `presisjonstest.py` disagree (for example the type and uncertainty tables in 9.2), the script is the source of truth; the tables here are a summary (decided 2026-11-12).

## 9.1 Pipeline

1. **Exact address.** For each street candidate (area field first, then text), look for a house number directly after it (`Trondheimsveien 33`, `Steenstrups gate 1b`). Ignore numbers followed by «etasje», «km», «kmt», «personer», «biler», «år». Look up with `adressenavn, nummer, bokstav, kommunenummer`. Uncertainty 25 m.
2. **Crossing.** Detect «A/B», «A x B», «krysset A og B». Fetch all address points of both streets; take the closest pair; reject if they are > 250 m apart. Uncertainty = max(75, d/2 + 50).
3. **Street.** Candidates from the area field (whole part first, e.g. «Nedre Kalbakkvei»), then from text with the direction filter (9.3). Point = centroid of the street's address points; uncertainty = 90th percentile distance to that centroid (min 50 m).
4. **Long street + area.** If street uncertainty > 1 000 m and the area field resolves to a place name, keep only address points within max(area uncertainty, 800 m) of that place; recompute (min 2 points).
5. **Downgrade.** If the street result is still less precise than the area place name, use the place name.
6. **Place name.** Area parts → place-name API (exact spelling match, prefer area types, see 9.2).
7. **Municipality only.** No point; tier = bydel; never pushed.

## 9.2 Place-name rules

- Endpoint `GET ws.geonorge.no/stedsnavn/v1/navn?sok=…&knr=…&utkoordsys=4258&fuzzy=false`. The municipality filter is `knr` (not `kommunenummer`); the path is `/navn` (not `/sok`).
- Response: `navn[].stedsnavn[].skrivemåte`, `navn[].navneobjekttype`, `navn[].representasjonspunkt.{øst,nord}`.
- When several objects share the name, prefer by type: administrativ bydel / bydel → tettbebyggelse / tettsteddel → boligfelt → grend → tettsted → industriområde → senter → torg → park → gard → stations → **holdeplass (last)**. «Furuset» in the police log means the area, not the bus stop.
  - (decided 2026-11-12, after the M0 live run) «by» ranks with tettsted and «flyplass» with industriområde, both at 2 500 m. The reference script doesn't list them, so it gave them the same default rank as «bru» and broke the tie alphabetically: «Jessheim» and «Gardermoen» were placed at bridges (±150 m, tier gate). This is the one place where the port deliberately differs from the script. Types not listed still share the default rank.
  - (decided 2026-11-13, Akershus pass) Where the script gives up and would leave an event at municipality level, the port tries three more things, in order (`app/geocode/tillegg.py`). Each result is labelled with its own `geocode_method`.
    1. `stedsnavn_utvidet`: the area field with direction words removed («E18 Inn Sandvika» → Sandvika; «E6 Nordgående Kløfta»; «… Retning/Mot Oslo»), and «Sentrum»/«Senter» removed. «Ski Sentrum» means the whole town, at ±2 500 m. «Osl» means Oslo lufthavn. The whole part is tried first, the most specific part first, then each word on its own, skipping generic words.
    2. `stedsnavn_tekst`: only when the area field is empty or names nothing but the municipality or a road. A capitalised name directly after «på», «ved», «i», «området», «nærheten av», «utenfor» or «nær» in the message text.
    3. `kommunenavn`: «Sentrum» alone, the municipality's name in the area field, or «i/på <municipality>» in the text. This is placed at the town of the same name, but only if the register has it as «by» or «tettsted» (±2 500 m). It is not used for Oslo, where the town is the whole municipality.
  - Each candidate is an ordinary place-name lookup in that municipality, with the normal radius for its type. Two kinds of result are never accepted from these rules: a bridge or bus stop whose candidate name doesn't itself name one («Strand» the bridge; «Helsfyr» the bus stop; but «Olumsbrua» is accepted), and region-sized types (landskapsområde and similar). Replay result: Akershus unplaced went from 32 % to 18 %, and within 1 000 m from 30 % to 34 %. Oslo unplaced went from 18 % to 12 %, and within 1 000 m from 63 % to 68 %.
- If the chosen type is «adressenavn», geocode as a street instead.
- Split the area field on «,», «/», «;», « - », « V/ », « ved »; strip road prefixes (E6, Rv. 4, Fv, Ring 3).
- Aliases (police terms that are not official names): «Sentrum», «Oslo sentrum» → 59.9133, 10.7389, 1 200 m; «Oslo S» → 59.9110, 10.7522, 300 m; «Rosenhoff» → 59.93098, 10.77447 (the point of «Rosenhoff skole» in the place-name register, which has no area called Rosenhoff), 800 m (decided 2026-11-12). Add «Majorstua» → «Majorstuen» etc. as found.

| Object type | Assumed uncertainty | Object type | Assumed uncertainty |
|---|---|---|---|
| administrativ bydel / bydel | 2 500 m | gard (Oslo farm names = neighbourhoods) | 700 m |
| tettsted / by / flyplass | 2 500 m | industriområde | 600 m |
| tettsteddel | 1 200 m | boligfelt | 500 m |
| tettbebyggelse | 1 000 m | park | 400 m |
| grend | 800 m | stasjon / t-banestasjon | 300 m |
| (default) | 1 500 m | holdeplass / skole | 200 m |
|  |  | torg / bru / vegkryss | 150 m |

## 9.3 Text parsing rules

- Street suffixes (joined): veien, vegen, veg, vei, gata, gaten, gate, plassen, torget, bakken, stien, bryggen, kaia, ringen, svingen, tunnelen, alléen, hellinga. Separate-word suffixes: gate, gata, vei, veg, plass, torg, allé, bakke, brygge, kai.
- Include up to two capitalised words before a joined name (Økern Torgvei, Nedre Kalbakkvei); generate candidates longest first; drop leading stop-words (I, På, Ved, Mot, Vi, Politiet, Nødetatene, Krysset, …).
- Variants: «-gata/-gaten» → «-gate»; «Hausmannsgate» → «Hausmanns gate».
- Direction filter: skip a street if the preceding 40 chars end with «mot», «retning», «avkjøring(en) mot/til», «kjørte (videre) mot/til», «løp mot», «forsvant (i retning)».
- Planned control: category Trafikk AND text matches trafikkontroll, fartskontroll, laserkontroll, hastighetskontroll, ruskontroll, «aksjon skolevei» or «trafikkorpset har avholdt».

## 9.4 External-call hygiene

- Cache every successful lookup (including genuine «not found» = HTTP 200 with no hits or 400/404) in `geocode_cache`.
- NEVER cache 429, 5xx, timeouts or connection errors; retry on the next cycle.
- Space calls ≥ 150 ms; exponential backoff on 429. A failed Kartverket call is retried at most twice within the same lookup (after 1 s and 2 s), then given up without caching (decided 2026-11-12).
- Fetch up to 1 000 address points per street (treffPerSide=1000) so crossings and area-limiting work.

## 9.5 Quality gates (CI)

- All fixtures in Appendix C pass.
- Replay of a recorded Oslo quarter: ≥ 60 % of non-control incidents with uncertainty ≤ 1 000 m and ≥ 25 % ≤ 500 m. The gate is Oslo-only; Akershus is reported but not gated (decided 2026-11-12).
- Manual sample of 25 street-based placements: ≥ 90 % correct street (tracked per release).

## 9.6 Re-geocoding stored events

(decided 2026-11-13) After a geocoder change, stored events keep their old placement until their thread changes. `python -m app.regeocode` fixes this:
- It re-runs the geocoder and classifier over stored events, using the geocode cache. Filters: `--since`, `--kommune`, `--method`, `--ids`.
- It is a dry run by default and prints the changes (old → new method, uncertainty and tier). `--apply` writes them.
- It never pushes and never writes `notifications`.
- It is run by hand after each geocoder change, locally and on Render.
- (decided 2026-11-14, replaces «takes the worker's advisory lock») It runs alongside the worker; the worker holds that lock for its whole life, so taking it would mean stopping ingestion. Placements are computed without locks. Each batch is written in a short transaction that locks its rows with SKIP LOCKED and writes only rows whose `updated_at` hasn't changed since they were read. An event the worker touched in between is reported as skipped and picked up by the next run.

# 10. Go-to-market

- **Launch area:** Oslo, where incident density makes the value obvious. Expand to Akershus municipalities next (Lørenskog, Bærum, Asker).
- **Channels:** FAU (parents' councils) and class groups, neighbourhood Facebook groups, housing co-op boards, local media story about «calm alerts». One parent sharing reaches a whole class.
- **ASO:** «politilogg», «politiloggen varsel», «varsel nabolag», «skole trygghet». Do not use «politi» in the app name or icon.
- **SEO (v2):** public pages per bydel with recent incidents and a calm area summary, linking to the app.
- **Message:** «Rolig oversikt over det som skjer rundt stedene dine.» Never market with fear.
- (decided 2026-12-02, M2 D8) **The closed beta** recruits through these channels with TestFlight external testing: test information, App Privacy labels, Beta App Review, and a public link capped at 30 testers. No tester emails are collected. The App Store product page (description, promotional text, the ASO keywords above, and «Ingen konto. Ingen sporing. Vi vet ikke hvem du er.») is drafted in M2 and submitted in M4.

# 11. Business model & costs

- **v1: free.** Goal is habit and trust.
- **Later premium (don't remove anything free):** more than 3 places, family sharing, 12-month history, route alerts.
- **Later B2B:** FAU/schools, housing co-ops, cabin associations, property managers, estate agents (area history).
- **Running costs:** Render web + worker + managed Postgres on starter tiers (check current pricing); Expo Push, Politiloggen and Kartverket are free. No LLM needed for v1.

# 12. Risks & mitigations

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| Police add radius/place alerts to Politiloggen | Medium / High | Differentiate on templates, digest, precision UX, multi-source; move fast. |
| API changes or outages (unversioned; outages reported in 2025) | Medium / High | Defensive parsing, contract tests on recorded payloads, health alarms, status banner in app. |
| Wrong placement causes alarm or misses | Medium / Medium | Precision tiers, conservative push rules, «Feil plassering?» feedback loop. |
| App increases anxiety | Medium / High | Push only severe, quiet-week messaging, no fear marketing, user-controlled categories. |
| Privacy breach of place data | Low / High | Minimal data, hashed secrets, deletion, no third-party trackers; v2 on-device matching. |
| Legal/brand: impersonating police, NLOD attribution | Low / Medium | No police logos or «politi» in name; clear «not affiliated» text; attribution on every screen. |
| Competitors (Politipuls, Sivil) improve fast | Medium / Medium | Differentiate on named places, precision tiers and severity-gated push rather than platform; build habit via digest. Test both apps hands-on before M4 (updated 2026-11-17: Politipuls shipped four versions in three weeks; Sivil is already on Android). |
| Solo-founder capacity | High / Medium | Strict MVP scope; reuse existing stack; automate tests. |

# 13. Success metrics

| Metric | Target (beta) | Why |
|---|---|---|
| Activation: place created in first session | ≥ 70 % | Setup is the core value moment |
| Pushes per active user per week (median) | 0.5–2 | Calm by design; above 3 signals noise |
| Push opt-out within 30 days | < 10 % | Trust in alert relevance |
| Digest open rate | ≥ 30 % | Weekly habit |
| D30 retention | ≥ 35 % | Product–market fit signal |
| «Feil plassering?» rate on opened incidents | < 5 % | Geocoder quality |
| Ingestion lag (publish → push), p95 | ≤ 2 min | Timeliness |

(decided 2026-12-02, M2 D6) **How the beta measures these:** a read-only report (`backend/scripts/beta_report.py`) over the devices created since the beta started, from the existing tables plus the anonymous daily counters (§8.8):
- activation: a place created within 30 minutes of the device registering;
- pushes per active device per week: from `notifications`;
- push opt-out: devices at least 30 days old with no push token or `alert_push` off, and places with push off;
- digest open rate: `digest_push_open` counts over digests sent with status ok;
- D30 retention: from `last_seen_at`;
- «Feil plassering?» rate: `placement_feedback` rows over `incident_open` counts;
- ingestion lag: push latency p50/p95, as in the M1 report.

# 14. Roadmap & milestones

| Milestone | Scope | Definition of done |
|---|---|---|
| M0 · week 0–1 | Parent interviews (3–5) with the prototype · backend spike: ingest + geocode + DB | Live Oslo ingestion running; Appendix C fixtures green; interview notes summarised. Ingestion covers Oslo + Akershus and runs locally; the Render deploy moves to M1 (decided 2026-11-12). |
| M1 · week 2–4 | API, matching, push, Expo screens Hjem / Nytt sted / Hendelse | Internal build (TestFlight); push ≤ 2 min end-to-end. Decided 2026-11-15: iOS only for M1 and the M2 beta. The code stays cross-platform, but Android (Firebase/FCM, Google Play) waits. Whether M4 includes Google Play is decided at the end of M3. |
| M2 · week 5–6 | Digest, settings, delete, privacy policy, store listings | Closed beta with 20–30 Oslo users, on iPhone (decided 2026-11-15), through TestFlight external testing with a public link capped at 30 testers; the App Store product page is drafted in M2 and submitted in M4 (decided 2026-12-02, M2 D8). |
| M3 · week 7–10 | Iterate on metrics; aliases; Akershus municipalities; feedback loop; road-only messages such as «E6 Inng. Trosterud» (decided 2026-11-13: deferred from M1, since they are nearly all Trafikk, which is off by default); a Statens vegvesen DATEX II spike: record a week of road situations next to the police log, check access terms, update rate and Oslo/Akershus coverage, and count how many road-only police threads it could place (decided 2026-11-14) | Metrics in section 13 met or explained. |
| M4 · after M3 (decided 2026-11-14) | Public launch in the App Store and Google Play, Norway. The goal is thousands of daily users. Scope: the name cleared (§15 question 6); App Review and Play production access; scaling for that load: more than one web instance, a rate limit shared across instances, map tiles within OpenFreeMap's terms at that volume (or a paid tile host), geocode search within Kartverket's terms, receipt and error alarms, and the app's status banner (§12). | Live in both stores. A load test at 10× the expected daily users passes, with push p95 still ≤ 2 min. The §13 targets are met in the beta. |
| Later | Family sharing, commuter routes (Vegvesen DATEX II, Entur), MET weather warnings, SEO pages, B2B | Prioritise from beta learnings. |

# 15. Open questions

1. ~~Exact Politiloggen field names and the allowed values of `timeSpanType` (check Swagger).~~ Answered in §8.3 (decided 2026-11-12). Field names are still read defensively.
2. Is 60-second polling acceptable to the police? No documented rate limit; consider contacting the API owner.
3. Severity heuristics: validate with real beta data and user feedback.
4. ~~Should «bydel»-precision incidents be shown at all outside the digest?~~ Answered in §6.2 (decided 2026-11-13): only as «imprecise nearby» in a place's incident list, and never pushed.
5. Legal review of storing place locations (consent wording, DPIA-light).
6. Name: is «Kring» available (trademark, App Store, domain)? (decided 2026-11-14: the name is Kring, replacing the working name «stedSafe»; availability is still to be checked before M4.)
7. Parent interviews: do users understand Gatenivå / Nabolag / Bydel without explanation?
8. ~~District-wide notices («Oslo politidistrikt» and similar in the municipality field, no area): should they reach everyone with a place in that district, go only in the digest, or be left out?~~ Answered in §8.3 (decided 2026-11-13): shown on Hjem for 24 h to devices with a place in the district; Savnet notices also push, under the place's push rules.

# Appendix A · Precision test details

*Oslo municipality, Politiloggen LastQuarter window ending 11 Nov 2026, v4 of the research script. 424 threads; 28 planned controls excluded; 396 analysed.*

| Category | n | ≤ 500 m | ≤ 1 000 m |
|---|---|---|---|
| Trafikk | 195 | 23 % | 57 % |
| Brann | 66 | 44 % | 77 % |
| Voldshendelse | 42 | 31 % | 71 % |
| Ro og orden | 26 | 27 % | 54 % |
| Andre hendelser | 22 | 32 % | 64 % |
| Savnet | 21 | 5 % | 62 % |
| Tyveri | 10 | 50 % | 80 % |
| Innbrudd | 4 | 25 % | 75 % |
| Ulykke | 3 | 0 % | 33 % |
| Arrangement | 2 | 0 % | 0 % |
| Skadeverk | 2 | 100 % | 100 % |
| Dyr | 1 | 0 % | 100 % |
| Sjø | 1 | 0 % | 0 % |
| Redning | 1 | 100 % | 100 % |

| Place-name type used | n | Radius used |
|---|---|---|
| tettbebyggelse | 104 | 1 000 m |
| alias: Oslo sentrum | 25 | 1 200 m |
| administrativ bydel | 18 | 2 500 m |
| gard | 12 | 700 m |
| holdeplass | 4 | 200 m |
| industriområde | 4 | 600 m |
| vik i sjø · tunnel | 4 · 4 | 1 500 m |
| bru · bruk | 3 · 3 | 150 / 300 m |
| others (≤ 2 each) | 21 | per table 9.2 |

*Most frequent unplaceable area values: (empty) 16 · E6 3 · E6 Skulleruddumpa 3 · Rv4 2 · Oslo 2 · Majorstua 2 · Cc Vest 2 · Alfaset 2 · Bryn 2 · E18 Bygdøylokket 2 · Prinsdalen · E6 Inngående Karihaugen · Hosle · Lysaker · Ring 3 Økern Østgående.*

*Evolution of the test: v1 had a broken place-name call (0 % place names). v2 fixed the endpoint (`/navn`, `knr`). v3 preferred area types over bus stops and stopped caching failed calls. v4 added house numbers, crossings, area-limited long streets, the direction filter and the control filter.*

# Appendix B · Category mapping & UI strings

| App category (UI) | Politiloggen categories |
|---|---|
| Vold | Voldshendelse |
| Brann | Brann |
| Savnet | Savnet |
| Ro og orden | Ro og orden |
| Innbrudd | Innbrudd |
| Tyveri | Tyveri |
| Trafikk | Trafikk (minus planned controls) |
| Andre (off by default) | Ulykke, Redning, Skadeverk, Sjø, Dyr, Vær, Arrangement, Andre hendelser |

| Key | Norwegian string |
|---|---|
| `home.title` | Dine steder |
| `home.updated` | Oppdatert for {n} minutter siden |
| `home.add` | Legg til sted |
| `place.calm` | Rolig siste 7 dager |
| `place.new` | {n} ny |
| `new.title` | Nytt sted |
| `new.search` | Søk etter adresse, skole eller sted |
| `new.type` | Type sted |
| `new.radius` | Område rundt stedet |
| `new.smallRadius` | I et så lite område får du bare push når politiet oppgir gate eller adresse. Hendelser oppgitt med et stedsnavn, som «Grønland», vises i listen og i ukesoppsummeringen. |
| `new.preview` | Forhåndsvisning · siste 30 dager |
| `new.categories` | Varsle meg om |
| `new.when / new.push` | Når / Push-varsel · Bare alvorlige |
| `new.save / cancel` | Lagre sted / Avbryt |
| `event.precision` | Hvor presist er dette? |
| `event.why` | Hvorfor fikk jeg dette? |
| `event.updates` | Oppdateringer fra politiet |
| `event.share / fewer` | Del med familien / Færre slike varsler |
| `tier.gate / nabolag / bydel` | Gatenivå / Nabolag / Bydel |
| `source` | Kilde: Politiloggen (NLOD 2.0). Kring er ikke tilknyttet politiet. |

# Appendix C · Geocoder test fixtures

*Each fixture: area field, message text (excerpt) → expected result. Use recorded Kartverket responses so tests run offline.*

*Tests assert exactly what the Expected column states, no more; e.g. #4 asserts only that the result is not Maridalsveien (decided 2026-11-12).*

| # | Input | Expected |
|---|---|---|
| 1 | text «Nødetatene er på vei til Trondheimsveien 33 etter melding om brann i 3 etasje» | method adresse · Trondheimsveien 33 · tier gate (not house number 3) |
| 2 | area «Rosenhoff», text «…sammenstøt … i Trondheimsveien» | method gate_omrade · points near Rosenhoff only · u < 1 000 m |
| 3 | text «I krysset Louises gate/Ullevålsveien har det vært en trafikkulykke» | method kryss · ≈ 75–150 m |
| 4 | area «Tåsentunnelen», text «…avkjøringsrampen mot Maridalsveien» | NOT Maridalsveien (direction filter) |
| 5 | text «…hendelsen er i Økern Torgvei 1» | method adresse · Økern torgvei 1 |
| 6 | area «Nedre Kalbakkvei» | street Nedre Kalbakkvei (not Kalbakkvei) |
| 7 | area «Mosseveien V/ Ulvøya» | parts [Mosseveien, Ulvøya]; long street limited to Ulvøya |
| 8 | category Trafikk, text «Politiet har hatt trafikkontroll i Holtegata» | is_control = true |
| 9 | area «E6 Furuset» | place name Furuset (prefix stripped) |
| 10 | area «Furuset» with API hits {Holdeplass, Tettbebyggelse} | type tettbebyggelse · 1 000 m |
| 11 | area «Sentrum» | alias Oslo sentrum · 1 200 m |
| 12 | text «Holtegata hvor fartsgrensen er 30 km/t» | no house number |
| 13 | text «krysset Hausmannsgate/Storgata» | crossing of «Hausmanns gate» and «Storgata» |
| 14 | area «Bjørndal», text «…sør for Enebakkveien» | place name Bjørndal (street less precise → downgrade) |
| 15 | Kartverket returns HTTP 429 | result None and NOT cached; retried next cycle |

# Appendix D · Glossary

| Term | Meaning |
|---|---|
| Politiloggen | The Norwegian police's public operations log; replaced X/Twitter as the main live channel. |
| Operasjonssentral | Police operations centre that publishes to Politiloggen. |
| Kommune / kommunenummer | Municipality / its 4-digit code (Oslo = 0301). |
| Bydel | City district (Oslo has 15). |
| Tettbebyggelse | Built-up area name in the place-name register (e.g. Furuset); used here as «neighbourhood». |
| SSR | Sentralt stedsnavnregister: Kartverket's place-name register. |
| NLOD 2.0 | Norwegian Licence for Open Government Data; requires attribution. |
| FAU | Foreldrenes arbeidsutvalg: parents' council at a school. |
| Gatenivå / Nabolag / Bydel | The app's precision tiers (≤ 500 m / ≤ 1 500 m / coarser). |

# Appendix E · Sources

- Politiet: Politiloggen and the Politiloggen app: politiet.no/politiloggen
- Politiloggen app, App Store (Norway): apps.apple.com/no/app/politiloggen/id6504481490
- Politipuls, API guide: politipuls.no/politiloggen/ · about: politipuls.no/om · support: politipuls.no/support
- Politipuls, App Store: apps.apple.com/no/app/politipuls-police-norway/id6760539115
- Sivil: sivil.no · App Store: apps.apple.com/no/app/sivil/id6745766928 · Google Play: no.sivil.sivil
- Hendelseslogg: hendelseslogg.no
- TryggeVeier: tryggeveier.no
- Kartverket place-name API user guide: kartverket.no/en/api-and-data/stedsnavndata/brukarrettleiing-stadnamn-api
- Kartverket place-name API listing: data.norge.no (Åpent stedsnavn API fra Kartverket) · ws.geonorge.no/stedsnavn/v1/openapi.json
- Kartverket address API: ws.geonorge.no/adresser/v1
- Allemannsdata MCP servers: allemannsdata.com
- Politikontroller, Google Play listing (500k+ drivers)
- Poliskollen, App Store listing (id6757537288)
- Brottsplatskartan, Home Assistant integration: home-assistant.io/integrations/brottsplatskartan
- Nabohjælp: App Store listing; Ritzau press release on ~290,000 users
- Mother Jones: «It Creates a Culture of Fear»: how crime tracking apps incite unnecessary panic (2019)
- Statens vegvesen DATEX II · MET MetAlerts 2.0 · Entur real-time API (future sources)
- Internal: presisjonstest.py v1–v4 output and manual review, 11 Nov 2026

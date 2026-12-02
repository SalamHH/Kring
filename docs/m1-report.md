# M1 report: API, matching, push, Expo screens

*2 December 2026. Plan: [`plans/m1.md`](plans/m1.md). Spec: §6, §7, §8.5–8.8, §14. Previous: [`m0-report.md`](m0-report.md).*

## Summary

Kring runs end to end on Render and on an iPhone through TestFlight. The worker reads the police log every minute, places incidents, matches them to places and sends a push about 30 seconds after the police publish. Every push in production was delivered, and none was sent twice.

The latency target is met, but on only 3 pushes. Pushes go only to severe incidents (§6.2), and the test places had few of them in 2½ weeks. The numbers say the pipeline is fast, not that the volume is right. That is for the M2 beta.

| M1 definition of done (§14) | Status |
|---|---|
| Internal build on TestFlight | Done (step 12, 17 Nov): build 2 (0.1.0) installs, registers, saves a place and opens Hendelse from a push |
| Push ≤ 2 min end to end | Done: p95 51 s, max 54 s (3 pushes) |

## Measurement (step 13)

**Setup:**
- Production on Render.
- 2 devices with push tokens, and 5 test places around Oslo, all with push on and all 8 categories:
  - hjem, 1000 m
  - jobb, 500 m
  - skole: 2000 m, 1000 m and 1100 m
- Push has been live since step 7 (14 Nov). The places were created from 16 to 25 Nov.
- The numbers were read on 2 December with [`backend/scripts/m1_report.py`](../backend/scripts/m1_report.py), in the worker shell. It is read-only.
- Window: 14 Nov – 2 Dec, about 18 days. That is well over the 2 days the plan asks for.

### Latency

Latency is push `sent_at` − `first_message_at`. It is split into police → ingest (`ingested_at`) and ingest → push.

| | n | p50 | p95 | max |
|---|---|---|---|---|
| **Police → push** | 3 | 30 s | 51 s | 54 s |
| Police → ingest | 3 | 30 s | 51 s | 53 s |
| Ingest → push | 3 | 0.3 s | 0.4 s | 0.4 s |
| Police → ingest, every stored event | 218 | 32 s | 58 s | 66 s |

- Almost all of the latency is the 60-second poll interval. Matching and sending take under half a second.
- The last row covers every event stored since migration 0005, pushed or not. That is about 12 incidents a day in Oslo and Akershus, the same rate as the M0 quarter. No event was stored more than 5 minutes after the police published it, so the worker had no outage long enough to delay an incident. That is why the p95 covers every push and none is left out for an unhealthy worker.
- The worker's last error was «Politiloggen sent invalid JSON» on 27 Nov at 18:28. No stored event was delayed by more than 66 s, so the failed poll lost nothing.

### The pushes

| Sent (Oslo time) | Incident | Category | Police → push | Receipt |
|---|---|---|---|---|
| 18 Nov 20:53 | `26jsm7` | Brann | 30 s | ok |
| 19 Nov 18:29 | `26t8zv` | Ulykke | 53 s | ok |
| 25 Nov 13:24 | `26chh9` | Savnet (in a municipality, not district-wide) | 17 s | ok |

### Volume

| Place | Weeks with push on | Pushes | Per week |
|---|---|---|---|
| hjem, 1000 m | 2.3 | 2 | 0.9 |
| jobb, 500 m | 2.3 | 0 | 0 |
| skole, 2000 m | 1.1 | 0 | 0 |
| skole, 1000 m | 1.1 | 1 | 0.9 |
| skole, 1100 m | 1.1 | 0 | 0 |

That is 3 pushes over about 8 place-weeks, or about 0.4 per place per week. No place came near the limit of 3 a day. This is calm by design, but it is too few pushes to judge the volume yet (§13 metrics, #26).

### Checks

| Check | Result |
|---|---|
| Every push has receipt status ok | Yes: 3 of 3 |
| No (place, event) pair pushed twice | None. The `UNIQUE (place_id, event_id, kind)` constraint also prevents it |
| No (device, district notice) pair pushed twice | None. No district Savnet notice matched in the window, so this rule (D2) was not exercised in production. It is covered by the notifier's tests |

## Mistakes found

- **None in the pushes.** All three were for severe incidents, delivered and fast.
- **Not checked: missed pushes.** The report counts the pushes that were sent. It does not check whether a severe incident matched a place and was not pushed (wrongly outside the time window, or too old at detection). With so few pushes, a replay of the matcher over the window would show whether any are missing.

## Not checked on the phone

- Tapping a push while the app is in the background. It was checked on the simulator in step 11. On the phone it was checked from a cold start only (step 12).

## Open issues for M2 and later

- **#19 (decided 2026-12-02):** one push per device when several of its places match an incident, for the nearest place (spec §6.2). Built after this report; production gets it with the next deploy.
- **Render branch:** both services still deploy from `m1`. After this merge, change `branch: m1` to `branch: main` in `render.yaml` (docs/deploy.md).
- **Next TestFlight build:** it carries the location purpose string for Apple's warning ITMS-90683. That fix is in `app.json` but not yet uploaded.
- **#44:** swipe row of recent incidents on the place card, and a 30-day list per place. The design is decided; two open questions are in the issue.
- **Push volume:** too few pushes to tune against §13. The M2 beta (#25) gives more places and more data. Tuning is #26 (M3).
- **M2 as planned:** weekly digest (#20), settings (#21), «Slett alle data» (#22), privacy policy (#23), store listings (#24), closed beta (#25), «no account, no tracking» (#42).

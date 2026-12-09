-- Test data for the Maestro flows (mobile/.maestro), loaded by scripts/e2e.sh into the LOCAL dev
-- database and removed by down.sql. It sits at Kikut in Nordmarka (Oslo), where real incidents
-- are rare, so the flows can check exact rows. Ids end with the run's number (:run), so «N ny»
-- starts fresh each run. notified_at is set, so the notifier never pushes these.
--
--   e2e-gate   Innbrudd, gatenivå (place name «Kikutstua», ±200 m), 700 m north of Kikut: matches a
--              1 km place, not a 500 m one. Two police updates, for Hendelse's timeline.
--   e2e-gate2  Tyveri, gatenivå (place name «Kikutveien», ±200 m), 650 m south, 3 hours old: the second
--              slide in the swipe row of a 1 km place (M2 step 9). Not a 500 m place, and not Jobb.
--   e2e-bydel  Innbrudd, bydel (place name «Nordmarka», ±2 km), 800 m east: imprecise nearby, for
--              the small-radius note.
--   e2e-notice Savnet, district-wide (D2), for «Fra politidistriktet».
--
-- For the weekly digest (uke.yaml), four incidents at Sognsvann, timed inside the latest digest
-- week that has ended (Sunday 18:00 to Sunday 18:00, Europe/Oslo), which GET /v1/digest counts.
-- The Kikut ones above are timed from now, so they mostly fall in the week that hasn't ended.
--   e2e-week-brann    Brann, severe, gatenivå, 300 m: matched and severe.
--   e2e-week-tyveri   Tyveri, gatenivå, 500 m: matched.
--   e2e-week-bydel    Innbrudd, bydel (±2 km), 800 m: imprecise nearby.
--   e2e-week-trafikk  Trafikk, gatenivå, 400 m: hidden from an Annet place (hidden_traffic).
--
-- For the map (kart.yaml, M2 step 12): one incident in the city, where the map has streets,
-- labels, water and parks to draw. Real incidents near Tøyen may show up beside it; kart.yaml
-- opens this one by its title, so it doesn't count rows.
--   e2e-kart  Innbrudd, gatenivå (place name «Tøyenparken», ±200 m), 500 m north-east of Tøyen skole.
DELETE FROM placement_feedback WHERE event_id LIKE 'e2e-%';
DELETE FROM events WHERE id LIKE 'e2e-%';
DELETE FROM places WHERE label LIKE 'E2E %';

WITH kikut AS (SELECT ST_SetSRID(ST_MakePoint(10.64511, 60.08407), 4326)::geography AS g)
INSERT INTO events (id, district, municipality, kommunenummer, area, category, severity,
                    first_message_at, last_message_at, is_active, geom, uncertainty_m,
                    precision_tier, geocode_method, geocode_match, raw, scope, notified_at)
SELECT 'e2e-gate-' || :'run', 'Oslo Politidistrikt', 'Oslo', '0301', 'Kikutstua', 'Innbrudd', 'normal',
       now() - interval '5 minutes', now() - interval '5 minutes', true,
       ST_Project(g, 700, 0), 200, 'gate', 'stedsnavn', 'Kikutstua', '{}'::jsonb, 'kommune', now()
FROM kikut
UNION ALL
SELECT 'e2e-gate2-' || :'run', 'Oslo Politidistrikt', 'Oslo', '0301', 'Kikutveien', 'Tyveri', 'normal',
       now() - interval '3 hours', now() - interval '3 hours', false,
       ST_Project(g, 650, pi()), 200, 'gate', 'stedsnavn', 'Kikutveien', '{}'::jsonb, 'kommune', now()
FROM kikut
UNION ALL
SELECT 'e2e-bydel-' || :'run', 'Oslo Politidistrikt', 'Oslo', '0301', 'Nordmarka', 'Innbrudd', 'normal',
       now() - interval '2 hours', now() - interval '2 hours', false,
       ST_Project(g, 800, pi() / 2), 2000, 'bydel', 'stedsnavn', 'Nordmarka', '{}'::jsonb, 'kommune', now()
FROM kikut
UNION ALL
SELECT 'e2e-notice-' || :'run', 'Oslo Politidistrikt', NULL, NULL, NULL, 'Savnet', 'severe',
       now() - interval '1 hour', now() - interval '1 hour', true,
       NULL, NULL, NULL, NULL, NULL, '{}'::jsonb, 'distrikt', now()
FROM kikut;

WITH sognsvann AS (SELECT ST_SetSRID(ST_MakePoint(10.72891, 59.97499), 4326)::geography AS g),
     week AS (
       SELECT (date_trunc('week', (now() AT TIME ZONE 'Europe/Oslo') + interval '6 hours') - interval '6 hours')
              AT TIME ZONE 'Europe/Oslo' AS ends
     ),
     e (id, category, severity, tier, uncertainty, distance, azimuth, before_end) AS (VALUES
       ('brann',   'Brann',    'severe', 'gate',  100,  300, 0,         interval '2 days'),
       ('tyveri',  'Tyveri',   'normal', 'gate',  100,  500, pi() / 2,  interval '3 days'),
       ('bydel',   'Innbrudd', 'normal', 'bydel', 2000, 800, pi(),      interval '1 day'),
       ('trafikk', 'Trafikk',  'normal', 'gate',  100,  400, 3 * pi() / 2, interval '4 days'))
INSERT INTO events (id, district, municipality, kommunenummer, area, category, severity,
                    first_message_at, last_message_at, is_active, geom, uncertainty_m,
                    precision_tier, geocode_method, geocode_match, raw, scope, notified_at)
SELECT 'e2e-week-' || e.id || '-' || :'run', 'Oslo Politidistrikt', 'Oslo', '0301', 'Sognsvann', e.category,
       e.severity, week.ends - e.before_end, week.ends - e.before_end, false,
       ST_Project(sognsvann.g, e.distance, e.azimuth), e.uncertainty, e.tier, 'stedsnavn', 'Sognsvann',
       '{}'::jsonb, 'kommune', now()
FROM e, sognsvann, week;

WITH toyen AS (SELECT ST_SetSRID(ST_MakePoint(10.77318, 59.91483), 4326)::geography AS g)
INSERT INTO events (id, district, municipality, kommunenummer, area, category, severity,
                    first_message_at, last_message_at, is_active, geom, uncertainty_m,
                    precision_tier, geocode_method, geocode_match, raw, scope, notified_at)
SELECT 'e2e-kart-' || :'run', 'Oslo Politidistrikt', 'Oslo', '0301', 'Tøyenparken', 'Innbrudd', 'normal',
       now() - interval '1 minute', now() - interval '1 minute', true,
       ST_Project(g, 500, pi() / 4), 200, 'gate', 'stedsnavn', 'Tøyenparken', '{}'::jsonb, 'kommune', now()
FROM toyen;

INSERT INTO event_messages (event_id, seq, created_at, text)
SELECT id, 1, first_message_at,
       CASE WHEN scope = 'distrikt' THEN 'E2E-test: Politiet ber om tips om en savnet person.'
            WHEN id LIKE 'e2e-week-%' THEN 'E2E-test: Ukesammendrag.'
            WHEN id LIKE 'e2e-kart-%' THEN 'E2E-test: Innbrudd i en leilighet. Politiet er på stedet.'
            WHEN category = 'Tyveri' THEN 'E2E-test: En sykkel er stjålet fra en parkeringsplass.'
            ELSE 'E2E-test: Innbrudd i en hytte. Politiet er på stedet.' END
FROM events WHERE id LIKE 'e2e-%';

INSERT INTO event_messages (event_id, seq, created_at, text)
SELECT id, 2, first_message_at + interval '3 minutes', 'E2E-test: Ingen er pågrepet.'
FROM events WHERE id LIKE 'e2e-gate-%';

-- Real incidents near Kikut would change the counts the flows expect.
SELECT CASE WHEN count(*) > 0 THEN 'warning: ' || count(*) || ' real incidents near Kikut in the last 7 days; hjem.yaml may fail'
            ELSE 'fixtures loaded (run ' || :'run' || ')' END AS e2e
FROM events
WHERE id NOT LIKE 'e2e-%' AND geom IS NOT NULL AND first_message_at > now() - interval '7 days'
  AND ST_DWithin(geom, ST_SetSRID(ST_MakePoint(10.64511, 60.08407), 4326)::geography, 3000);

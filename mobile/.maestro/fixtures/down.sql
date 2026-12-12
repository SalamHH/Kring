-- Removes what up.sql and the flows made (messages go with their events; placement_feedback has
-- no foreign keys, so its rows for the test incidents are removed by hand).
DELETE FROM placement_feedback WHERE event_id LIKE 'e2e-%';
DELETE FROM events WHERE id LIKE 'e2e-%';
DELETE FROM places WHERE label LIKE 'E2E %';

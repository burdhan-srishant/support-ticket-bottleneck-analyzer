INSERT INTO queues VALUES
  ('inbox','Intake',1),('triage','Triage',2),('specialist','Specialist',3),('fix','Resolution',4);
INSERT INTO priorities VALUES ('urgent',480),('standard',1440);
-- Times are integer UTC minutes since 2026-11-01 00:00 UTC.
-- 112 fictional tickets, four per day. This generator is deterministic.
CREATE TEMP TABLE sample AS
WITH RECURSIVE ids(id) AS (VALUES(1) UNION ALL SELECT id + 1 FROM ids WHERE id < 112),
facts AS (
  SELECT id, (((id - 1) / 4) + 2) * 1440 + 480 + ((id - 1) % 4) * 90 AS opened,
     CASE WHEN id % 5 = 0 THEN 'urgent' ELSE 'standard' END AS priority,
     CASE WHEN id % 7 = 0 THEN 'Reporting'
          WHEN id % 4 IN (0, 1) THEN 'Account access'
          WHEN id % 4 = 2 THEN 'Billing'
          ELSE 'Integration' END AS issue,
     CASE WHEN id % 4 <> 2 THEN 1 ELSE 0 END AS needs_specialist,
     id % 23 = 0 OR id IN (105, 110, 112) AS is_open
  FROM ids
)
SELECT *, opened + 14 + id % 21 AS inbox_exit,
   10 + id % 19 AS wait_triage, 27 + id % 48 AS triage_work,
   CASE issue WHEN 'Account access' THEN 210 + (id * 31) % 1220
              WHEN 'Integration' THEN 110 + (id * 17) % 430
              ELSE 35 + (id * 11) % 235 END AS wait_specialist,
   32 + id % 99 AS specialist_work, 8 + id % 45 AS wait_fix,
   24 + id % 81 AS fix_work
FROM facts;
CREATE TEMP VIEW itinerary AS
SELECT *, inbox_exit + wait_triage AS triage_entry,
   inbox_exit + wait_triage + triage_work AS triage_exit,
   inbox_exit + wait_triage + triage_work + wait_specialist AS specialist_entry,
   inbox_exit + wait_triage + triage_work + wait_specialist + specialist_work AS specialist_exit
FROM sample;
CREATE TEMP VIEW journey AS
SELECT *, CASE WHEN needs_specialist THEN specialist_exit + wait_fix ELSE triage_exit + wait_fix END AS fix_entry
FROM itinerary;
INSERT INTO tickets
SELECT id, issue, priority, opened, CASE WHEN NOT is_open THEN fix_entry + fix_work END FROM journey;
INSERT INTO queue_visits
SELECT id, 1, 'inbox', opened, inbox_exit FROM journey
UNION ALL SELECT id, 2, 'triage', triage_entry, triage_exit FROM journey
UNION ALL SELECT id, 3, 'specialist', specialist_entry,
    CASE WHEN NOT is_open THEN specialist_exit END FROM journey WHERE needs_specialist
UNION ALL SELECT id, 3 + needs_specialist, 'fix', fix_entry,
    CASE WHEN NOT is_open THEN fix_entry + fix_work END FROM journey WHERE NOT is_open OR NOT needs_specialist;
DROP VIEW journey;
DROP VIEW itinerary;
DROP TABLE sample;

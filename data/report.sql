-- Opening-cohort analysis at an explicit snapshot. Every measure is calculated in SQLite.
WITH cohort AS (
  SELECT t.*, p.target_minutes,
         MIN(COALESCE(t.closed_at, :as_of), :as_of) - t.opened_at AS elapsed,
         t.closed_at IS NULL OR t.closed_at > :as_of AS still_open
  FROM tickets t JOIN priorities p ON p.id = t.priority
  WHERE t.opened_at >= :since AND t.opened_at < :as_of
    AND (:priority = 'all' OR t.priority = :priority)
    AND (:issue = 'all' OR t.issue = :issue)
),
selected AS (
  SELECT *, elapsed > target_minutes AS breached FROM cohort
),
gaps AS (
  SELECT h.*, a.label AS source, b.label AS destination
  FROM handoffs h JOIN selected t ON t.id = h.ticket_id
  JOIN queues a ON a.id = h.from_queue JOIN queues b ON b.id = h.to_queue
  JOIN queue_visits v ON v.ticket_id = h.ticket_id AND v.step = h.step
  WHERE v.entered_at <= :as_of
),
gap_ranks AS (
  SELECT *, ROW_NUMBER() OVER route AS seq, COUNT(*) OVER pair AS size
  FROM gaps
  WINDOW pair AS (PARTITION BY from_queue, to_queue),
         route AS (pair ORDER BY gap_minutes, ticket_id, step)
),
route_report AS (
  SELECT source, destination, COUNT(*) AS n, ROUND(AVG(gap_minutes)) AS average,
         MAX(CASE WHEN seq = (9 * size + 9) / 10 THEN gap_minutes END) AS p90,
         COUNT(*) FILTER (WHERE gap_minutes > :wait_limit) AS slow
  FROM gap_ranks GROUP BY from_queue,to_queue,source,destination ORDER BY p90 DESC, source, destination
),
issue_report AS (
  SELECT issue, COUNT(*) AS n, SUM(breached) AS breaches,
         ROUND(100.0 * SUM(breached) / COUNT(*)) AS breach_rate
  FROM selected GROUP BY issue ORDER BY breaches DESC, n DESC, issue
),
ticket_report AS (
  SELECT id, issue, priority, elapsed, target_minutes, still_open, elapsed - target_minutes AS late
  FROM selected WHERE breached ORDER BY late DESC, id ASC
)
SELECT json_object(
  'total', COUNT(*),
  'open', COALESCE(SUM(still_open), 0),
  'breaches', COALESCE(SUM(breached), 0),
  'rate', ROUND(100.0 * SUM(breached) / NULLIF(COUNT(*), 0)),
  'routes', json((SELECT json_group_array(json_object(
     'source',source,'destination',destination,'n',n,'average',average,'p90',p90,'slow',slow))
    FROM route_report)),
  'issues', json((SELECT json_group_array(json_object(
     'issue', issue,'n',n,'breaches',breaches,'rate',breach_rate)) FROM issue_report)),
  'tickets', json((SELECT json_group_array(json_object(
     'id',id,'issue',issue,'priority',priority,'elapsed',elapsed,'target',target_minutes,'open',still_open,'late',late))
    FROM ticket_report))
) AS report FROM selected;

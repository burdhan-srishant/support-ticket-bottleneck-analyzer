PRAGMA foreign_keys = ON;
CREATE TABLE queues (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  position INTEGER NOT NULL UNIQUE
) STRICT;
CREATE TABLE priorities (
  id TEXT PRIMARY KEY,
  target_minutes INTEGER NOT NULL CHECK (target_minutes > 0)
) STRICT;
CREATE TABLE tickets (
  id INTEGER PRIMARY KEY,
  issue TEXT NOT NULL,
  priority TEXT NOT NULL REFERENCES priorities(id),
  opened_at INTEGER NOT NULL CHECK (opened_at >= 0),
  closed_at INTEGER CHECK (closed_at >= opened_at)
) STRICT;
CREATE TABLE queue_visits (
  ticket_id INTEGER NOT NULL REFERENCES tickets(id),
  step INTEGER NOT NULL CHECK (step > 0),
  queue_id TEXT NOT NULL REFERENCES queues(id),
  entered_at INTEGER NOT NULL CHECK (entered_at >= 0),
  exited_at INTEGER CHECK (exited_at >= entered_at),
  PRIMARY KEY(ticket_id, step)
) STRICT;
CREATE INDEX tickets_opened_at ON tickets(opened_at);
CREATE VIEW handoffs AS
SELECT ticket_id, step, from_queue, queue_id AS to_queue, entered_at - previous_exit AS gap_minutes
FROM (
  SELECT ticket_id, step, queue_id, entered_at,
         LAG(queue_id) OVER route AS from_queue,
         LAG(exited_at) OVER route AS previous_exit
  FROM queue_visits
  WINDOW route AS (PARTITION BY ticket_id ORDER BY step)
)
WHERE from_queue <> queue_id AND entered_at >= previous_exit;

CREATE TABLE evidence (
  id TEXT PRIMARY KEY,
  area TEXT NOT NULL,
  subject TEXT NOT NULL,
  kind TEXT NOT NULL,
  observed TEXT NOT NULL,
  claim TEXT NOT NULL,
  locator TEXT NOT NULL,
  limits TEXT NOT NULL,
  edits TEXT NOT NULL,
  credit TEXT NOT NULL,
  source TEXT NOT NULL,
  camera TEXT NOT NULL,
  permission TEXT NOT NULL,
  created TEXT NOT NULL,
  batch TEXT NOT NULL
);
CREATE INDEX evidence_object ON evidence(area,subject,created);
CREATE INDEX evidence_batch ON evidence(batch);
CREATE INDEX evidence_date ON evidence(created);
CREATE TABLE evidence_events (
  id TEXT NOT NULL REFERENCES evidence(id),
  revision INTEGER NOT NULL,
  status TEXT NOT NULL,
  note TEXT NOT NULL,
  link TEXT NOT NULL,
  reviewer TEXT NOT NULL,
  checked TEXT NOT NULL,
  area TEXT,
  subject TEXT,
  PRIMARY KEY(id, revision)
);
CREATE VIEW evidence_library AS
  SELECT e.id,e.batch,e.area AS original_area,e.subject AS original_subject,
    coalesce(v.area,e.area) AS area,coalesce(v.subject,e.subject) AS subject,
    e.kind,e.observed,e.claim,e.locator,e.limits,e.edits,e.credit,e.source,e.camera,
    e.permission,e.created,v.status,v.revision
  FROM evidence e JOIN evidence_events v
  ON v.id=e.id AND v.revision=(SELECT max(revision) FROM evidence_events WHERE id=e.id);
-- A hard limit independent of client checks and Turnstile.
CREATE TRIGGER evidence_limit BEFORE INSERT ON evidence
WHEN (SELECT count(*) FROM evidence WHERE created >= substr(NEW.created,1,10)) >= 100
BEGIN SELECT RAISE(ABORT,'daily evidence limit'); END;

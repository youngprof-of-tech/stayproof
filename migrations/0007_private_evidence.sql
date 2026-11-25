ALTER TABLE checklist_template_items ADD COLUMN evidence_required INTEGER NOT NULL DEFAULT 0 CHECK (evidence_required IN (0,1));
ALTER TABLE cleaning_job_items ADD COLUMN evidence_required INTEGER NOT NULL DEFAULT 0 CHECK (evidence_required IN (0,1));

CREATE TABLE evidence_items (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  cleaning_job_id TEXT NOT NULL,
  job_item_id TEXT,
  inventory_id TEXT,
  stage TEXT NOT NULL CHECK (stage IN ('before','after')),
  uploader_user_id TEXT NOT NULL REFERENCES user(id),
  original_object_key TEXT NOT NULL UNIQUE,
  media_type TEXT NOT NULL CHECK (media_type IN ('image/jpeg','image/png','image/webp')),
  verified_byte_size INTEGER NOT NULL CHECK (verified_byte_size > 0),
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  sha256_digest TEXT NOT NULL,
  processing_status TEXT NOT NULL CHECK (processing_status IN ('ready','failed')),
  server_received_at TEXT NOT NULL,
  device_reported_capture_at TEXT,
  capture_offset TEXT,
  prior_evidence_id TEXT,
  correction_revision INTEGER NOT NULL DEFAULT 1 CHECK (correction_revision > 0),
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, location_id) REFERENCES locations(organization_id, id),
  FOREIGN KEY (organization_id, unit_id) REFERENCES units(organization_id, id),
  FOREIGN KEY (organization_id, cleaning_job_id) REFERENCES cleaning_jobs(organization_id, id),
  FOREIGN KEY (organization_id, job_item_id) REFERENCES cleaning_job_items(organization_id, id),
  FOREIGN KEY (organization_id, inventory_id) REFERENCES inventory_records(organization_id, id),
  FOREIGN KEY (organization_id, prior_evidence_id) REFERENCES evidence_items(organization_id, id)
);
CREATE INDEX evidence_job_stage ON evidence_items(organization_id, cleaning_job_id, stage, server_received_at);
CREATE INDEX evidence_subject_stage ON evidence_items(organization_id, job_item_id, stage, server_received_at);

CREATE TABLE evidence_variants (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  variant TEXT NOT NULL CHECK (variant IN ('thumbnail','display')),
  private_object_key TEXT NOT NULL UNIQUE,
  media_type TEXT NOT NULL,
  verified_byte_size INTEGER NOT NULL CHECK (verified_byte_size > 0),
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  sha256_digest TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (evidence_id, variant),
  FOREIGN KEY (organization_id, evidence_id) REFERENCES evidence_items(organization_id, id)
);

CREATE TABLE evidence_idempotency (
  organization_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id, actor_id, idempotency_key),
  FOREIGN KEY (organization_id, evidence_id) REFERENCES evidence_items(organization_id, id)
);

CREATE TABLE evidence_audit_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  action TEXT NOT NULL,
  safe_detail_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id, evidence_id) REFERENCES evidence_items(organization_id, id)
);
CREATE INDEX evidence_audit_history ON evidence_audit_events(organization_id, evidence_id, created_at, id);

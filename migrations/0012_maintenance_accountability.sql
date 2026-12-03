-- Phase 5B: location-scoped maintenance accountability and private repair evidence.
CREATE TABLE maintenance_workers (
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id),
  display_name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (organization_id,user_id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

CREATE TABLE maintenance_worker_locations (
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  assigned_by TEXT NOT NULL REFERENCES user(id),
  assigned_at TEXT NOT NULL,
  PRIMARY KEY (organization_id,user_id,location_id),
  FOREIGN KEY (organization_id,user_id) REFERENCES maintenance_workers(organization_id,user_id),
  FOREIGN KEY (organization_id,location_id) REFERENCES locations(organization_id,id)
);
CREATE INDEX maintenance_worker_location_scope ON maintenance_worker_locations(organization_id,location_id,user_id);

CREATE TABLE maintenance_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  inventory_id TEXT NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('low','normal','high','urgent')),
  description TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reported','assigned','in_progress','submitted','verified','correction_required','closed')),
  reported_by TEXT NOT NULL REFERENCES user(id),
  reported_at TEXT NOT NULL,
  assigned_worker_id TEXT,
  assigned_by TEXT REFERENCES user(id),
  assigned_at TEXT,
  started_at TEXT,
  work_performed TEXT,
  parts_replaced TEXT,
  cost_minor INTEGER CHECK (cost_minor IS NULL OR cost_minor >= 0),
  currency TEXT CHECK (currency IS NULL OR length(currency)=3),
  functional_test_result TEXT CHECK (functional_test_result IS NULL OR functional_test_result IN ('passed','failed','not_tested')),
  completion_notes TEXT,
  submitted_at TEXT,
  reviewed_by TEXT REFERENCES user(id),
  reviewed_at TEXT,
  review_notes TEXT,
  closed_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,location_id) REFERENCES locations(organization_id,id),
  FOREIGN KEY (organization_id,inventory_id) REFERENCES inventory_records(organization_id,id),
  FOREIGN KEY (organization_id,assigned_worker_id) REFERENCES maintenance_workers(organization_id,user_id)
);
CREATE INDEX maintenance_jobs_manager_queue ON maintenance_jobs(organization_id,location_id,status,priority,updated_at);
CREATE INDEX maintenance_jobs_worker_queue ON maintenance_jobs(organization_id,assigned_worker_id,status,updated_at);
CREATE INDEX maintenance_jobs_asset_history ON maintenance_jobs(organization_id,inventory_id,reported_at,id);

CREATE TABLE maintenance_job_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  detail_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id,job_id) REFERENCES maintenance_jobs(organization_id,id)
);
CREATE INDEX maintenance_job_history ON maintenance_job_events(organization_id,job_id,created_at,id);

CREATE TABLE maintenance_evidence (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  inventory_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('report','before_repair','repair','receipt')),
  uploader_user_id TEXT NOT NULL REFERENCES user(id),
  original_object_key TEXT NOT NULL UNIQUE,
  media_type TEXT NOT NULL CHECK (media_type IN ('image/jpeg','image/png','image/webp')),
  verified_byte_size INTEGER NOT NULL CHECK (verified_byte_size > 0),
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  sha256_digest TEXT NOT NULL,
  server_received_at TEXT NOT NULL,
  device_reported_capture_at TEXT,
  capture_offset TEXT,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,job_id) REFERENCES maintenance_jobs(organization_id,id),
  FOREIGN KEY (organization_id,inventory_id) REFERENCES inventory_records(organization_id,id)
);
CREATE INDEX maintenance_evidence_history ON maintenance_evidence(organization_id,job_id,server_received_at,id);

CREATE TABLE maintenance_idempotency (
  organization_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id,actor_id,operation,idempotency_key)
);

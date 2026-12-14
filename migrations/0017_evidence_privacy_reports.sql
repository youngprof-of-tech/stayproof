-- Phase 6B: immutable accountability report manifests and non-destructive evidence lifecycle controls.
CREATE TABLE report_snapshots (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  report_type TEXT NOT NULL CHECK (report_type IN ('guest_condition','cleaning','maintenance','investigation')),
  source_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  unit_id TEXT,
  generated_by TEXT NOT NULL REFERENCES user(id),
  generated_at TEXT NOT NULL,
  report_version INTEGER NOT NULL DEFAULT 1 CHECK (report_version > 0),
  manifest_json TEXT NOT NULL,
  manifest_sha256 TEXT NOT NULL,
  pdf_object_key TEXT NOT NULL UNIQUE,
  pdf_sha256 TEXT NOT NULL,
  pdf_byte_size INTEGER NOT NULL CHECK (pdf_byte_size > 0),
  status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('ready','withdrawn','expired')),
  withdrawn_by TEXT REFERENCES user(id),
  withdrawn_at TEXT,
  withdrawal_reason TEXT,
  expires_at TEXT,
  idempotency_key TEXT NOT NULL,
  UNIQUE (organization_id,id),
  UNIQUE (organization_id,generated_by,idempotency_key),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (organization_id,location_id) REFERENCES locations(organization_id,id),
  FOREIGN KEY (organization_id,unit_id) REFERENCES units(organization_id,id)
);
CREATE INDEX report_snapshots_source ON report_snapshots(organization_id,report_type,source_id,generated_at,id);
CREATE INDEX report_snapshots_scope ON report_snapshots(organization_id,location_id,unit_id,status,generated_at);

CREATE TABLE report_access_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  report_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  action TEXT NOT NULL CHECK (action IN ('generated','viewed','downloaded','withdrawn','denied')),
  created_at TEXT NOT NULL,
  detail_json TEXT,
  FOREIGN KEY (organization_id,report_id) REFERENCES report_snapshots(organization_id,id)
);
CREATE INDEX report_access_history ON report_access_events(organization_id,report_id,created_at,id);

CREATE TABLE evidence_retention_policies (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('cleaning','guest_condition','maintenance','investigation','generated_report','retired_asset')),
  retention_days INTEGER CHECK (retention_days IS NULL OR retention_days BETWEEN 1 AND 3650),
  automatic_deletion_enabled INTEGER NOT NULL DEFAULT 0 CHECK (automatic_deletion_enabled=0),
  updated_by TEXT NOT NULL REFERENCES user(id),
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id,category),
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

CREATE TABLE evidence_preservation_holds (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('cleaning_evidence','stay_evidence','maintenance_evidence','report')),
  resource_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  placed_by TEXT NOT NULL REFERENCES user(id),
  placed_at TEXT NOT NULL,
  released_by TEXT REFERENCES user(id),
  released_at TEXT,
  release_reason TEXT,
  UNIQUE (organization_id,id),
  CHECK ((released_by IS NULL AND released_at IS NULL) OR (released_by IS NOT NULL AND released_at IS NOT NULL))
);
CREATE INDEX evidence_holds_active ON evidence_preservation_holds(organization_id,resource_type,resource_id) WHERE released_at IS NULL;

CREATE TABLE evidence_lifecycle_requests (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('cleaning_evidence','stay_evidence','maintenance_evidence','report')),
  resource_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('review','restrict','delete')),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','held','approved','rejected','partially_failed','completed')),
  requested_by TEXT NOT NULL REFERENCES user(id),
  requested_at TEXT NOT NULL,
  reviewed_by TEXT REFERENCES user(id),
  reviewed_at TEXT,
  review_notes TEXT,
  idempotency_key TEXT NOT NULL,
  UNIQUE (organization_id,requested_by,idempotency_key),
  UNIQUE (organization_id,id)
);

CREATE TABLE evidence_lifecycle_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  action TEXT NOT NULL,
  detail_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id,request_id) REFERENCES evidence_lifecycle_requests(organization_id,id)
);
CREATE INDEX evidence_lifecycle_history ON evidence_lifecycle_events(organization_id,request_id,created_at,id);

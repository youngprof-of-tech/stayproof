-- Phase 6B closure and Phase 6C physical QR identity foundation.
ALTER TABLE report_snapshots ADD COLUMN audience TEXT NOT NULL DEFAULT 'manager'
  CHECK (audience IN ('manager','owner_viewer'));
CREATE UNIQUE INDEX report_snapshot_revision
  ON report_snapshots(organization_id,report_type,source_id,audience,report_version);

CREATE TABLE asset_qr_labels (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  inventory_id TEXT NOT NULL,
  token_digest TEXT NOT NULL UNIQUE,
  token_version INTEGER NOT NULL DEFAULT 1 CHECK (token_version=1),
  short_reference TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending_attachment','active','damaged','lost','revoked','replaced','retired')),
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL,
  attached_by TEXT REFERENCES user(id),
  attached_at TEXT,
  ended_by TEXT REFERENCES user(id),
  ended_at TEXT,
  replaced_by_label_id TEXT,
  idempotency_key TEXT NOT NULL,
  UNIQUE (organization_id,id),
  UNIQUE (organization_id,created_by,idempotency_key),
  FOREIGN KEY (organization_id,inventory_id) REFERENCES inventory_records(organization_id,id)
);
CREATE UNIQUE INDEX asset_qr_one_current_label
  ON asset_qr_labels(organization_id,inventory_id)
  WHERE status IN ('pending_attachment','active','damaged','lost');
CREATE INDEX asset_qr_inventory_history
  ON asset_qr_labels(organization_id,inventory_id,created_at,id);

CREATE TABLE asset_qr_label_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  label_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  detail_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id,label_id) REFERENCES asset_qr_labels(organization_id,id)
);
CREATE INDEX asset_qr_label_history
  ON asset_qr_label_events(organization_id,label_id,created_at,id);

CREATE TABLE asset_verification_requirements (
  organization_id TEXT NOT NULL,
  inventory_id TEXT NOT NULL,
  serial_comparison_required INTEGER NOT NULL DEFAULT 0 CHECK (serial_comparison_required IN (0,1)),
  photograph_required INTEGER NOT NULL DEFAULT 0 CHECK (photograph_required IN (0,1)),
  functional_check_required INTEGER NOT NULL DEFAULT 0 CHECK (functional_check_required IN (0,1)),
  updated_by TEXT NOT NULL REFERENCES user(id),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (organization_id,inventory_id),
  FOREIGN KEY (organization_id,inventory_id) REFERENCES inventory_records(organization_id,id)
);

CREATE TABLE asset_verification_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  inventory_id TEXT NOT NULL,
  label_id TEXT,
  actor_id TEXT NOT NULL REFERENCES user(id),
  method TEXT NOT NULL CHECK (method IN ('qr_scan','manual_reference','manual_absence')),
  context_type TEXT NOT NULL CHECK (context_type IN ('inventory','cleaning_job','stay_inspection','maintenance_job')),
  context_id TEXT,
  presence TEXT NOT NULL CHECK (presence IN ('present','present_damaged','present_faulty','suspected_replacement','missing','unable_to_verify')),
  label_integrity TEXT CHECK (label_integrity IN ('intact','damaged','missing','suspected_replacement','not_observed')),
  serial_comparison TEXT CHECK (serial_comparison IN ('matched','mismatched','not_checked','not_available')),
  functional_result TEXT CHECK (functional_result IN ('passed','failed','not_checked')),
  condition_note TEXT,
  device_observed_at TEXT,
  server_received_at TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'recorded' CHECK (review_status IN ('recorded','review_required','reviewed','correction_required')),
  idempotency_key TEXT NOT NULL,
  UNIQUE (organization_id,id),
  UNIQUE (organization_id,actor_id,idempotency_key),
  FOREIGN KEY (organization_id,inventory_id) REFERENCES inventory_records(organization_id,id),
  FOREIGN KEY (organization_id,label_id) REFERENCES asset_qr_labels(organization_id,id)
);
CREATE INDEX asset_verification_history
  ON asset_verification_events(organization_id,inventory_id,server_received_at,id);
CREATE INDEX asset_verification_context
  ON asset_verification_events(organization_id,context_type,context_id,server_received_at,id);

-- Phase 6C.1 contextual authorization, identification and audit integrity.
CREATE TABLE qr_identification_grants (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  inventory_id TEXT NOT NULL,
  label_id TEXT NOT NULL,
  token_digest TEXT NOT NULL UNIQUE,
  capture_method TEXT NOT NULL CHECK (capture_method IN ('camera_capture','manual_payload')),
  context_type TEXT NOT NULL CHECK (context_type IN ('inventory','cleaning_job','stay_inspection','maintenance_job')),
  context_id TEXT,
  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,inventory_id) REFERENCES inventory_records(organization_id,id),
  FOREIGN KEY (organization_id,label_id) REFERENCES asset_qr_labels(organization_id,id)
);
CREATE INDEX qr_identification_actor_context
  ON qr_identification_grants(organization_id,actor_id,context_type,context_id,expires_at);

CREATE TABLE qr_operation_idempotency (
  organization_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  operation TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_fingerprint TEXT NOT NULL,
  target_id TEXT NOT NULL,
  result_id TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id,actor_id,operation,idempotency_key),
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

ALTER TABLE asset_verification_events ADD COLUMN identification_grant_id TEXT;
ALTER TABLE asset_verification_events ADD COLUMN identification_method TEXT
  CHECK (identification_method IN ('camera_capture','manual_payload','manual_reference','manual_absence'));
ALTER TABLE asset_verification_events ADD COLUMN completion_status TEXT NOT NULL DEFAULT 'complete'
  CHECK (completion_status IN ('complete','incomplete'));
ALTER TABLE asset_verification_events ADD COLUMN serial_required_snapshot INTEGER NOT NULL DEFAULT 0
  CHECK (serial_required_snapshot IN (0,1));
ALTER TABLE asset_verification_events ADD COLUMN photograph_required_snapshot INTEGER NOT NULL DEFAULT 0
  CHECK (photograph_required_snapshot IN (0,1));
ALTER TABLE asset_verification_events ADD COLUMN functional_required_snapshot INTEGER NOT NULL DEFAULT 0
  CHECK (functional_required_snapshot IN (0,1));
ALTER TABLE asset_verification_events ADD COLUMN request_fingerprint TEXT;
CREATE UNIQUE INDEX asset_verification_identification_once
  ON asset_verification_events(organization_id,identification_grant_id)
  WHERE identification_grant_id IS NOT NULL;

-- Phase 4C completion: immutable manager inspection snapshots and private evidence.
ALTER TABLE guest_stays ADD COLUMN pre_checkin_inspection_id TEXT;
ALTER TABLE guest_stays ADD COLUMN post_checkout_inspection_id TEXT;
ALTER TABLE condition_discrepancies ADD COLUMN earlier_observation_id TEXT;
ALTER TABLE condition_discrepancies ADD COLUMN later_observation_id TEXT;

CREATE TABLE stay_inspections (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  stay_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('pre_checkin','post_checkout')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  started_by TEXT NOT NULL REFERENCES user(id),
  started_at TEXT NOT NULL,
  submitted_by TEXT REFERENCES user(id),
  submitted_at TEXT,
  UNIQUE (organization_id,id),
  UNIQUE (organization_id,stay_id,phase),
  FOREIGN KEY (organization_id,stay_id) REFERENCES guest_stays(organization_id,id),
  FOREIGN KEY (organization_id,location_id) REFERENCES locations(organization_id,id),
  FOREIGN KEY (organization_id,unit_id) REFERENCES units(organization_id,id)
);
CREATE INDEX stay_inspections_scope ON stay_inspections(organization_id,location_id,status,started_at);

CREATE TABLE stay_inspection_items (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  inspection_id TEXT NOT NULL,
  inventory_id TEXT NOT NULL,
  snapshot_name TEXT NOT NULL,
  snapshot_kind TEXT NOT NULL,
  snapshot_category TEXT,
  snapshot_placement TEXT,
  snapshot_inventory_status TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  UNIQUE (organization_id,inspection_id,inventory_id),
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,inspection_id) REFERENCES stay_inspections(organization_id,id),
  FOREIGN KEY (organization_id,inventory_id) REFERENCES inventory_records(organization_id,id)
);
CREATE INDEX stay_inspection_items_order ON stay_inspection_items(organization_id,inspection_id,sort_order);

CREATE TABLE stay_inspection_observations (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  inspection_id TEXT NOT NULL,
  inspection_item_id TEXT NOT NULL,
  condition TEXT NOT NULL CHECK (condition IN ('good','damaged','faulty','missing','not_checked')),
  notes TEXT,
  recorded_by TEXT NOT NULL REFERENCES user(id),
  server_recorded_at TEXT NOT NULL,
  correction_of_id TEXT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  is_current INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0,1)),
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,inspection_id) REFERENCES stay_inspections(organization_id,id),
  FOREIGN KEY (organization_id,inspection_item_id) REFERENCES stay_inspection_items(organization_id,id),
  FOREIGN KEY (organization_id,correction_of_id) REFERENCES stay_inspection_observations(organization_id,id)
);
CREATE UNIQUE INDEX stay_observation_current ON stay_inspection_observations(organization_id,inspection_item_id) WHERE is_current=1;

CREATE TABLE stay_inspection_evidence (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  inspection_id TEXT NOT NULL,
  observation_id TEXT NOT NULL,
  inventory_id TEXT NOT NULL,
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
  FOREIGN KEY (organization_id,inspection_id) REFERENCES stay_inspections(organization_id,id),
  FOREIGN KEY (organization_id,observation_id) REFERENCES stay_inspection_observations(organization_id,id),
  FOREIGN KEY (organization_id,inventory_id) REFERENCES inventory_records(organization_id,id)
);
CREATE INDEX stay_evidence_observation ON stay_inspection_evidence(organization_id,observation_id,server_received_at);

CREATE TABLE stay_inspection_evidence_variants (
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
  UNIQUE (evidence_id,variant),
  FOREIGN KEY (organization_id,evidence_id) REFERENCES stay_inspection_evidence(organization_id,id)
);

CREATE TABLE stay_inspection_idempotency (
  organization_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id,actor_id,operation,idempotency_key)
);

CREATE TABLE stay_inspection_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  inspection_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  action TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id,inspection_id) REFERENCES stay_inspections(organization_id,id)
);

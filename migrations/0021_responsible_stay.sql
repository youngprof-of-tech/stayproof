-- Phase 6D: optional Responsible Stay pilot. Additive, tenant-scoped and disabled by default.
CREATE TABLE responsible_stay_programs (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL UNIQUE REFERENCES organizations(id),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  updated_by TEXT NOT NULL REFERENCES user(id),
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  UNIQUE (organization_id,id)
);

CREATE TABLE responsible_stay_rule_versions (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  program_id TEXT NOT NULL,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  eligibility_conditions TEXT NOT NULL,
  property_care_requirements TEXT NOT NULL,
  energy_target_value REAL,
  energy_target_unit TEXT CHECK (energy_target_unit IS NULL OR energy_target_unit IN ('kWh','Wh')),
  reward_type TEXT NOT NULL CHECK (reward_type IN ('future_stay_discount','complimentary_service','external_cashback')),
  maximum_reward_minor INTEGER NOT NULL DEFAULT 0 CHECK (maximum_reward_minor >= 0),
  currency TEXT NOT NULL CHECK (length(currency)=3),
  terms TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  effective_until TEXT,
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL,
  UNIQUE (organization_id,id),
  UNIQUE (organization_id,program_id,version_number),
  FOREIGN KEY (organization_id,program_id) REFERENCES responsible_stay_programs(organization_id,id),
  CHECK (effective_until IS NULL OR effective_until > effective_from)
);

CREATE TABLE responsible_stay_units (
  organization_id TEXT NOT NULL,
  program_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  added_by TEXT NOT NULL REFERENCES user(id),
  added_at TEXT NOT NULL,
  removed_by TEXT REFERENCES user(id),
  removed_at TEXT,
  PRIMARY KEY (organization_id,program_id,unit_id),
  FOREIGN KEY (organization_id,program_id) REFERENCES responsible_stay_programs(organization_id,id),
  FOREIGN KEY (organization_id,unit_id) REFERENCES units(organization_id,id),
  CHECK ((active=1 AND removed_at IS NULL) OR active=0)
);

CREATE TABLE responsible_stay_participations (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  program_id TEXT NOT NULL,
  stay_id TEXT NOT NULL,
  rule_version_id TEXT NOT NULL,
  informed_at TEXT NOT NULL,
  informed_by TEXT NOT NULL REFERENCES user(id),
  voluntary_agreement INTEGER NOT NULL CHECK (voluntary_agreement IN (0,1)),
  agreed_at TEXT,
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','evidence_incomplete','eligible','not_eligible','disputed','approved_external_fulfilment','externally_fulfilled')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id,id),
  UNIQUE (organization_id,stay_id),
  FOREIGN KEY (organization_id,program_id) REFERENCES responsible_stay_programs(organization_id,id),
  FOREIGN KEY (organization_id,stay_id) REFERENCES guest_stays(organization_id,id),
  FOREIGN KEY (organization_id,rule_version_id) REFERENCES responsible_stay_rule_versions(organization_id,id),
  CHECK ((voluntary_agreement=0 AND agreed_at IS NULL) OR (voluntary_agreement=1 AND agreed_at IS NOT NULL))
);
CREATE INDEX responsible_stay_review_queue ON responsible_stay_participations(organization_id,status,updated_at);

CREATE TABLE responsible_stay_meter_readings (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  participation_id TEXT NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('opening','closing')),
  meter_identity TEXT NOT NULL,
  reading_value REAL,
  reading_unit TEXT NOT NULL CHECK (reading_unit IN ('kWh','Wh')),
  captured_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL REFERENCES user(id),
  recorded_at TEXT NOT NULL,
  reliability TEXT NOT NULL CHECK (reliability IN ('reliable','invalid','missing','disputed','shared_meter','outage_affected','generator_affected')),
  note TEXT,
  evidence_id TEXT,
  UNIQUE (organization_id,id),
  UNIQUE (organization_id,participation_id,stage),
  FOREIGN KEY (organization_id,participation_id) REFERENCES responsible_stay_participations(organization_id,id),
  FOREIGN KEY (organization_id,evidence_id) REFERENCES stay_inspection_evidence(organization_id,id),
  CHECK ((reliability='reliable' AND reading_value IS NOT NULL AND evidence_id IS NOT NULL) OR reliability<>'reliable')
);

CREATE TABLE responsible_stay_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  participation_id TEXT NOT NULL,
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL CHECK (to_status IN ('pending_review','evidence_incomplete','eligible','not_eligible','disputed','approved_external_fulfilment','externally_fulfilled')),
  reason TEXT NOT NULL,
  reward_type TEXT CHECK (reward_type IS NULL OR reward_type IN ('future_stay_discount','complimentary_service','external_cashback')),
  reward_amount_minor INTEGER CHECK (reward_amount_minor IS NULL OR reward_amount_minor >= 0),
  external_reference TEXT,
  reviewed_by TEXT NOT NULL REFERENCES user(id),
  reviewed_at TEXT NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,participation_id) REFERENCES responsible_stay_participations(organization_id,id)
);
CREATE UNIQUE INDEX responsible_stay_single_approval ON responsible_stay_reviews(organization_id,participation_id) WHERE to_status='approved_external_fulfilment';
CREATE UNIQUE INDEX responsible_stay_single_fulfilment ON responsible_stay_reviews(organization_id,participation_id) WHERE to_status='externally_fulfilled';

CREATE TABLE responsible_stay_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  participation_id TEXT,
  actor_id TEXT NOT NULL REFERENCES user(id),
  action TEXT NOT NULL,
  detail_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id,participation_id) REFERENCES responsible_stay_participations(organization_id,id)
);
CREATE INDEX responsible_stay_history ON responsible_stay_events(organization_id,participation_id,created_at,id);

CREATE TABLE responsible_stay_idempotency (
  organization_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_fingerprint TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id,actor_id,operation,idempotency_key)
);

-- Phase 4C: guest-stay condition and neutral discrepancy histories.
-- Every record is scoped by organization; preserve prior migrations.
CREATE TABLE guest_stays (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  expected_arrival_at TEXT NOT NULL,
  expected_checkout_at TEXT NOT NULL,
  actual_arrival_at TEXT,
  actual_checkout_at TEXT,
  external_reference TEXT,
  booking_source TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','checked_in','checked_out','completed','cancelled')),
  baseline_job_id TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,location_id) REFERENCES locations(organization_id,id),
  FOREIGN KEY (organization_id,unit_id) REFERENCES units(organization_id,id),
  FOREIGN KEY (organization_id,baseline_job_id) REFERENCES cleaning_jobs(organization_id,id)
);
CREATE INDEX guest_stays_unit_window ON guest_stays(organization_id,unit_id,expected_arrival_at,expected_checkout_at);
CREATE INDEX guest_stays_manager_queue ON guest_stays(organization_id,location_id,status,expected_arrival_at);

CREATE TABLE guest_stay_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  stay_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  detail TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id,stay_id) REFERENCES guest_stays(organization_id,id)
);
CREATE INDEX guest_stay_events_history ON guest_stay_events(organization_id,stay_id,created_at,id);

CREATE TABLE stay_condition_observations (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  stay_id TEXT NOT NULL,
  inventory_id TEXT,
  phase TEXT NOT NULL CHECK (phase IN ('arrival','checkout')),
  source TEXT NOT NULL CHECK (source IN ('staff_observed','guest_reported')),
  condition TEXT NOT NULL CHECK (condition IN ('good','fair','damaged','missing','faulty','not_checked')),
  description TEXT NOT NULL,
  observed_at TEXT,
  recorded_by TEXT NOT NULL REFERENCES user(id),
  server_recorded_at TEXT NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,stay_id) REFERENCES guest_stays(organization_id,id),
  FOREIGN KEY (organization_id,inventory_id) REFERENCES inventory_records(organization_id,id)
);
CREATE INDEX stay_condition_by_stay ON stay_condition_observations(organization_id,stay_id,phase,server_recorded_at,id);

CREATE TABLE condition_discrepancies (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  stay_id TEXT NOT NULL,
  inventory_id TEXT,
  observation_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('missing_asset','damage','equipment_fault','room_condition','consumables','cleaning','shared_facility','other')),
  earlier_condition TEXT,
  later_condition TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','under_review','awaiting_information','resolved')),
  finding TEXT CHECK (finding IN ('confirmed_issue','resolved_without_attribution','insufficient_evidence','inconclusive','other')),
  resolution_notes TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,stay_id) REFERENCES guest_stays(organization_id,id),
  FOREIGN KEY (organization_id,inventory_id) REFERENCES inventory_records(organization_id,id),
  FOREIGN KEY (organization_id,observation_id) REFERENCES stay_condition_observations(organization_id,id)
);
CREATE INDEX condition_discrepancies_queue ON condition_discrepancies(organization_id,stay_id,status,created_at);

CREATE TABLE discrepancy_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  discrepancy_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  action TEXT NOT NULL CHECK (action IN ('opened','note','status_changed','resolved','reopened')),
  note TEXT,
  from_status TEXT,
  to_status TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id,discrepancy_id) REFERENCES condition_discrepancies(organization_id,id)
);
CREATE INDEX discrepancy_events_history ON discrepancy_events(organization_id,discrepancy_id,created_at,id);

CREATE TABLE stay_idempotency (
  organization_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id,actor_id,operation,idempotency_key)
);

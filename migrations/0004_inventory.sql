CREATE UNIQUE INDEX IF NOT EXISTS units_org_location_id ON units(organization_id, location_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS shared_areas_org_location_id ON shared_areas(organization_id, location_id, id);

CREATE TABLE inventory_records (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  kind TEXT NOT NULL CHECK (kind IN ('asset','fixture','condition','consumable','operational_check','facility')),
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived','retired')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, id)
);
CREATE INDEX inventory_org_kind_status_name ON inventory_records(organization_id, kind, status, name, id);

CREATE TABLE inventory_placements (
  inventory_id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  building_id TEXT,
  unit_id TEXT,
  room_id TEXT,
  shared_area_id TEXT,
  placement_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (organization_id, inventory_id) REFERENCES inventory_records(organization_id, id),
  FOREIGN KEY (organization_id, location_id) REFERENCES locations(organization_id, id),
  FOREIGN KEY (organization_id, location_id, building_id) REFERENCES buildings(organization_id, location_id, id),
  FOREIGN KEY (organization_id, unit_id) REFERENCES units(organization_id, id),
  FOREIGN KEY (organization_id, room_id) REFERENCES rooms(organization_id, id),
  FOREIGN KEY (organization_id, shared_area_id) REFERENCES shared_areas(organization_id, id),
  CHECK ((building_id IS NOT NULL) + (unit_id IS NOT NULL) + (room_id IS NOT NULL) + (shared_area_id IS NOT NULL) <= 1)
);
CREATE INDEX inventory_placements_location ON inventory_placements(organization_id, location_id, inventory_id);
CREATE INDEX inventory_placements_unit ON inventory_placements(organization_id, unit_id, inventory_id);
CREATE INDEX inventory_placements_room ON inventory_placements(organization_id, room_id, inventory_id);

CREATE TABLE inventory_asset_details (
  inventory_id TEXT PRIMARY KEY NOT NULL REFERENCES inventory_records(id),
  brand TEXT, model TEXT, serial_number TEXT, internal_reference TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0 AND quantity <= 10000),
  initial_condition TEXT,
  acquisition_date TEXT,
  replacement_cost_minor INTEGER CHECK (replacement_cost_minor IS NULL OR replacement_cost_minor >= 0),
  currency TEXT CHECK (currency IS NULL OR length(currency) = 3)
);
CREATE TABLE inventory_fixture_details (
  inventory_id TEXT PRIMARY KEY NOT NULL REFERENCES inventory_records(id),
  expected_condition TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0 AND quantity <= 10000)
);
CREATE TABLE inventory_condition_details (
  inventory_id TEXT PRIMARY KEY NOT NULL REFERENCES inventory_records(id),
  expected_condition TEXT NOT NULL
);
CREATE TABLE inventory_consumable_details (
  inventory_id TEXT PRIMARY KEY NOT NULL REFERENCES inventory_records(id),
  unit_of_measure TEXT NOT NULL,
  expected_quantity REAL NOT NULL CHECK (expected_quantity >= 0 AND expected_quantity <= 1000000)
);
CREATE TABLE inventory_operational_check_details (
  inventory_id TEXT PRIMARY KEY NOT NULL REFERENCES inventory_records(id),
  expected_state TEXT NOT NULL,
  instructions TEXT
);
CREATE TABLE inventory_facility_details (
  inventory_id TEXT PRIMARY KEY NOT NULL REFERENCES inventory_records(id),
  brand TEXT, model TEXT, serial_number TEXT, expected_condition TEXT
);

CREATE TABLE facility_service_links (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  facility_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  building_id TEXT,
  unit_id TEXT,
  shared_area_id TEXT,
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id, facility_id) REFERENCES inventory_records(organization_id, id),
  FOREIGN KEY (organization_id, location_id) REFERENCES locations(organization_id, id),
  FOREIGN KEY (organization_id, location_id, building_id) REFERENCES buildings(organization_id, location_id, id),
  FOREIGN KEY (organization_id, location_id, unit_id) REFERENCES units(organization_id, location_id, id),
  FOREIGN KEY (organization_id, location_id, shared_area_id) REFERENCES shared_areas(organization_id, location_id, id),
  CHECK ((building_id IS NOT NULL) + (unit_id IS NOT NULL) + (shared_area_id IS NOT NULL) = 1)
);
CREATE UNIQUE INDEX facility_service_building ON facility_service_links(facility_id, building_id) WHERE building_id IS NOT NULL;
CREATE UNIQUE INDEX facility_service_unit ON facility_service_links(facility_id, unit_id) WHERE unit_id IS NOT NULL;
CREATE UNIQUE INDEX facility_service_area ON facility_service_links(facility_id, shared_area_id) WHERE shared_area_id IS NOT NULL;
CREATE INDEX facility_service_scope ON facility_service_links(organization_id, location_id, facility_id);

CREATE TABLE inventory_idempotency (
  organization_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id, actor_id, operation, idempotency_key)
);

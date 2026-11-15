CREATE TABLE membership_scopes (
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('company', 'location')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (organization_id, user_id),
  FOREIGN KEY (organization_id, user_id) REFERENCES memberships(organization_id, user_id) ON DELETE CASCADE
);

CREATE TABLE locations (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  description TEXT,
  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  state TEXT,
  country TEXT NOT NULL DEFAULT 'NG',
  timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, id)
);
CREATE INDEX locations_org_status_name ON locations(organization_id, status, name, id);

CREATE TABLE location_assignments (
  organization_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (location_id, user_id),
  FOREIGN KEY (organization_id, location_id) REFERENCES locations(organization_id, id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, user_id) REFERENCES memberships(organization_id, user_id) ON DELETE CASCADE
);
CREATE INDEX location_assignments_member ON location_assignments(organization_id, user_id, location_id);

CREATE TABLE buildings (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, location_id, id),
  FOREIGN KEY (organization_id, location_id) REFERENCES locations(organization_id, id)
);
CREATE INDEX buildings_location_status_name ON buildings(organization_id, location_id, status, name, id);

CREATE TABLE units (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  building_id TEXT,
  name TEXT NOT NULL,
  description TEXT,
  apartment_type TEXT NOT NULL,
  custom_type TEXT,
  bedroom_count INTEGER NOT NULL CHECK (bedroom_count >= 0 AND bedroom_count <= 100),
  bathroom_count REAL NOT NULL CHECK (bathroom_count >= 0 AND bathroom_count <= 100),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, location_id) REFERENCES locations(organization_id, id),
  FOREIGN KEY (organization_id, location_id, building_id) REFERENCES buildings(organization_id, location_id, id)
);
CREATE INDEX units_location_status_name ON units(organization_id, location_id, status, name, id);
CREATE INDEX units_building_status ON units(organization_id, building_id, status, id);

CREATE TABLE rooms (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  zone_type TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, unit_id) REFERENCES units(organization_id, id)
);
CREATE INDEX rooms_unit_status_name ON rooms(organization_id, unit_id, status, name, id);

CREATE TABLE shared_areas (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  building_id TEXT,
  name TEXT NOT NULL,
  description TEXT,
  area_type TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, location_id) REFERENCES locations(organization_id, id),
  FOREIGN KEY (organization_id, location_id, building_id) REFERENCES buildings(organization_id, location_id, id)
);
CREATE INDEX shared_areas_location_status ON shared_areas(organization_id, location_id, status, name, id);

CREATE TABLE portfolio_idempotency (
  organization_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id, actor_id, operation, idempotency_key)
);

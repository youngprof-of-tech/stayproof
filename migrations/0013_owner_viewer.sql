-- Phase 5C: explicit read-only property-owner grants.
-- Grants are independent from administrative organization membership.
CREATE TABLE owner_viewer_grants (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  viewer_user_id TEXT NOT NULL REFERENCES user(id),
  unit_id TEXT NOT NULL,
  granted_by TEXT NOT NULL REFERENCES user(id),
  granted_at TEXT NOT NULL,
  revoked_by TEXT REFERENCES user(id),
  revoked_at TEXT,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (organization_id,unit_id) REFERENCES units(organization_id,id),
  CHECK ((revoked_by IS NULL AND revoked_at IS NULL) OR (revoked_by IS NOT NULL AND revoked_at IS NOT NULL))
);
CREATE UNIQUE INDEX owner_viewer_active_grant
  ON owner_viewer_grants(organization_id,viewer_user_id,unit_id)
  WHERE revoked_at IS NULL;
CREATE INDEX owner_viewer_user_scope
  ON owner_viewer_grants(viewer_user_id,organization_id,unit_id)
  WHERE revoked_at IS NULL;
CREATE INDEX owner_viewer_unit_scope
  ON owner_viewer_grants(organization_id,unit_id,viewer_user_id)
  WHERE revoked_at IS NULL;

CREATE TABLE owner_viewer_grant_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  grant_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  action TEXT NOT NULL CHECK (action IN ('granted','revoked')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id,grant_id) REFERENCES owner_viewer_grants(organization_id,id)
);
CREATE INDEX owner_viewer_grant_history
  ON owner_viewer_grant_events(organization_id,grant_id,created_at,id);

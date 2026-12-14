-- Phase 6A.1: durable cleaner scope, invitation expiry and staff-access audit.
CREATE TABLE cleaner_location_access (
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  assigned_by TEXT NOT NULL REFERENCES user(id),
  assigned_at TEXT NOT NULL,
  revoked_by TEXT REFERENCES user(id),
  revoked_at TEXT,
  PRIMARY KEY (organization_id,user_id,location_id,assigned_at),
  FOREIGN KEY (organization_id,user_id) REFERENCES cleaner_profiles(organization_id,user_id),
  FOREIGN KEY (organization_id,location_id) REFERENCES locations(organization_id,id),
  CHECK ((revoked_by IS NULL AND revoked_at IS NULL) OR (revoked_by IS NOT NULL AND revoked_at IS NOT NULL))
);
CREATE UNIQUE INDEX cleaner_location_access_active
  ON cleaner_location_access(organization_id,user_id,location_id)
  WHERE revoked_at IS NULL;
CREATE INDEX cleaner_location_access_scope
  ON cleaner_location_access(organization_id,location_id,user_id)
  WHERE revoked_at IS NULL;

-- Legacy cleaners receive only locations evidenced by an existing assignment.
-- Profiles with no attributable assignment remain active but have no assignable
-- location until an administrator explicitly grants one.
INSERT INTO cleaner_location_access
  (organization_id,user_id,location_id,assigned_by,assigned_at)
SELECT j.organization_id,j.assigned_cleaner_id,j.location_id,
       COALESCE(j.assigned_by,j.created_by),COALESCE(j.assigned_at,j.created_at)
FROM cleaning_jobs j
WHERE j.assigned_cleaner_id IS NOT NULL
GROUP BY j.organization_id,j.assigned_cleaner_id,j.location_id;

ALTER TABLE team_invitations ADD COLUMN expired_at TEXT;
DROP INDEX team_invitation_pending_recipient;
CREATE UNIQUE INDEX team_invitation_pending_recipient
  ON team_invitations(organization_id,recipient_email)
  WHERE status IN ('pending','delivery_failed') AND expired_at IS NULL;

CREATE TABLE staff_access_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  subject_user_id TEXT NOT NULL REFERENCES user(id),
  actor_id TEXT NOT NULL REFERENCES user(id),
  role TEXT NOT NULL CHECK (role IN ('cleaner','maintenance','owner_viewer')),
  action TEXT NOT NULL CHECK (action IN ('scope_updated','deactivated')),
  detail_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX staff_access_history
  ON staff_access_events(organization_id,subject_user_id,created_at,id);

CREATE TABLE team_invitation_rate_limits (
  key TEXT NOT NULL,
  action TEXT NOT NULL,
  window_started_at INTEGER NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (key,action)
);

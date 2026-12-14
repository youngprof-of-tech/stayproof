-- Phase 6A: secure, scoped and auditable team invitations.
CREATE TABLE team_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  recipient_email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('cleaner','maintenance','owner_viewer')),
  scope_json TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending','delivery_failed','accepted','revoked')),
  expires_at TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL,
  delivered_at TEXT,
  accepted_by TEXT REFERENCES user(id),
  accepted_at TEXT,
  revoked_by TEXT REFERENCES user(id),
  revoked_at TEXT,
  resend_count INTEGER NOT NULL DEFAULT 0 CHECK (resend_count >= 0),
  delivery_error_code TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id,id)
);
CREATE UNIQUE INDEX team_invitation_pending_recipient
  ON team_invitations(organization_id,recipient_email)
  WHERE status IN ('pending','delivery_failed');
CREATE INDEX team_invitation_recipient_status
  ON team_invitations(recipient_email,status,expires_at,id);
CREATE INDEX team_invitation_org_status
  ON team_invitations(organization_id,status,created_at,id);

CREATE TABLE team_invitation_acceptances (
  invitation_id TEXT PRIMARY KEY NOT NULL REFERENCES team_invitations(id),
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id),
  accepted_at TEXT NOT NULL,
  FOREIGN KEY (organization_id,invitation_id) REFERENCES team_invitations(organization_id,id)
);

CREATE TABLE team_invitation_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  invitation_id TEXT NOT NULL,
  actor_id TEXT REFERENCES user(id),
  action TEXT NOT NULL CHECK (action IN ('created','delivery_succeeded','delivery_failed','resent','revoked','accepted')),
  detail_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id,invitation_id) REFERENCES team_invitations(organization_id,id)
);
CREATE INDEX team_invitation_history
  ON team_invitation_events(organization_id,invitation_id,created_at,id);

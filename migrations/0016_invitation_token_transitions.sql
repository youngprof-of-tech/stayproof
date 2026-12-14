CREATE TABLE team_invitation_token_transitions (
  invitation_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('accept', 'resend', 'revoke')),
  actor_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (invitation_id, token_hash),
  FOREIGN KEY (invitation_id) REFERENCES team_invitations(id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (actor_id) REFERENCES user(id)
);

CREATE INDEX team_invitation_token_transitions_org_idx
  ON team_invitation_token_transitions (organization_id, created_at);

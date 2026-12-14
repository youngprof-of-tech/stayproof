-- Phase 6C hardening after locally-applied migration 0018.
CREATE TABLE qr_lookup_windows (
  organization_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  window_started_at TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 1 CHECK (attempt_count BETWEEN 1 AND 60),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (organization_id,actor_id,window_started_at),
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
);
CREATE INDEX qr_lookup_window_cleanup ON qr_lookup_windows(updated_at);

CREATE TABLE asset_verification_review_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  verification_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  action TEXT NOT NULL CHECK (action IN ('reviewed','correction_required','corrected')),
  note TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id,verification_id) REFERENCES asset_verification_events(organization_id,id)
);
CREATE INDEX asset_verification_review_history
  ON asset_verification_review_events(organization_id,verification_id,created_at,id);

CREATE TABLE asset_verification_evidence (
  organization_id TEXT NOT NULL,
  verification_id TEXT NOT NULL,
  evidence_type TEXT NOT NULL CHECK (evidence_type IN ('cleaning','stay','maintenance')),
  evidence_id TEXT NOT NULL,
  linked_by TEXT NOT NULL REFERENCES user(id),
  linked_at TEXT NOT NULL,
  PRIMARY KEY (organization_id,verification_id,evidence_type,evidence_id),
  FOREIGN KEY (organization_id,verification_id) REFERENCES asset_verification_events(organization_id,id)
);

CREATE TABLE cleaning_companies (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (organization_id, name),
  UNIQUE (organization_id, id)
);

CREATE TABLE cleaner_profiles (
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  cleaning_company_id TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (organization_id, user_id),
  FOREIGN KEY (organization_id, user_id) REFERENCES memberships(organization_id, user_id),
  FOREIGN KEY (organization_id, cleaning_company_id) REFERENCES cleaning_companies(organization_id, id)
);

CREATE TABLE checklist_templates (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('apartment','room_type')),
  room_type TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version > 0),
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, id)
);
CREATE INDEX checklist_templates_org_status ON checklist_templates(organization_id, status, name);

CREATE TABLE checklist_template_versions (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  template_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL,
  UNIQUE (template_id, version),
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, template_id) REFERENCES checklist_templates(organization_id, id)
);

CREATE TABLE checklist_template_items (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  template_version_id TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position >= 0),
  stage TEXT NOT NULL CHECK (stage IN ('before','during','after')),
  item_type TEXT NOT NULL CHECK (item_type IN ('cleaning_action','condition_check','inventory_check')),
  label TEXT NOT NULL,
  required INTEGER NOT NULL DEFAULT 1 CHECK (required IN (0,1)),
  inventory_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (template_version_id, position),
  FOREIGN KEY (organization_id, template_version_id) REFERENCES checklist_template_versions(organization_id, id),
  FOREIGN KEY (organization_id, inventory_id) REFERENCES inventory_records(organization_id, id)
);

CREATE TABLE cleaning_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  location_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  assigned_cleaner_id TEXT,
  cleaning_company_id TEXT,
  template_version_id TEXT NOT NULL,
  job_type TEXT NOT NULL CHECK (job_type IN ('turnover','routine','deep_clean','inspection_only')),
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','scheduled','assigned','in_progress','submitted','reviewed','closed','correction_requested','cancelled')),
  instructions TEXT,
  assigned_by TEXT,
  assigned_at TEXT,
  started_at TEXT,
  submitted_at TEXT,
  reviewer_id TEXT,
  review_decision_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by TEXT NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, location_id) REFERENCES locations(organization_id, id),
  FOREIGN KEY (organization_id, unit_id) REFERENCES units(organization_id, id),
  FOREIGN KEY (organization_id, assigned_cleaner_id) REFERENCES cleaner_profiles(organization_id, user_id),
  FOREIGN KEY (organization_id, cleaning_company_id) REFERENCES cleaning_companies(organization_id, id),
  FOREIGN KEY (organization_id, template_version_id) REFERENCES checklist_template_versions(organization_id, id)
);
CREATE INDEX cleaning_jobs_manager_queue ON cleaning_jobs(organization_id, location_id, status, scheduled_at);
CREATE INDEX cleaning_jobs_cleaner_queue ON cleaning_jobs(organization_id, assigned_cleaner_id, status, scheduled_at);

CREATE TABLE cleaning_job_items (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  source_template_item_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('before','during','after')),
  item_type TEXT NOT NULL CHECK (item_type IN ('cleaning_action','condition_check','inventory_check')),
  label TEXT NOT NULL,
  required INTEGER NOT NULL CHECK (required IN (0,1)),
  inventory_id TEXT,
  completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0,1)),
  condition TEXT,
  exception_note TEXT,
  updated_by TEXT,
  updated_at TEXT,
  UNIQUE (job_id, source_template_item_id),
  FOREIGN KEY (organization_id, job_id) REFERENCES cleaning_jobs(organization_id, id),
  FOREIGN KEY (organization_id, inventory_id) REFERENCES inventory_records(organization_id, id)
);
CREATE INDEX cleaning_job_items_stage ON cleaning_job_items(job_id, stage, position);

CREATE TABLE cleaning_submissions (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  submitted_by TEXT NOT NULL REFERENCES user(id),
  submitted_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  UNIQUE (job_id, revision),
  UNIQUE (organization_id, submitted_by, idempotency_key),
  FOREIGN KEY (organization_id, job_id) REFERENCES cleaning_jobs(organization_id, id)
);

CREATE TABLE cleaning_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  submission_id TEXT NOT NULL,
  reviewer_id TEXT NOT NULL REFERENCES user(id),
  decision TEXT NOT NULL CHECK (decision IN ('approved','correction_requested')),
  notes TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id, job_id) REFERENCES cleaning_jobs(organization_id, id),
  FOREIGN KEY (organization_id, submission_id) REFERENCES cleaning_submissions(organization_id, id)
);

CREATE TABLE cleaning_job_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES user(id),
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  detail_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id, job_id) REFERENCES cleaning_jobs(organization_id, id)
);
CREATE INDEX cleaning_job_events_history ON cleaning_job_events(organization_id, job_id, created_at, id);

CREATE TABLE cleaning_idempotency (
  organization_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id, actor_id, operation, idempotency_key)
);

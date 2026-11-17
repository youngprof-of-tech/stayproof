CREATE UNIQUE INDEX cleaning_submissions_org_id
  ON cleaning_submissions(organization_id, id);

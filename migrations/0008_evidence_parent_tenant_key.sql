CREATE UNIQUE INDEX cleaning_job_items_tenant_id
ON cleaning_job_items(organization_id, id);

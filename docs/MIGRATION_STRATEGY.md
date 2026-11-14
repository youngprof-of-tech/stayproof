# Migration strategy

Keep DTOs and provider ports independent of the SQL dialect. For PostgreSQL, build a new adapter and versioned schema, preserve IDs, explicitly convert SQLite timestamp and boolean representations, and reconcile constraints and indexes.

Rehearse with a protected D1 export and a staging import. Validate row counts, tenant-level relationships and sampled record integrity. Verify private object references and maintain account continuity through compatible credentials or a planned re-enrollment. Protect export access and retain backups according to the recovery policy.

Schedule a write freeze or a measured delta replication window. Verify reconciliation before switching traffic. Define rollback before accepting writes on the new system. After writes resume, rollback requires reconciliation of the new writes. Rehearse restore and document actual recovery time and data-loss window before production use.

# Disaster recovery runbook

## Objectives

- Provisional RPO: 24 hours for export backups; D1 Time Travel narrows this to a minute inside its provider retention window (7 days Free, 30 days Paid).
- Provisional RTO: four hours for a trained operator to validate, restore and verify a small pilot database. The Phase 6E.1 isolated restore proved integrity but was not a production-volume rehearsal.
- Private evidence RPO is bounded by R2 durability plus a separately maintained object inventory. Cross-provider evidence backup remains a pre-production decision.

## Backup

1. Freeze release writes or announce a maintenance window.
2. Record Worker version, Git commit, D1 bookmark, migration list and R2 object count/bytes.
3. Export without printing secrets:

```powershell
npx wrangler d1 export <database-name> --remote --config <environment-config> --output <timestamped-backup.sql>
Get-FileHash -Algorithm SHA256 <timestamped-backup.sql>
npx wrangler r2 object list <private-bucket> --remote > <timestamped-r2-inventory.json>
```

4. Store the export, digest, object inventory and release manifest in access-controlled storage separate from the application account.
5. Never copy private evidence into the repository or CI artifacts.

## Restore rehearsal

Create an isolated local persistence directory, apply the exact migration chain or import the export, then verify table counts, tenant relationships, audit history and `PRAGMA foreign_key_check`. Compare organization, user, unit, inventory, job, stay, evidence metadata, report and audit counts. Sample evidence objects by opaque key and digest without making them public.

The Phase 6E.1 rehearsal restored an 88,559-byte staging export, produced 95 tables and zero foreign-key violations. This validates the procedure at current staging size only.

## Incident recovery

1. Stop deployment; preserve logs and identify the last known-good Worker version/bookmark.
2. For code-only failure, roll back the Worker version first. Do not roll back compatible additive migrations.
3. For destructive data change, obtain incident-lead and data-owner approval, record the current bookmark, and use D1 Time Travel or a verified export. Time Travel is destructive to writes after the chosen point; preserve the undo bookmark.
4. Reconcile R2 inventory. Never delete unmatched evidence during an incident.
5. Verify health, authentication, tenant denials, counts, foreign keys and representative workflows before reopening writes.
6. Record actual RPO/RTO, lost/replayed operations and customer notification decision.

Official reference: [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).

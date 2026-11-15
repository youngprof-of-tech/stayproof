# Migration strategy

Cloudflare is the initial environment, not a domain boundary. Services depend on repository, object-storage, notification and device ports. Adapters own Drizzle schemas, SQL dialect behavior and bindings.

## Change process

1. Expand with compatible columns, tables or indexes.
2. Deploy code that reads old and new shapes.
3. Backfill in bounded, restartable batches with verification.
4. Switch reads after an observation window.
5. Contract in a later release with backup and rollback evidence.

Never edit an applied migration. Test fresh and upgrade paths. Large indexes and backfills require measured staging runs.

## D1 to PostgreSQL

Preserve stable text IDs, UTC timestamps, organization keys and portable constraints. Avoid SQLite-specific business rules and implicit date/boolean behavior. A controlled migration exports consistent snapshots, verifies counts and relationships, imports in dependency order, rebuilds indexes, samples aggregates and switches repository adapters. PostgreSQL row-level security may strengthen isolation but never replaces application authorization.

Evidence metadata stores provider-neutral object keys, not public URLs. Object migration verifies digests before adapter cutover. DNS, secrets, queues and scheduled jobs need an explicit cutover inventory. Record recovery objectives and rehearse restore before evidence production.

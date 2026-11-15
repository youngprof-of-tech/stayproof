# Cost and capacity

StayProof targets 5,000 registered users initially and a credible path beyond 20,000. Free tiers support early validation, not the architecture or service promise.

Capacity depends on active organizations, portfolio size, turnovers, observations, evidence bytes, processing and authorized views. An illustrative scenario of 500 units, 15 monthly turnovers, 12 photos per turnover and 2.5 MB per photo produces about 225 GB of originals monthly before derivatives or expiry. This is sensitivity analysis, not a forecast.

Track API peaks, D1 rows/writes/latency, storage growth, processing failures, egress, sessions, audit growth and queue delay. Alert against paid-plan limits and measured headroom.

## Controls and checkpoints

- Deliver optimized variants while originals remain private.
- Generate only required sizes and use authorized direct upload where safe.
- Deduplicate retries with idempotency without merging distinct evidence.
- Keep one shared-facility record rather than copies per unit or inspection.
- Apply retention only under approved policy.
- Add indexes and projections from measured demand.

Before 5,000 users, load-test scoped lists, job queues and migration time. Before evidence production, test concurrency, processing recovery and storage budget. Before 20,000 users, revisit write contention, hot organizations, projection lag, backup time and PostgreSQL migration triggers.

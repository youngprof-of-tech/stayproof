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

Phase 7A.1's local readiness-query samples sustained 26.64 requests/second at concurrency 10 and 57.04 requests/second at concurrency 50 with no HTTP errors, but p95 rose from 512 ms to 1,434 ms. They do not measure authenticated workflows, Cloudflare CPU/memory or D1 row counts and therefore do not establish 5,000-user capacity. See [load testing](LOAD_TEST_REPORT.md) and the [cost model](SCALABILITY_AND_COST_MODEL.md).

# Phase 6B report cost boundary

Each new snapshot adds one private R2 PDF plus bounded D1 metadata/events; a download adds one R2 read. Idempotency avoids repeat writes. Generation is limited to 20 reports per actor/hour, 12 embedded images and 10 MiB output. Local text-dominant samples were about 2.5 KiB and generally generated in roughly 0.1–0.5 seconds, but representative image-heavy CPU, memory, concurrency and storage testing remains a Phase 7A gate. No 5,000/20,000-user capacity claim is inferred from these local measurements.

## Phase 6E field reliability

IndexedDB and event-driven synchronization add no hosted service or paid dependency. Local queued evidence is capped at 50 MiB per signed-in account and 8 MiB per file. Backoff is capped at five minutes and there is no background polling, limiting duplicate Worker, D1 and R2 requests. Lost-response retries reuse the same idempotency key. Browser simulation records request count and origin storage use; these measurements are samples, not fleet capacity claims. Physical Android data, battery and recovery measurements remain pending.

## Phase 6C QR cost boundary

QR labels add small D1 identity, lifecycle and observation rows; camera decoding and SVG generation occur in the browser without a paid service. Bulk 10/50/100-label PDF timing, byte size, Worker duration and concurrent replacement measurements remain required before Phase 6C completion. No scale claim is inferred from the targeted local security test.

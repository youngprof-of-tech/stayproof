# Phase 7A.1 load-test report

Date: 2026-12-16

## Method

`scripts/load-test.mjs` is a dependency-free, bounded HTTP runner. It refuses remote targets unless `--allow-remote` is supplied, records client-observed latency, status, throughput and response bytes, and never claims provider resource metrics it cannot observe. Raw results are in `docs/qa/phase7a/`.

The tested endpoint was local `/api/health`, which performs a D1 readiness query. This isolates Worker/D1 request overhead, but it is not an authenticated mixed-workflow benchmark.

| Scenario | Requests | Concurrency | Success |  Throughput |       p50 |         p95 |         p99 |     Maximum |
| -------- | -------: | ----------: | ------: | ----------: | --------: | ----------: | ----------: | ----------: |
| Small    |      250 |          10 |    100% | 26.64 req/s | 168.95 ms |   511.71 ms | 4,392.30 ms | 4,392.96 ms |
| Larger   |    2,500 |          50 |    100% | 57.04 req/s | 794.85 ms | 1,433.99 ms | 1,632.02 ms | 1,756.56 ms |

The small run contained a local cold-start/outlier; the larger run shows sustained local contention. These Windows/Miniflare measurements do not predict Cloudflare edge latency, Worker CPU, memory, D1 row usage or Nigerian mobile-network performance.

## Workflow evidence

The cumulative Phase 2–6E.1 suite separately exercises organizations, location scope, thousands-safe bounded lists, inventory, cleaning, maintenance, QR, evidence, reports and offline replay. Phase 6C bulk generation covers 10/50/100 label PDFs. Phase 6E browser simulation measures offline recovery and API counts. Those are correctness/performance samples, not concurrent fleet load.

## Capacity conclusion

No 5,000-user capacity claim is made. Before commercial launch, run an authorized staging test with synthetic tenants and authenticated role sessions, then record Cloudflare Worker requests/CPU, D1 query latency/rows read/rows written, R2 operations/storage, errors and p95/p99. Gate launch on p95 API latency under 1.5 seconds for ordinary lists/mutations, error rate below 1%, no authorization errors, no D1 full scans on hot paths, and at least 2× measured peak headroom.

Example:

```powershell
npm run test:load -- --origin http://127.0.0.1:5173 --requests 2500 --concurrency 50 --output docs/qa/phase7a/retest.json
```

# Phase 7A.1 technical production-readiness report

Date: 2026-12-16

Branch: `phase-7a/production-readiness`

## Completed technical work

- Audited Phase 2–6E.1 authentication, tenancy, roles, invitations, evidence, QR, reports, Responsible Stay and offline synchronization against source, migrations and executable regressions.
- Corrected over-broad service-worker interception with an explicit public-shell allowlist and cache-control rejection tests.
- Added consistent API/static security headers.
- Added a bounded, reproducible load runner and recorded two local D1-readiness scenarios without claiming 5,000-user capacity.
- Reviewed all 21 immutable migrations: the clean database has 95 tables, 238 indexes and no foreign-key violations. No Phase 7A.1 migration is required.
- Documented provider-portable PostgreSQL cutover, backup/restore, incident response, release order, secrets, rollback, monitoring and current provider costs.
- Expanded CI to run the service-worker security regression, dependency audit and cumulative Phase 2–6E integration commands.

## Validation results

- Unit/security tests: 28/28 passed, including two executable service-worker cache tests.
- Phase 2, 2B, production-like authentication, 3A, 3B, 4A, 4B, 4C, 5A, 5B, 5C, 6A, 6B, 6C, 6C bulk, 6D and 6E API/workflow suites passed. Full-security email suites ran with the local fast path disabled; production-like tests confirmed Turnstile fail-closed behavior, no local inbox and database-backed rate limiting.
- Local fast-path browser onboarding, navigation at 320–1440 px, Phase 6B/6C/6D responsive UI and Phase 6E offline browser simulation passed. Phase 6A UI was not rerun in fast-path mode because that mode intentionally does not emit invitation email; its full-security API workflow passed and its unchanged responsive UI remains covered by the preceding Phase 6E.1 run.
- Phase 6E browser sample persisted a draft in 111 ms, recovered in 1,943 ms, made 14 API requests and used 1,041,739 bytes of origin storage.
- Formatting, ESLint, TypeScript and production build passed. The production bundle contained 70.96 kB CSS (14.57 kB gzip) and a 473.16 kB main JavaScript chunk (132.60 kB gzip); QR/PDF libraries remain separately chunked but route-level lazy loading remains a future optimization candidate.
- `npm audit --audit-level=high` initially found five transitive development-tool findings. The lockfile was updated to patched releases and the repeated audit reported zero vulnerabilities.
- All 21 migrations were already applied locally; the database has 95 tables, 238 indexes and no foreign-key violations. No migration was added.
- Draft PR #27 CI passed on application candidate `8ef9ac3`: both `validate` runs, both `security-integration` runs and the Phase 4C compatibility run completed successfully.

## Staging release verification

- Application candidate: `8ef9ac3` (`ci: wait for auth mode restart`). The later documentation-only release record is not part of the deployed bundle.
- Existing Worker and URL preserved: `stayproof-staging`, `https://stayproof-staging.stayproof-ng.workers.dev`.
- Previous Worker version: `203acfbc-75f3-47b8-bdc8-3e935883ae48`. Phase 7A.1 Worker version: `1327899a-5bef-4f0b-8bcb-77fe98245a92`.
- Existing D1 database and private R2 bucket were preserved. Wrangler reported no pending migrations, so none were applied. Secret names were present without reading or printing their values.
- The protected pre-deployment D1 export `.wrangler/backups/stayproof-staging-pre-phase7a1-20261216.sql` is ignored by Git, is 92,720 bytes and has SHA-256 `3569F75445E6BF1EA7DD1FAD8868A3C70EBB0AE05F99814FE4B34B2EF05C4246`. An isolated restore executed 274 commands, restored 95 tables and returned no foreign-key violations.
- Before and after deployment, preservation checks returned 1 user, 1 organization, 1 location, 2 units, 4 inventory records, 0 cleaning jobs and 1 guest stay. The R2 inventory remained one private object (2.96 kB).
- Live `/api/health` returned HTTP 200 and `{\"status\":\"ok\"}`. Anonymous `/api/auth/get-session` returned HTTP 200 and `null`. API responses included `Cache-Control: no-store`, `Cross-Origin-Resource-Policy: same-origin`, `X-Frame-Options: DENY` and `X-Content-Type-Options: nosniff`.
- A real authenticated browser session survived refresh at 360x800 and 1440x900. The mobile bottom navigation and desktop sidebar rendered without overlap, and existing organization, apartment, inventory, inspection and immutable-report data remained visible. This was a read-only manager smoke test; no staging records were created or changed.

## Monitoring baseline

Use Cloudflare health checks/dashboard, sampled Workers Logs, D1 Metrics/GraphQL row and latency metrics, R2 metrics and Resend delivery dashboards. Alerts: availability below 99.5% over 15 minutes; HTTP 5xx above 1%; auth 429/Turnstile failures above baseline; evidence failures above 1%; D1 p95 above 500 ms; synchronization conflict/failure growth; R2/D1 storage at 60/80%; and daily quota at 60/80%. Production logs must contain event category, status, duration and correlation only—never bodies, query strings, tokens, emails, QR payloads, guest data or object keys. Cloudflare Workers Logs free ingestion is currently documented as 500 MB/day with up to seven-day retention, so start with low head sampling and dashboard metrics rather than a paid vendor.

Incident sequence: acknowledge, contain writes/deployment, preserve safe telemetry, classify authorization/data/provider impact, roll back code or invoke the recovery runbook, verify tenant denials and data integrity, communicate through the approved owner, then complete a blameless review.

## Outstanding gates

The local load sample is not representative authenticated capacity evidence. Cloudflare CPU/memory, representative mixed-workflow D1 row reads/writes, R2 upload throughput and realistic authenticated staging load remain unmeasured. The live preservation query read 121 rows and wrote zero rows, but it is an integrity check rather than a capacity benchmark. Custom-domain and external-email tasks, multi-role human journeys, physical QR/Android testing, privacy/legal approval, pilot onboarding and commercial approval are Phase 7A.2. Production remains blocked.

Phase 7B has not started.

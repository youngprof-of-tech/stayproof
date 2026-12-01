# Phase 4C — guest inspection and condition investigation

Report date: 2026-11-25

Branch: `phase-4c/guest-condition-investigation`

Base: verified Phase 4B commit `388fff4`

Deployment: **deployed to Cloudflare staging on 2026-12-01; human acceptance remains pending**

## Outcome

Phase 4C is locally complete for the manager-led guest-condition journey. A manager can create a lightweight stay, start and save a pre-check-in inspection against persistent apartment inventory, attach multiple private photographs, finalize an immutable baseline, move the stay through check-in and checkout, complete a post-checkout inspection, compare the same stable inventory IDs, and open a neutral discrepancy linked to both observations and their evidence.

Guest stays remain distinct from cleaning work. An approved cleaning record is displayed only as optional historical context and never substitutes for the independent manager inspection. Missing baselines and missing photographs are explicit. No code assigns responsibility to a guest, cleaner or manager.

## Data and migration

Additive migration `0011_guest_inspections.sql` adds inspections, immutable inventory snapshots, append-oriented observation corrections, private inspection evidence metadata/variants, idempotency, attributable history, frozen inspection references on stays, and earlier/later observation links on discrepancies.

Migrations `0009` and `0010` from the original PR remain unchanged. All migrations `0001–0011` applied to a fresh isolated D1 database and `PRAGMA foreign_key_check` returned no violations. Applied staging migrations were not touched.

## Authorization and integrity

- Only owner, admin and authorized company/location managers enter the stays service.
- Location-scoped managers are checked against the stay and inspection location.
- Cleaner, outsider and cross-company access fails without revealing records.
- Inspection inventory is snapshotted from persistent inventory IDs; assets are not duplicated.
- Pre-check-in finalization is required before check-in; post-checkout finalization is required before stay completion.
- Every inventory snapshot item needs a condition; photographs remain optional.
- Observation corrections append an attributable revision instead of overwriting history.
- Submission and uploads are idempotent; submitted inspections are immutable.
- Evidence reuses the Phase 4B private-storage port, R2 binding, validation rules, opaque keys, variants and authorized streaming.
- Overlapping non-cancelled apartment stays are blocked by application checks and D1 triggers.

## Manager experience

The existing Stays & Issues workspace now supports start, progress, condition/notes capture, phone or desktop photo selection, finalization, stable-ID comparison filters, and neutral investigation creation. Public examples informed principles only: Breezeway-style field progression, Airbnb-style grouped media and Linear-style compact feedback. StayProof components and language remain authoritative.

## Validation executed

- Prettier, ESLint and TypeScript: passed.
- Portable unit/security suite: 16/16 passed.
- Phase 2 full-verification authentication/organization isolation: passed.
- Phase 3A, Phase 3B, Phase 4A and Phase 4B regressions: passed.
- Phase 4C real Worker/D1/R2 workflow: passed.
- Phase 4C Chrome comparison QA: passed at 390 × 844 and 1440 × 900 without horizontal overflow.
- Production frontend build and Worker dry run: passed.
- Fresh migrations `0001–0011` plus foreign-key check: passed.

The Phase 4C workflow test registers a TV, PlayStation 5 and sofa; creates/finalizes the before inspection with synthetic photographs; transitions the stay; records good, damaged and missing checkout states; finalizes the after inspection; compares stable items; and resolves an investigation as inconclusive. Separate Phase 4A regression proves cleaner submission and manager approval.

## Limits and release prerequisites

- Staging remains on Phase 4B and was not modified.
- Human staging acceptance has not occurred.
- Real-customer photo capture remains gated by approved retention, legal-hold, export/deletion and privacy procedures.
- Photographs are not persisted offline.
- Guest identity and booking-engine features remain excluded.
- Before staging: back up D1, inspect migration `0011`, confirm the private R2 binding, deploy only after owner approval, run the synthetic live matrix, review privacy-safe logs and complete human mobile testing.

Phase 5 has not started.

## Cloudflare staging deployment — 2026-12-01

The reviewed commit `96ac7df99fe21be4c5f4e5bcd4e897571e11cd08` was deployed to the existing `stayproof-staging` Worker at <https://stayproof-staging.stayproof-ng.workers.dev>. Cloudflare assigned Worker version `58cd2bb7-5021-451d-a0c6-5cdf469dcab0`. The Worker identity, URL, existing D1 database, private R2 bucket and configured authentication/email/Turnstile resources were preserved. No production resource was changed.

Before migration, the staging D1 database was exported to a dated local backup. Its SHA-256 digest is `2D091FC74D9FA1C1299E76E582556F19FDE48BE7D7B08DB104C68DFABDEEB897`. Recovery was verified by importing it into an isolated local D1 database: all 140 commands succeeded, 44 tables were present and `PRAGMA foreign_key_check` returned no violations. The protected backup path is intentionally not published in Git.

Remote migrations `0009`, `0010` and `0011` were reviewed as additive/non-destructive and were the only pending migrations. They applied successfully. A second migration check reported no pending migrations; the remote foreign-key check remained clean. Pre-existing staging row counts were unchanged for users, organizations, locations, units and inventory.

The existing `EVIDENCE_BUCKET` binding still targets `stayproof-evidence-staging`. Cloudflare reported no custom domain, disabled `r2.dev` public access, zero objects before this release test and no replacement bucket creation. Secret values were never read or printed. Secret names for Better Auth, Resend and Turnstile were present; staging variables point at the staging URL/hostname. Neither `LOCAL_AUTH_FAST_PATH` nor the local email inbox is enabled: `/api/auth/dev-inbox` returns `404`.

Validation against the deployed release:

- `/api/health`: `200` with database-backed healthy status.
- `/api/auth/get-session` without credentials: `200` with a null session and no unauthorized data.
- `/api/auth/security-config`: `200`; production-like authentication configuration is available.
- Public sign-in/application shell: rendered successfully in a real browser.
- Live responsive check: no horizontal overflow at 390 × 844 or 1440 × 900.
- Full local regression matrix against the deployed commit: formatting, TypeScript, ESLint, unit/security (17/17), frontend build, Worker dry run and Phase 2, 2B, 3A, 3B, 4A, 4B and 4C suites passed.

The live authenticated synthetic matrix is **not marked complete**. The available controlled browser session did not contain a staging test login, and creating or bypassing a verified account was not used as a substitute. Consequently manager re-login/session persistence, live inventory creation, cleaner-role submission, live private-photo upload, the complete live stay/inspection/comparison/investigation journey and true second-account cross-organization denial still require product-owner acceptance accounts. Automated Worker/D1/R2 tests cover those paths locally, but that is not represented as live human acceptance.

Issue #17 must remain open until the product owner confirms these authenticated staging screens: sign-in and refresh/re-login persistence; Properties and Inventory; Cleaning job submission, photo evidence and manager approval; Stays & Issues stay creation; pre-check-in inspection and before photos; checkout inspection and after photos; side-by-side comparison; discrepancy investigation and evidence history; and the same journey on a phone viewport. A second verified organization/user is needed to witness cross-organization denial. Phase 5A remains blocked.

## Issue #17 staging-readiness review — 2026-11-30

The current branch was reviewed against GitHub Issue #17. A local acceptance gap was found and corrected: checkout inspection photos are now exercised by the end-to-end test, the manager comparison displays private before and after thumbnails (including an explicit no-photo state), and an investigation can display the two linked evidence sets by inspection stage. The investigation response identifies each photo's inspection and phase while retaining organization, stay, location and manager authorization checks.

Local validation after the change:

- TypeScript and ESLint passed.
- Portable unit/security suite passed: 17/17.
- Phase 2 local fast-path authentication passed, including new registration, exact duplicate-account enumeration protection, invalid input, session lifecycle and organization isolation.
- Phase 2B full email-verification/password-reset lifecycle passed, including Better Auth's native production-like duplicate-registration response. The isolated production-mode checks passed Turnstile fail-closed behavior, hidden local inbox and database-backed rate limiting.
- Phase 4C Worker/D1/R2 workflow passed, including before and checkout uploads, stable inventory IDs, two-observation investigation linkage, authorized original retrieval and outsider denial.
- Phase 4C real-browser comparison and linked-investigation evidence passed at 390 × 844 and 1440 × 900 with no horizontal overflow.
- Phase 3A property hierarchy, Phase 3B inventory, Phase 4A cleaning and Phase 4B private-evidence regression suites passed.
- Production frontend build and Worker dry run passed; the dry run reported the existing `DB` D1 and private `EVIDENCE_BUCKET` R2 bindings.

The earlier Phase 2 repeated-signup failure is resolved. Better Auth already provides its timing-hardened generic duplicate response whenever email verification is required. StayProof now recognizes only Better Auth's exact `422 USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` response in the isolated local fast path and converts that case to a generic `200` without a session cookie. Invalid email, validation, rate-limit, provider and server failures retain their error status. The production/full-verification path remains delegated to Better Auth and continues to require real email verification, Turnstile and database-backed rate limiting.

No Cloudflare resource was read, modified or deployed during this review. Therefore the actual staging Worker version, remote D1 migration history, remote R2 privacy/binding, deployed secrets, live email/Turnstile behavior and live user journey remain unverified. Issue #17 stays open and Phase 5A stays blocked.

### Safe staging procedure (requires explicit owner approval)

1. Record the exact branch commit and inspect the current `stayproof-staging` Worker deployment/version and bindings without changing them. Confirm `LOCAL_AUTH_FAST_PATH` and `AUTH_EMAIL_CAPTURE_KEY` are absent.
2. Export/backup the existing staging D1 database to a dated protected file. Record the restore command and verify that the backup is readable; do not reset or replace the database.
3. List remote D1 migrations. Review `0009`, `0010` and `0011`, then apply only migrations missing from the remote migration table. Run `PRAGMA foreign_key_check` and record the result.
4. Confirm that `EVIDENCE_BUCKET` points to the existing private staging R2 bucket and that no public bucket/domain access is enabled. Do not replace the bucket or existing objects.
5. Confirm staging secrets and variables by name only: production-mode app environment, staging Better Auth URL/secret, Resend configuration, Turnstile hostname/site/secret keys, D1 and R2 bindings. Never print secret values.
6. Run the full local validation matrix against the exact commit. Deploy that commit to the existing `stayproof-staging` Worker only, preserving its identity, URL, D1 and R2 resources.
7. Use a verified staging manager and synthetic organization/unit/inventory/photos. Perform the complete Issue #17 journey, then repeat Phase 4A cleaner approval and Phase 4B private-evidence regression. Test 390px mobile and 1440px desktop, refresh/re-login persistence, upload failures, outsider/cross-organization/location denial and private-original access.
8. Review redacted staging logs for confirmed errors. Record the Worker version, commit, migrations, binding names, test time/tester, results and rollback point without secrets, real identity data or private images.
9. Obtain the product owner's explicit human acceptance before closing Issue #17 or starting Phase 5A.

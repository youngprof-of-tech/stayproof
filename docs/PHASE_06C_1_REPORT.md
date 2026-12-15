# Phase 6C.1 security remediation report

Date: 2026-12-15  
Branch: `phase-6c/qr-asset-verification`  
Pull request: [#24](https://github.com/youngprof-of-tech/stayproof/pull/24)  
Starting commit: `477421fc7762dca956f6e9f150bb31601f385a7e`

## Status separation

| Gate                                           | Status                           |
| ---------------------------------------------- | -------------------------------- |
| Source review and reproduction                 | Complete                         |
| Phase 6C.1 implementation                      | Complete and pushed              |
| Cumulative local validation                    | Passed                           |
| GitHub push and CI                             | Passed                           |
| Cloudflare staging backup/migration/deployment | Complete                         |
| Staging technical smoke test                   | Passed                           |
| Physical smartphone/printed-label validation   | Pending product-owner field test |
| Product-owner acceptance                       | Pending                          |

## Findings and corrections

### 1. Context authorization — confirmed

Managers previously passed QR context checks through location scope alone. A valid label could therefore be resolved or observed against an unrelated, nonexistent or unsuitable workflow context. Cleaning and stay contexts also did not consistently enforce current workflow state.

The adapter now validates the exact tenant, location, apartment, asset association, actor assignment and permitted status for every cleaning job, stay inspection and maintenance job. Manager scope no longer bypasses context validation. Cleaning submission permits only draft/scheduled/assigned/in-progress/correction states; stay submission requires a draft inspection for a non-completed/non-cancelled stay; maintenance submission excludes submitted/verified/closed work. Review has its own bounded transition states so legitimate independent review remains possible.

Regression coverage rejects unrelated assets, guessed contexts, closed work, wrong assignments, moved assets and cross-organization access.

### 2. Role resolution and immediate revocation — confirmed during testing

A Cleaner with an organization membership was classified by the generic membership path before `cleaner_location_access`, giving QR access broader than the current Cleaner grant. This was independently reproduced by the new post-lookup revocation test.

Only Owner/Admin/Manager identities now resolve through membership scope. Cleaner and Maintenance identities always resolve through their active profile and current location grants. Revocation takes effect on the next request, including requests carrying an existing authenticated session or a previously issued identification proof.

### 3. QR identification integrity — confirmed

The old verification endpoint accepted `method=qr_scan` with a known current label ID. Token resolution was not cryptographically coupled to the later observation.

Migration `0020_qr_context_integrity.sql` introduces a five-minute, one-time identification grant. Lookup returns its raw secret once; D1 stores only its SHA-256 digest. The grant is bound to actor, organization, asset, current label, capture method and exact workflow. Verification atomically consumes it after rechecking live authorization and label state. Label replacement, asset movement, role/location revocation, cross-context use, expiry and reuse all fail.

Camera capture and manually entered QR payloads are recorded separately. Manual reference and manual missing-asset observations do not claim QR identification. All UI copy continues to state that identification is not proof of physical presence, authenticity, location, responsibility or function.

### 4. Verification requirements and evidence — confirmed

Configured photo, serial-comparison and functional-check requirements were displayed but not enforced by the server.

Each new observation now snapshots the applicable requirements. Missing required evidence, an unchecked/unavailable serial comparison, or an unchecked function result creates an immutable `incomplete` observation with `review_required`; truthful incomplete submissions are retained instead of rejected or represented as successful. Authorized evidence choices are listed from the existing cleaning, stay-inspection or maintenance evidence tables and linked by existing private IDs. No R2 object is copied or exposed.

### 5. Idempotency, transaction and audit integrity — confirmed

Verification replay previously matched only tenant, actor and key. Label lifecycle replay was incomplete, and label/review audit inserts could occur after a conditional state update lost a race.

Verification replay now compares a canonical fingerprint covering operation, asset, label, workflow, result fields and evidence references after current authorization is rechecked. The new QR operation ledger binds lifecycle keys to actor, tenant, operation and target. Conditional D1 batches couple label/review state transitions with their audit events. Concurrent reviews produce one success and one conflict. Submitters cannot review their own observations, and original observations remain unchanged.

### 6. Reporting and Owner Viewer privacy — confirmed

Report queries trusted the stored context ID without independently joining the asset back to the cleaning apartment, maintenance job asset or stay apartment. The stay report query order also risked assigning the wrong result set to `qrVerifications`.

Cleaning, maintenance and stay/investigation reports now independently rejoin the expected workflow-to-asset relationship. New report manifests include truthful identification/completeness state. Owner-facing projections remain allowlisted and exclude actor identity, notes, context IDs, evidence object keys and other internal operational data. Previously generated reports and PDFs are immutable and were not rewritten.

## Regression results

- Core unit/security tests: 17/17 passed.
- Phase 2, 3A, 3B, 4A, 4B, 4C, 5A, 5B, 5C, 6B and 6C API/workflow suites: passed.
- Phase 2B verification/recovery and Phase 6A invitation lifecycle: passed with `LOCAL_AUTH_FAST_PATH=false` and the private local capture adapter.
- Phase 6C negative coverage: unrelated/nonexistent/closed context, known-label-ID submission, revoked Cleaner access, asset movement, label replacement, mismatched replay, self-review, concurrent review and Owner Viewer data minimization passed.
- Phase 6C bulk PDF: 10, 50 and 100 labels passed.
- General UI, navigation and Phase 3B–6C responsive suites: passed at their configured widths from 320 through 1440 px.
- TypeScript, ESLint, Prettier, frontend production build and Worker dry-run: passed.
- `npm audit --omit=dev`: zero vulnerabilities.
- Upgraded local D1: 20 migrations, no pending migration and no foreign-key violations.
- Fresh isolated D1: migrations 0001–0020 applied, with no foreign-key violations.

The initial Phase 2B/6A attempts under the intentionally enabled local fast path did not capture email. They were rerun under the required full-security local configuration and passed. The initial responsive command used the test default port while the configured Worker was on port 5173; all UI suites were rerun against the correct origin and passed. These environment mismatches were not application failures.

## Release and staging results

- Implementation commit: `fff66d8b7c69ccbb8e324cd228daf881b5786ac7` (`fix: harden Phase 6C QR verification`).
- GitHub: pushed to the existing `phase-6c/qr-asset-verification` branch and PR #24. The `phase4c`, `security-integration` and `validate` checks completed successfully for the implementation commit.
- Pre-deployment D1 backup: `.wrangler/backups/phase6c1-predeploy-2026-12-15.sql`, 80,165 bytes, SHA-256 `118CC67685754D09D0A43FB7B8FAED3B192880089C5351CDE5F2BA487C7AD296`.
- Backup recovery check: all 252 SQL commands restored successfully into an isolated local D1 database; preserved counts matched staging before deployment.
- Migration: only additive migration `0020_qr_context_integrity.sql` was pending and applied. D1 now reports no pending migrations and `PRAGMA foreign_key_check` returns no violations. Migrations 0018 and 0019 remain unchanged.
- Staging deployment: the exact implementation commit was deployed to the existing `stayproof-staging` Worker at <https://stayproof-staging.stayproof-ng.workers.dev>. Worker version: `61fcd1b0-49c5-4ac2-a4da-497b1eb5eb97`.
- Resource preservation: the existing D1 database, private R2 binding, Worker URL, variables and secret names were retained. Post-deployment counts remained 1 user, 1 organization, 1 location, 2 units and 4 inventory records; the new QR tables were empty as expected.
- Live API smoke test: `/api/health` returned 200; `/api/auth/get-session` returned 200; the local-only `/api/auth/dev-inbox` returned 404; unauthenticated QR context and lookup requests returned 401.
- Live browser smoke test: the authenticated Manager inventory and asset detail loaded; the QR requirement controls, secure-label action, camera/manual identification controls, safety wording and history were present. At a 339 px content viewport there was no horizontal overflow, and the browser console contained no warning or error. The test was read-only and created no label or observation.

The failed read-only count query recorded during release verification used obsolete singular table names; rerunning it against the versioned schema's `organizations`, `inventory_records`, `asset_qr_labels` and `asset_verification_events` tables passed. It did not modify staging.

## Outstanding acceptance gates

Still pending and never claimed: representative Android/iOS camera testing, physical 30/40/50 mm printing and material tests, authenticated Cleaner/Maintenance/Owner Viewer staging journeys, verified external email-domain delivery, privacy/legal acceptance and product-owner acceptance. Phase 6D has not started.

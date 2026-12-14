# Phase 6C implementation report

Date: 2026-12-14  
Branch: `phase-6c/qr-asset-verification`  
Base: `8081c00eece0b3d05dac2c6cc09768622977fdd5`

## Status separation

| Milestone                                        | Status                                                    |
| ------------------------------------------------ | --------------------------------------------------------- |
| Phase 6B closure corrections                     | Implemented; privacy regression passed                    |
| Phase 6C software                                | Implemented and pushed at `4fcaed8`                       |
| Local automated validation                       | Passed                                                    |
| Responsive browser validation                    | Passed in headless Chrome; physical camera pending        |
| GitHub / CI                                      | Both required workflows passed                            |
| Cloudflare staging                               | Deployed as Worker `0db8a720-c9c7-4b6b-8051-1eb79135054e` |
| Printed-label and physical smartphone validation | Pending product-owner field test                          |
| Product-owner acceptance                         | Pending                                                   |

## Phase 6B closure

The independent findings were confirmed and corrected. Migration 0018 classifies legacy snapshots as manager-only. New owner-facing snapshots require an explicit audience and use allowlisted projections excluding guest identity, internal notes, worker details and investigation notes. Manifest and download expiry are consistent. Idempotent replay rechecks current source authorization and is bound to report type, source, audience and actor. Revisions increment per source/type/audience while preserving immutable prior bytes and digests. QR observations are included only in newly generated snapshots; old PDFs are not rewritten.

## QR identity and security

- `inventory_records.id` remains the permanent identity.
- `asset_qr_labels` represents replaceable physical labels; verification observations remain separate.
- Payloads use `SPQ1.<base64url 256-bit random value>`. They contain no hostname, tenant, address, value, serial number or database identifier.
- D1 stores SHA-256 token digests, never plaintext. Printable material is returned once. Reprinting an unavailable token requires explicit replacement; the old label is invalidated and history retained.
- A partial unique index prevents more than one current label per asset.
- Database-backed per-actor lookup windows limit token probing.
- Label generation, replacement and verification are idempotent. Concurrent generation/replacement tests produce one winner and one conflict without duplicate active labels.
- A scan resolves a candidate identifier only. Presence, label integrity, serial comparison, functional result, evidence and manager review remain distinct.

## Roles and workflows

Managers operate only within current portfolio scope. Cleaners require an active profile, current `cleaner_location_access` grant and the exact active cleaning-job assignment for the asset's apartment. Technicians require an active worker profile, location assignment and exact maintenance-job assignment. Owner Viewers receive sanitized read-only history for granted apartments and cannot resolve tokens or mutate QR records. Existing sessions are reauthorized from D1 on every request.

The reusable workflow verifier is integrated into cleaning jobs, stay inspections and maintenance jobs. It supports camera/manual capture, context-safe lookup, manual missing-asset observations, condition/serial/functional observations and clear exception states. Existing private evidence controls remain the capture path; explicit evidence references are accepted only when they belong to the same cleaning job, stay inspection or maintenance job. Verification-linked evidence remains private.

## Labels and scanner

Individual SVG labels and bounded A4 PDFs use open-source `qrcode` and `pdf-lib`. Managers can select eligible assets from the filtered inventory list and generate up to 100 new labels at 30, 40 or 50 mm. Existing labels are skipped rather than silently rotated because their token cannot be reconstructed from its digest. PDFs use A4 physical points, quiet zones, high contrast, margins, pagination, StayProof branding and non-sensitive short references.

The browser scanner requests the rear camera, decodes locally with ZXing, prevents repeated completion, stops its media stream on success/cancel/unmount, and provides a manual fallback. Camera frames are not uploaded or retained as evidence.

## Database migrations

- `0018_report_privacy_and_qr_identity.sql`: report audience/revision correction, QR labels/lifecycle, verification requirements and observations.
- `0019_qr_security_and_review.sql`: lookup abuse windows, append-oriented manager reviews and authorized evidence links.

Migration 0018 was already applied locally and was not rewritten during continuation. Migration 0019 is additive. The upgraded local database applied both with no reset. A fresh isolated database applied all 19 migrations and `PRAGMA foreign_key_check` returned no rows.

## Validation

- TypeScript, ESLint and formatting: passed.
- Core unit tests: 17/17 passed.
- Phase 2, 3A, 3B, 4A, 4B, 4C, 5A, 5B and 5C: passed.
- Phase 2B full captured-email verification/recovery with `LOCAL_AUTH_FAST_PATH=false`: passed.
- Phase 6A full captured-email invitation lifecycle with `LOCAL_AUTH_FAST_PATH=false`: passed.
- Phase 6B privacy/report regression: passed, including QR report content and raw-token exclusion.
- Phase 6C API/security/workflow suite: 2/2 passed.
- Phase 6C bulk PDF suite: passed for 10, 50 and 100 labels.
- Phase 6C UI: passed at 320, 360, 375, 390, 430, 768, 1024 and 1440 px with no horizontal overflow; camera-denied/manual fallback passed.

Initial local 40 mm sheet measurements:

| Labels | Pages | PDF bytes | Generation time |
| -----: | ----: | --------: | --------------: |
|     10 |     1 |    38,530 |          798 ms |
|     50 |     3 |   191,318 |        1,994 ms |
|    100 |     5 |   381,969 |        3,649 ms |

These are development-machine observations, not capacity or printer-reliability claims. Samples and responsive screenshots are under `docs/qa/`.

## Remaining acceptance gates

- Real rear-camera testing on representative Android/iOS browsers.
- Physical printing at 30/40/50 mm, scan distance/angle/lighting tests and adhesive/VOID/destructible material validation.
- Authenticated Cleaner, Maintenance and Owner Viewer Cloudflare staging acceptance.
- Product-owner acceptance.
- Phase 7A verified sender domain, real external email, privacy/legal and commercial gates.

## GitHub and Cloudflare staging release

Commit `4fcaed880ac5233a48f582b118ad8bfa80664bb4` was pushed to `phase-6c/qr-asset-verification`. GitHub Actions completed both `validate` and `security-integration` successfully. The GitHub legacy combined-status field remained pending because no separate commit-status context was posted; both required check runs themselves are complete and green.

Before migration, the existing remote D1 database was exported to the ignored file `.wrangler/backups/phase6c-predeploy-2026-12-14.sql`. The 74,448-byte export has SHA-256 `315C2E8A25021A380089A200BC7B09AC5ED3EE5F7CAD4C57CAE25D2897150BC3`. An isolated local restore executed all 234 statements, reproduced the staging counts and returned no foreign-key violations. Pre-migration counts were 1 user, 1 organization, 1 location, 2 units and 4 inventory records, with zero cleaning jobs, maintenance jobs, evidence items and reports.

Only pending migrations `0018_report_privacy_and_qr_identity.sql` and `0019_qr_security_and_review.sql` were applied. The exact validated application was then deployed to the existing `stayproof-staging` Worker at <https://stayproof-staging.stayproof-ng.workers.dev> as version `0db8a720-c9c7-4b6b-8051-1eb79135054e`. The existing Worker URL, D1 database, private R2 bucket and encrypted Better Auth, Resend and Turnstile secret bindings were preserved. No resource was replaced or reset.

Post-deployment checks returned 200 for health and unauthenticated session, 404 for the development inbox, and 401/403 for unauthenticated QR requests. D1 reports no pending migrations or foreign-key violations. Existing counts remain unchanged and no QR record was fabricated. An existing authenticated Manager session loaded the deployed application in a real browser, showed all 3 active inventory records, opened the QR label workspace for an asset, and exposed secure-label generation, camera/manual identification, verification requirements and history. The deployed asset detail had no horizontal overflow at 375 px. Cleaner, Maintenance and Owner Viewer journeys, real camera capture, physical printing and product-owner acceptance remain pending and are not claimed.

Phase 6C is deployed for staging acceptance. Physical label claims and commercial recommendations remain blocked. Phase 6D has not started.

# Phase 6B implementation report

Date: 2026-12-14  
Branch: `phase-6b/evidence-privacy-export`
Base: Phase 6A.1 commit `bcc714ef2782437316a8178a4f4d7c2ca536ffee`

## Status separation

| Milestone                    | Status                                                        |
| ---------------------------- | ------------------------------------------------------------- |
| Implemented                  | Complete locally                                              |
| Locally validated            | Complete                                                      |
| CI validated                 | Complete on commit `5c138fd22bbd035b9a921e880c6d806d5a9bc6e3` |
| Staging deployed             | Worker `080545ee-6d7b-4f45-b645-d075cd0c7344`                 |
| Authenticated staging tested | Existing Manager report UI passed; multi-role pending         |
| Product-owner accepted       | Pending                                                       |
| Production                   | Blocked until Phase 7A                                        |

The revised authorization permits Phase 6B development without an owned email domain. The local captured inbox exercised verification, recovery and team invitations with `LOCAL_AUTH_FAST_PATH=false`. Staging continues to use the Resend test sender and must keep external invitation delivery disabled. Domain acquisition, real delivery, authenticated staging acceptance and commercial approval are Phase 7A gates.

## Architecture and implementation

Migration `0017_evidence_privacy_reports.sql` is additive. It introduces immutable report snapshots, report access events, configurable retention policy records, preservation holds, lifecycle requests and append-oriented lifecycle events. Applied migrations are unchanged and automatic deletion is constrained to disabled.

`apps/api/adapters/reports.ts` reuses existing cleaning, guest inspection, discrepancy, maintenance, inventory and private-evidence records. It builds a canonical JSON manifest, computes SHA-256 digests for the manifest and PDF, creates a bounded A4 PDF with StayProof branding and page numbering, embeds authorized JPEG/PNG evidence when present, stores the PDF under a private random R2 key and stores only metadata in D1. PDF generation uses `pdf-lib` inside the Worker; no browser renderer or paid rendering service is required.

Snapshots do not silently change. A later operational correction produces a new report; the prior manifest and PDF remain versioned historical records. Digests detect byte changes but are not proof of authenticity, legal admissibility or physical condition.

Supported reports are guest condition verification, cleaning accountability, maintenance and repair, and discrepancy/investigation. Reports distinguish trusted server times from device-reported times, preserve neutral findings and include a non-attribution statement. Missing or unsupported evidence is labelled rather than fabricated.

## Authorization and privacy

Owner, administrator and authorized managers may generate reports within current organization/location scope. Owner Viewers may list, inspect and download ready snapshots only for apartments with a current grant. The server rechecks access on every request; revocation takes effect on the next request through an existing session. Cleaners, technicians and outsiders cannot use the unrestricted report API. Report IDs and private R2 keys do not bypass authorization, and storage keys are removed from public manifests.

Generation is idempotent per actor/key, limited to 20 reports per hour, bounded to 100 source/list records, at most 12 embedded images and a 10 MiB PDF. Downloads are private no-store attachments with `nosniff` and no-index headers. External public sharing was deferred.

The UI integrates reports into the operational overview and Owner Viewer workspace without adding a primary navigation destination. It provides source selection, generation/loading/error states, snapshot history and authenticated downloads.

## Retention and controlled deletion

Authorized managers can record category-specific retention periods, but no period is enabled automatically. Preservation holds cause lifecycle requests to remain `held`. Review, restriction and deletion requests are attributable and idempotent. No endpoint or scheduled job deletes R2 objects or evidence rows; destructive execution remains disabled until the product owner approves policy, privacy/legal review and backup-expiry handling.

## Validation results

- TypeScript, ESLint, formatting, frontend build and Worker dry-run build passed.
- Core tests: 17/17 passed.
- Phase 2, 3A, 3B, 4A, 4B, 4C, 5A, 5B and 5C regressions passed.
- Phase 6A invitation/security passed in fast local mode and full captured-email mode.
- Phase 2B verification/recovery with the fast path disabled passed.
- Phase 6B API/security suite passed.
- Fresh D1 applied all 17 migrations and `PRAGMA foreign_key_check` returned no rows.
- Existing local D1 upgraded through migration 0017 without reset.
- Responsive UI passed at 320, 360, 375, 390, 430, 768, 1024 and 1440 pixels with no overflow and a 44px generation control.

The Phase 6B suite generated all four report types from synthetic records, checked `%PDF` output and SHA-256 digests, replayed idempotent generation, denied outsider/cleaner access, verified Owner Viewer access and immediate post-revocation denial, and proved that an active hold changes a deletion request to `held` while automatic deletion remains false.

## Performance and cost observations

Local synthetic PDFs without large photographs were approximately 2.5 KiB. Observed report requests were generally about 0.1–0.5 seconds after setup; this is development evidence, not a capacity claim. Each new snapshot writes one PDF to R2 and D1 metadata/events, while downloads read one private object. Image-heavy load and memory testing remains a Phase 7A gate.

Synthetic sample PDFs are `docs/qa/phase6b-sample-{cleaning,guest_condition,maintenance,investigation}.pdf`. Responsive screenshots are `docs/qa/phase6b-reports-{width}.png`.

## Staging deployment

Draft PR #23 targets `phase-6a/team-invitations`. GitHub validation, Phase 4C and the expanded security-integration workflow passed. Before deployment, Worker version `9125d1c9-c512-4319-ab0a-3abc3509204f` was active. The D1 export `.wrangler/backups/phase6b-predeploy-2026-12-14.sql` has SHA-256 `35A9C0C3712CD415DA6A4CBE1D85BC4C663A82685FB584AD8F741DD3248E5740`; it restored into an isolated D1 database with matching counts and no foreign-key violations.

Only migration `0017_evidence_privacy_reports.sql` was pending and applied. Commit `5c138fd22bbd035b9a921e880c6d806d5a9bc6e3` is deployed to <https://stayproof-staging.stayproof-ng.workers.dev> as Worker version `080545ee-6d7b-4f45-b645-d075cd0c7344`. Root, health and unauthenticated-session requests returned 200; the local inbox returned 404 and unauthenticated report access returned 401. No migrations remain, foreign keys are clean and counts remain 1 user, 1 organization, 1 location, 2 units and 4 inventory records with zero evidence/report records. Destructive retention policies remain zero.

The existing Manager session loaded the report workspace in a real browser after a hard reload. It displayed truthful empty report/source states because staging contains no eligible operational source records. No synthetic staging account, report, evidence object or customer record was created. Full Manager/Cleaner/Maintenance/Owner Viewer staging journeys and product-owner acceptance remain pending.

Rollback is to the recorded previous Worker version. Migration 0017 is additive and may remain during application rollback; if data recovery is required, restore the verified export rather than running destructive down-SQL.

## Remaining limitations and decisions

- WebP is referenced in immutable metadata but not embedded by `pdf-lib`; JPEG and PNG are embedded.
- Automatic deletion, hold release, deletion approval/execution, report withdrawal/expiry actions and external sharing links remain unavailable by design.
- Retention periods, privacy request procedures, hold authority, backup expiry and report handling after source deletion require product-owner and qualified legal/privacy approval.
- Technical safeguards are not a Nigeria Data Protection Act compliance opinion.
- Real Resend delivery remains non-operational until Phase 7A domain configuration.

## Acceptance checklist

- [x] Four report types generated from synthetic application records.
- [x] Immutable manifest, PDF digest and private storage.
- [x] Current authorization and immediate revocation checks.
- [x] Retention configuration, holds and lifecycle history.
- [x] Destructive deletion disabled.
- [x] Local, migration, security, cumulative and responsive tests passed.
- [x] GitHub Actions passed on the Phase 6B branch.
- [x] Safe staging backup, migration and deployment completed.
- [ ] Authenticated staging report workflows tested.
- [ ] Product-owner acceptance recorded.
- [ ] Phase 7A email/domain, privacy/legal and commercial gates completed.

Phase 6C QR asset verification is next in the approved roadmap, but it must not begin until Phase 6B is reviewed and accepted.

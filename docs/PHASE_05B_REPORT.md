# Phase 5B maintenance accountability report

Status date: 2026-12-03 (Africa/Lagos)

## Delivery status

| Gate                        | Status                                 |
| --------------------------- | -------------------------------------- |
| Implemented                 | Complete locally                       |
| Automated/local tests       | Passed                                 |
| GitHub pushed               | Pending at time of this report section |
| Cloudflare staging          | Pending safe backup and migration      |
| Live technical verification | Pending deployment                     |
| Human acceptance            | Pending product-owner review           |

Phase 5B was not present in any local branch, worktree, stash, reflog entry, GitHub branch or report when recovery started. It was implemented on `phase-5b/maintenance-accountability`, based exactly on `phase-5a/manager-operational-overview`. Unrelated uncommitted Phase 4A work in the `stayproof-remote` worktree was preserved and not modified.

## Implemented scope

- Managers report faults against existing persistent assets, fixtures and facilities with priority, description, reporter and trusted server time.
- Verified Better Auth users can be added as maintenance personnel with explicit organization and location assignments. A technician sees only jobs assigned to that identity in an authorized location.
- The state machine is `reported → assigned → in_progress → submitted → verified/correction_required → closed`. Optimistic versions reject stale transitions.
- Technicians record before-repair/repair evidence, work performed, parts, optional cost/receipt, functional-test result and completion notes. Submission never verifies a repair.
- Owner/admin/manager identities independently verify or request correction. Maintenance personnel cannot call manager review routes or approve their own submission.
- `maintenance_job_events` and private `maintenance_evidence` preserve chronological, attributable history. Original R2 objects are not replaced.
- Maintenance records reference the stable Phase 3B inventory ID. A shared generator therefore remains one facility record even when its existing service links cover several apartments.
- The Phase 5A dashboard now derives real open-maintenance and awaiting-verification counts and action items from authorized D1 rows.
- Manager and technician workspaces use the existing StayProof design tokens and responsive navigation.

## Security and data design

Migration `0012_maintenance_accountability.sql` is additive. It creates maintenance worker profiles/location assignments, jobs, events, private evidence metadata and idempotency keys; it does not rebuild or delete an existing table. Every tenant query begins with `organization_id`. Manager scope is narrowed by location assignments, technician scope by both location assignment and exact job assignment. Evidence delivery repeats the job authorization check before reading the opaque private R2 key.

The existing `memberships` check constraint is not weakened or rebuilt. Maintenance personnel use a dedicated profile and location table, while organization discovery returns a derived `maintenance` workspace role. This avoids pretending that a cleaner or security role is a technician and keeps a future PostgreSQL migration straightforward.

## Validation results

- Local migration 0012: applied successfully to the preserved upgraded D1 database; a second startup reported no pending migrations.
- Prettier, TypeScript and ESLint: passed after the final fixes.
- Portable unit/security suite: 17/17 passed.
- Phase 2 authentication/session/tenant isolation: passed.
- Phase 2B full email verification and password recovery: passed with the ignored local capture key; the local fast-path setting was restored afterward.
- Phase 3A property hierarchy, Phase 3B inventory/shared facility, Phase 4A cleaning, Phase 4B private evidence, Phase 4C guest-condition investigation and Phase 5A overview regressions: passed.
- Phase 5B workflow: passed fault creation, verified technician assignment, location denial, start, private before evidence, repair submission, self-review denial, independent manager verification, closure, append-only history, cross-organization denial and dashboard counts.
- Chrome responsive QA: passed at 390 × 844 and 1440 × 900 with no horizontal overflow. Screenshots are stored under `docs/qa/phase5b-maintenance-*.png`.
- Vite production build and Worker dry run: passed. The dry run retained the existing `DB` and private `EVIDENCE_BUCKET` bindings.

An early Phase 5B run found an invalid table alias in a technician-scoped `UPDATE`; the start endpoint returned 500. The predicate now targets `maintenance_jobs.assigned_worker_id`, and the complete Phase 5B workflow passed after the fix.

## Design research

The interface was informed by public leading-product patterns without copying layouts or assets:

- [IBM Maximo Mobile overview](https://www.ibm.com/docs/en/masv-and-l/maximo-manage/cd?topic=overview-maximo-mobile) separates a technician's assigned work execution from approval work.
- [MaintainX work-order management](https://www.getmaintainx.com/use-cases/work-order-management) emphasizes create, assign, monitor and asset-linked history across mobile and desktop.
- [MaintainX mobile versus web](https://help.getmaintainx.com/mobile-vs-web-overview) supports the role-specific mobile field-work and broader manager desktop pattern.

StayProof keeps its own design language and adds stricter independent verification, neutral evidence wording and shortlet location scope.

## Remaining gates

- Record the GitHub commit and stacked PR against Phase 5A.
- Back up and restore-check the existing staging D1 database before migration 0012.
- Confirm the current Worker version, D1/R2 bindings and secret names without exposing values.
- Apply only pending migration 0012, deploy the exact validated commit, and execute live synthetic manager/technician workflows.
- Product-owner human acceptance remains pending even after technical verification.
- Receipt images currently use the same validated private image formats as other evidence; PDF receipts are intentionally not accepted in this phase.
- Offline draft synchronization and derived maintenance thumbnails are not implemented; original evidence remains private and authorized.

Phase 5C and Owner Viewer are not started.

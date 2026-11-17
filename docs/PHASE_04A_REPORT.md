# Phase 4A — cleaning operations, inspections and accountability

Report date: 2026-11-17  
Branch: `phase-4a/cleaning-workflow`  
Base: `reliability/local-auth-staging` at `1c4328c`

## Outcome

StayProof now has a real D1-backed cleaning workflow. Managers can onboard an existing verified cleaner by email, create reusable versioned checklists, schedule and assign apartment work, review submitted checks, request correction, approve a corrected resubmission, and close or cancel jobs. Cleaners have a separate mobile-first workspace limited to their assignments. Submission never means approval.

No photographs, guest comparisons, maintenance, Owner Viewer, billing, hardware or fabricated metrics were added.

## Foundation reconciliation

PR #11 (`reliability/local-auth-staging`) is the latest integrated head and includes the authentication security, manager-first product alignment, property hierarchy and inventory chain. An older local Phase 4A worktree was based on `bd421c5`; it was preserved untouched. This branch starts from `1c4328c`.

The deployment report now reflects the owner's successful live test: Cloudflare staging, D1, managed Turnstile and real owner-recipient Resend verification/sign-in passed. The provider test sender still cannot serve arbitrary public recipients, so production registration is not approved.

Before implementation, migrations 0001–0004 and Phase 2, 2B, 3A and 3B integration suites passed against a fresh local D1 database. No critical authentication, isolation or migration blocker remained.

## Model and lifecycle

Migration 0005 adds cleaning companies, cleaner profiles, checklist templates and versions, ordered template items, cleaning jobs, snapshotted job items, append-only submissions, independent reviews, lifecycle events and idempotency. Migration 0006 additively supplies the tenant key required by review foreign keys; the already-applied 0005 migration was not rewritten.

Jobs use server IDs/timestamps and optimistic versions. Supported states are `draft`, `scheduled`, `assigned`, `in_progress`, `submitted`, `reviewed`, `closed`, `correction_requested` and `cancelled`. Nigerian display defaults to `Africa/Lagos`.

Jobs snapshot template content and stable inventory references, so later template versions cannot rewrite history and inventory is never duplicated.

## Assignment and permissions

A manager enters an already verified account's email and may record an outsourced company. StayProof creates an organization-scoped Cleaner profile without replacing an existing non-cleaner role. Manager access respects organization/location scope. Cleaner queries require exact job assignment. Cleaner navigation excludes property, inventory and administration. Cross-tenant reads, unassigned access and cleaner self-review are denied server-side.

## Mobile and offline behavior

The cleaner UI provides large controls, stages, progress, condition shortcuts, exception notes and explicit start/submit actions. It saves the latest mutation locally before network synchronization, distinguishes local/synchronizing/synchronized state, provides retry, uses optimistic versions and never claims an offline submission succeeded. The draft contains no password, token or photo and is cleared after synchronization/submission.

## Design references

Public product material informed principles only: Linear for compact status queues and conflict feedback; Breezeway for field-task progression; Guesty for property context; and Airbnb for readable mobile hierarchy and touch targets. No proprietary layout or asset was copied. StayProof tokens, cards, typography and Lucide icons are reused.

## Validation executed

- locked dependency install: 244 packages; zero vulnerabilities;
- formatting, ESLint and TypeScript: passed;
- portable unit/security tests: 12/12 passed;
- fresh migrations 0001–0005 plus additive migration 0006: passed;
- Phase 2 authentication/organization isolation: passed;
- Phase 2B verification/recovery: passed;
- Phase 2B production-mode security: 3/3 passed (Turnstile fails closed, local inbox hidden and database rate limiting active);
- Phase 3A property authorization: passed;
- Phase 3B inventory/facility isolation: passed;
- Phase 4A D1 workflow: passed, covering idempotency, separate cleaner identity, unassigned denial, stages, exception, submission, correction, resubmission, independent approval, history, close, cancel, concurrency, self-review denial and cross-tenant denial;
- manager and cleaner Chrome QA: passed at 360, 390, 768, 1024 and 1440 pixels without horizontal overflow; offline local draft, truthful state and reconnect retry passed;
- production frontend and Worker dry-run builds: passed.

## Known limitations and Phase 4B integration

- Public cleaner email onboarding needs an owned, authenticated sending domain.
- A cleaner must already hold a verified StayProof account; invitation links are not implemented.
- The offline draft retains one latest mutation per job, not a full offline event queue.
- Template versioning is complete in the API; the initial UI focuses on creation and job snapshots rather than a rich editor.
- D1 lacks PostgreSQL's full multi-statement transaction guarantees. Idempotency, optimistic versions and append-only history reduce risk; PostgreSQL should use transactions.
- Phase 4B should attach private evidence to stable job items/observations and submissions, preserve originals, enforce identical job scope and never store photographs in this local draft.

No production deployment or production migration was performed.

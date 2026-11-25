# Phase 4C — guest inspection and condition investigation

Report date: 2026-11-25

Branch: `phase-4c/guest-condition-investigation`

Base: verified Phase 4B commit `388fff4`

Deployment: **not deployed**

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

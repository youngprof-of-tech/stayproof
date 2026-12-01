# Phase 5A — manager operational overview

Report date: 2026-12-01

Branch: `phase-5a/manager-operational-overview`

Base: accepted Phase 4C branch `phase-4c/guest-condition-investigation` at `b1999a6`

Human acceptance: **pending product-owner staging review**

## Implemented feature

Phase 5A adds a manager-first `Overview` destination without duplicating Properties, Inventory, Cleaning or Stays & Issues. Owner, administrator and authorized manager sessions receive server-derived operational totals and a prioritized action queue. Cleaner sessions retain the dedicated Cleaning landing and cannot retrieve the manager overview API.

The overview reports active apartments, active inventory records, submitted cleaning jobs awaiting review, cleaning corrections, scheduled stays missing a finalized pre-check-in inspection, checked-out stays missing a finalized post-checkout inspection, and unresolved discrepancies. Each card and action links to the existing responsible workspace. Values come from D1 records and are labelled as records rather than physical quantities.

Location filtering is enforced in the D1 adapter. The server derives organization membership and manager scope from the authenticated session, rejects unauthorized location filters, and applies the same location predicate to details and aggregate counts. Queries are bounded, execute without N+1 item loading and expose no cleaner or guest personal data.

No schema migration or new runtime dependency was required.

## Interface and design

The dashboard reuses StayProof's existing shell, Midnight Teal navigation, Soft Lime focus/accent treatment, typography, icon library and status language. It provides loading, empty, error and retry states, keyboard-operable cards and filters, a compact action queue and a mobile bottom-navigation destination.

The existing public design research informed the work: Linear's content-first hierarchy and quiet navigation, Guesty's separation of daily operations from property configuration, and Breezeway's property/task/status field clarity. StayProof retains its own layouts and truthful accountability language; no external layout or proprietary asset was copied.

Rendered Chrome QA passed at 390 × 844 and 1440 × 900 with no horizontal overflow. The mobile view uses compact two-column summaries at 390px, readable single-action rows and 44px interactive targets. Evidence is stored in `docs/qa/phase5a-overview-390.png` and `docs/qa/phase5a-overview-1440.png`.

## Authorization and integration tests

The Phase 5A Worker/D1 integration test covers:

- exact owner totals across two locations;
- location-manager totals restricted to one assigned location;
- rejection of an explicitly requested unauthorized location;
- cleaner and outsider overview denial;
- a scheduled stay appearing as a required pre-check-in action;
- a submitted cleaning job appearing as an approval action;
- a manager correction decision moving the job from approval to correction counts;
- functional navigation from the overview to Inventory.

Existing tests continue to cover organization isolation, location assignments, cleaner job assignment, private R2 evidence authorization, immutable submitted inspections, before/after comparison and neutral investigation history.

## Local validation

- Prettier, TypeScript and ESLint: passed.
- Portable unit/security suite: 17/17 passed.
- Phase 2 authentication/session/organization isolation: passed.
- Phase 2B full email-verification and password-recovery lifecycle: passed with the ignored local capture key supplied only to the test process.
- Phase 3A property hierarchy and manager location isolation: passed.
- Phase 3B inventory and shared-facility isolation: passed.
- Phase 4A cleaning correction/approval lifecycle: passed.
- Phase 4B private evidence validation and authorization: passed.
- Phase 4C inspection/comparison/investigation regression: passed.
- Phase 5A overview integration: passed.
- Phase 5A Chrome QA at 390px and 1440px: passed.
- Frontend production build and Worker dry run: passed.

The local `.dev.vars` fast-path setting was restored after the full-verification Phase 2B test. No secret was printed or committed.

## Release record

GitHub push, pull request, Cloudflare staging backup/deployment and live verification are recorded after those actions complete. Human Phase 5A acceptance remains pending until the product owner personally tests the staging screens.

## Excluded scope

Maintenance workflows, Owner Viewer, hardware tracking, billing and production deployment are not part of Phase 5A and were not implemented.

# Phase 3A report

## Outcome

Phase 3A implements a real authenticated property portfolio. An Owner can create multiple locations, optional buildings, apartments inside buildings, standalone apartments, rooms/zones and location- or building-level shared areas. The responsive Properties workspace provides hierarchy breadcrumbs, useful empty states and a single-apartment fast path.

## Implementation

- Migration `0003_property_hierarchy.sql` adds normalized locations, buildings, units, rooms, shared areas, membership scopes, location assignments and idempotency records.
- The portfolio application contract and Zod schemas are provider-neutral. The D1 adapter performs bounded, indexed and organization-scoped queries.
- Stable UUIDs identify every record. Africa/Lagos is the default location timezone. Unit type remains an extensible text value validated by the current application choices.
- Units always reference a location and optionally a building from that same organization and location. Shared areas use the same placement rule. Composite foreign keys reject invalid and cross-tenant parents.
- Owners and explicitly company-scoped managers can access all organization locations. Location managers require explicit assignments. A narrow Owner-only endpoint may add an existing StayProof user as a manager and assign a location. It does not implement invitations or general staff administration.
- POST creation requires an idempotency key. Replays return the original resource ID. Mutations derive organization and scope from the authenticated session rather than trusting request role or organization fields.
- Authorized edits support display information and active/archive lifecycle. Unit relocation is deliberately excluded.

## User workflow

After sign-in and organization selection, choose **Open Properties**. Add a location or choose **Add a single apartment** to create a site and standalone unit together. A location detail page can add buildings, apartments and shared areas. Apartment detail shows type, counts and placement and can add rooms or edit/archive the apartment.

## Validation performed

- Existing baseline before implementation: ESLint, TypeScript and three Phase 1 health tests passed.
- `npm run db:migrate:local`: migrations 0002 and 0003 applied successfully to local D1. Migration 0001 had already been applied.
- A separate empty local D1 state applied migrations 0001 through 0003 successfully, validating the clean-install path as well as the upgraded path.
- `npm run lint`: passed after implementation.
- `npm run typecheck`: passed after implementation.
- `npm test`: five portable tests passed, including health, strict validation and location-scope policy.
- `npm run test:phase3a`: one D1-backed authenticated journey passed. It covered two locations in one company, a building, multiple building units, a standalone unit, a room, a shared area, owner-wide access, explicit location-manager restriction, cross-organization denial, cross-location building rejection, invalid input and idempotent replay.
- `npm run build`: passed with 1,582 modules transformed.
- `npm run build:worker`: passed and detected the expected D1 binding.
- `npm run format:check` and `git diff --check`: passed.

The local integration journey also exercises existing registration, session persistence and organization onboarding. The earlier Phase 2 smoke suite remains available and was not weakened.

## Files

The main additions are migration 0003, `apps/api/portfolio.ts`, `apps/api/adapters/portfolio.ts`, `apps/web/Properties.tsx`, `tests/portfolio.test.ts` and `tests/phase3a.smoke.mjs`. The Worker, workspace, styles, scripts and relevant documentation were updated.

## Portability and capacity

Application-generated text IDs, explicit tenant keys, UTC timestamps and repository contracts carry to PostgreSQL. SQLite composite foreign keys become equivalent PostgreSQL constraints. Keyset pagination limits location lists to 50 records per request. Organization/location/status/name indexes support expected access paths. Before PostgreSQL migration, convert timestamp text to timestamptz and numeric bathroom counts to an approved decimal type.

## Known limits

- There is no invitation or staff-management UI. The narrow manager assignment API requires an existing StayProof user ID.
- Phase 3A UX refinement now exposes display/lifecycle editing for locations, buildings, apartments, rooms and shared areas. Apartment placement and type/count changes remain intentionally restricted by the current contract.
- Archive restrictions currently rely on foreign keys and do not yet consider operational history because later workflow tables do not exist. Cross-site relocation is intentionally unavailable.
- Browser QA is now complete at 360, 390, 768, 1024 and 1440 pixels. See [the UX refinement report](PHASE_03A_UX_REFINEMENT_REPORT.md).
- No production deployment or remote D1 migration was performed.

## Phase 3B recommendation

Phase 3B should add the six persistent inventory kinds, inventory placement, one-record shared facilities and service links. It should reuse this hierarchy and authorization scope. It must continue to exclude inspections, evidence, cleaning, QR, billing and hardware unless separately authorized.

# Phase 3B report

## Outcome

Phase 3B implements a persistent, tenant-scoped inventory foundation for StayProof. Authorized operators can register, find, inspect, edit and archive movable assets, fixtures, condition subjects, consumables, operational checks and shared facilities. Inventory is attached to the Phase 3A property hierarchy; one facility can serve several apartments without being duplicated.

The phase deliberately excludes inspections, evidence uploads, cleaning jobs, QR codes, billing, statistics, BLE and hardware alerts.

## Data model

Migration `0004_inventory.sql` adds:

- `inventory_records` for stable identity, common naming, category, lifecycle and optimistic versioning;
- one detail table for each of the six inventory kinds, preventing a sparse all-purpose record;
- `inventory_placements`, which requires exactly one physical target at location, building, unit, room or shared-area level;
- `facility_service_links`, which records the units served by a facility independently of its physical placement; and
- `inventory_idempotency`, which makes retried creates return the canonical record.

Composite foreign keys and scoped lookups require parents, placements and service targets to belong to the same organization and location. Records are archived rather than deleted. Stable opaque IDs allow later inspections and Guard Lite events to reference the same inventory rather than creating a second catalogue.

## API and authorization

The authenticated API exposes organization-scoped list, create, detail, update and facility-link operations. Every query begins with the server-derived organization membership and permitted location scope. Owners and company managers can operate across their company; location managers can access only assigned locations. Guessed cross-tenant IDs return not found. Mutation permissions are checked server-side, and the API does not accept a client-supplied role or organization as authority.

List responses are intentionally bounded and do not expose serial numbers. Authorized detail responses may return kind-specific fields. Creation validates the chosen placement against the existing property hierarchy. Facility links validate both facility location and target unit location. Create and link operations support idempotency keys, and updates use a record version to reject stale writes.

The inventory contract and repository interface do not import Cloudflare bindings. D1-specific SQL lives in the adapter, preserving a straightforward PostgreSQL repository replacement path.

## User experience

The responsive Inventory workspace provides an overview, search, kind filtering, concise records, adaptive registration fields, hierarchy-aware placement, record detail, editing and archive controls. Facility detail can link one physical facility to multiple apartments. The interface uses the existing StayProof navigation and avoids fabricated operational metrics.

The layout was checked at 360, 390, 768, 1024 and 1440 pixels. The design follows the restrained hierarchy and reduced navigation emphasis described by [Linear's interface refresh](https://linear.app/now/how-we-redesigned-the-linear-ui), while the persistent-asset and location model was compared with the official product descriptions for [Snipe-IT](https://snipeitapp.com/product), [Sortly](https://www.sortly.com/features/mobile-inventory-management/), [Guesty multi-unit properties](https://help.guesty.com/hc/en-gb/articles/9362394020893-Setting-up-a-multi-unit-property), and [Breezeway operations](https://www.breezeway.io/operations).

## Validation

- Fresh local D1 migration: migrations 0001 through 0004 applied successfully.
- `npm run test:phase3b`: passed one D1-backed end-to-end suite covering all six kinds, the PlayStation/room/generator scenarios, multi-unit facility links, stable identity, archive filtering, idempotent replay, invalid quantities, mismatched locations, owner access, location-manager scope, cross-site denial and cross-tenant guessed IDs.
- `npm run lint`: passed.
- `npm run typecheck`: passed.
- `npm run build`: passed; Vite transformed 1,584 modules.
- `npm run test:phase3b:ui`: browser workflow exercised inventory overview, detail, edit and add-item views at the five target widths without horizontal overflow.

The final regression results and any environment-specific failures are recorded in the pull request and handoff message. No production migration or deployment was performed.

## Capacity and portability

Organization/location/kind/status indexes bound the initial inventory queries for the 5,000-user target. Detail is loaded on demand, and list responses avoid sensitive subtype data. PostgreSQL migration should preserve opaque IDs and API contracts, translate the SQLite checks/composite foreign keys to PostgreSQL constraints, use `timestamptz`, and implement the same scoped repository interface. Query plans and pagination should be benchmarked before significantly larger portfolios.

## Known limits and next phase

- This phase does not collect photos or inspection observations.
- Inventory relocation is not exposed; a later controlled move workflow should preserve history rather than rewriting placement silently.
- Facility service links can be added but not yet retired through the UI.
- Remote D1 still requires an explicitly approved deployment and migration.

The next approved phase should be Phase 4A: versioned inspection templates and immutable inspection instances that reference these stable inventory IDs, with neutral condition observations and no automated blame. It should not add hardware, billing or advanced analytics.

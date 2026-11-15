# Consolidated PRD and architecture update report

## Outcome

The product documentation now defines a multi-location operations and evidence platform while preserving the incremental roadmap. This change contains no schema migration, endpoint, UI or provider implementation.

## Decisions consolidated

- The hierarchy supports a standalone apartment and large multi-building sites.
- Shared equipment has one persistent identity, physical placement and multiple service links.
- Six record kinds remain distinct instead of becoming one giant inventory table.
- Manager visibility is organization-wide or assignment-scoped. Operational personnel receive job or explicit resource scope.
- Cleaning jobs and guest stays have separate lifecycles and evidence context.
- Evidence originals are private and immutable. Derived images, capture metadata and comparisons have explicit trust boundaries.
- Discrepancies are neutral until an authorized investigation records a finding.
- Audit events, correction versions and selective high-risk approval resist silent manipulation without blocking routine work.
- Cloudflare adapters remain replaceable and Guard Lite will reuse the software inventory.

## Resolved inconsistencies

Earlier documents named properties, units and inventory but did not define location/building optionality, shared facilities or assignment-scoped access. The old roadmap placed QR and Guard work before the operational evidence lifecycle was specified. It also mixed broad “inspection” outcomes without separating cleaning from occupancy evidence. The revised model adds those semantics and moves software workflows, private evidence and investigation ahead of hardware.

The 5,000-user target previously lacked an evidence-volume model. The cost document now identifies evidence creation and viewing as primary drivers and gives a clearly labeled sensitivity scenario. PostgreSQL portability now covers IDs, tenant keys, repository adapters, storage keys and staged migration.

## Phase dependencies

Phase 3 establishes hierarchy, scopes and persistent subjects. Phase 4A depends on those subjects for cleaning work. Phase 4B depends on 4A observations and an approved retention policy. Phase 4C adds separate occupancy context and neutral investigation. Phase 5 projects real operational data. Guard Lite begins only after stable inventory and event requirements exist.

## Phase 3 acceptance criteria

1. Create an organization with a location and direct standalone unit without a building.
2. Create a location with buildings, units, rooms and shared areas while enforcing same-organization parents.
3. Create each of the six inventory kinds without unrelated nullable fields.
4. Create one shared facility, one placement and multiple service links without duplication.
5. Assign company and location managers and prove positive and negative list, detail, mutation and count scope.
6. Prove cleaner and supplier personnel cannot gain general portfolio access.
7. Retire and rename hierarchy/inventory records without corrupting historical identity.
8. Apply versioned migrations to empty and supported upgrade fixtures with foreign-key validation.
9. Keep application services independent of raw Cloudflare bindings and provider row shapes.
10. Ship no fake evidence, cleaning, dashboard, QR, billing or hardware behavior.

Phase 3 should be reviewed and authorized through its own implementation prompt. This report does not authorize it.

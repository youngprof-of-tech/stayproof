# Property hierarchy

## Implementation status

Phase 3A implements the hierarchy, shared-area placement, paginated location lists, stable IDs, archive status and backend-enforced company/location scope. Unit relocation is intentionally unavailable because it requires a controlled future workflow. Equipment and facilities remain Phase 3B work.

## Canonical structure

`Organization → Location/Site → optional Building → Unit/Apartment → Room/Zone`

A location is an operational site or portfolio grouping with a timezone. A building is optional. A unit may sit directly under a location, supporting one-apartment operators and estates without formal buildings. Rooms/zones belong to units. Shared areas belong to a location or building rather than being invented as units.

External booking listings are references to units, not hierarchy parents. One unit may map to several listing platforms while retaining one StayProof identity.

## Invariants

- Every node belongs to one organization and its parent belongs to the same organization.
- A unit has exactly one placement path, either through a building or directly through a location.
- Names need only be unique within the relevant parent. IDs remain stable after rename.
- A node with operational history is retired, not hard-deleted.
- Moving a unit is a high-risk, audited operation because it changes authorization and reporting scope.
- The simplest valid portfolio is one organization, one location and one direct unit.

## Shared equipment and facilities

A generator, water system, gate, lift, pool or shared router is one facility record. Its placement records where it physically resides. Service links record the locations, buildings, units or shared areas it supports and may include effective dates. An inspection or service event references that persistent identity.

Never duplicate a generator once per apartment. A comparison or dashboard can expand its service relationships at read time without changing ownership.

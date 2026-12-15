# Database design

This document combines the implemented foundation with later target models. D1 and Drizzle are the first adapters. Domain IDs, repositories, timestamps and migrations remain portable to PostgreSQL.

Phase 3A migration `0003_property_hierarchy.sql` implements locations, buildings, units, rooms, shared areas, explicit membership scopes, location assignments and portfolio idempotency. Phase 3B migration `0004_inventory.sql` implements the common inventory identity, six kind-specific detail tables, scoped placements, facility service links and inventory idempotency. Later workflow families remain specifications only.

## Conventions

- Use application-generated opaque text IDs and UTC ISO timestamps.
- Store `organization_id` on every tenant-owned row and validate parents inside that organization.
- Retire referenced operational records instead of deleting them.
- Use explicit foreign keys, optimistic versions and idempotency keys.
- Africa/Lagos is the default display timezone, never a replacement for UTC.

## Table families

| Family        | Intended records                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------- |
| Identity      | existing users, accounts, sessions and verification tokens                                                            |
| Access        | organizations, memberships, role, location and job assignments                                                        |
| Portfolio     | locations, buildings, units, rooms, shared areas and listing references                                               |
| Inventory     | common inventory identity plus separate asset, fixture, condition, consumable, operational-check and facility details |
| Relationships | inventory placements and facility service links                                                                       |
| Turnover      | cleaning jobs, template versions/items, inspections, observations and submissions                                     |
| Occupancy     | lightweight stay references and guest issue reports                                                                   |
| Evidence      | originals, derived variants and processing state                                                                      |
| Investigation | discrepancies, events, findings and resolutions                                                                       |
| Maintenance   | technician profiles/scope, asset-linked jobs, events and private repair evidence                                      |
| Governance    | append-only audit events and pending high-risk changes                                                                |

`inventory_records` holds shared identity fields only. Kind-specific fields belong in one matching detail table. Observations reference persistent records and never clone them. A shared facility has one identity and several service links. Placement describes where it is. Service coverage describes what it supports.

Locations own buildings, standalone units and shared areas. A unit has either a building parent or a direct location parent. Rooms belong to units. Parent and service-link targets must share the organization.

## Workflow integrity

Cleaning jobs and occupancy references use distinct state machines. Final inspections are immutable except through linked correction versions. Evidence attaches to an authorized observation or issue. Discrepancies begin as neutral observations. Findings record conclusions separately and never infer cleaner or guest fault from a difference alone.

## Index and migration plan

- Unique membership per organization and user.
- Composite tenant indexes beginning with `organization_id`.
- Location/status indexes for portfolio and jobs.
- Subject/stage/time indexes for comparisons.
- Unique idempotency key per organization and operation family.

Dashboard totals are projections from authoritative records and expose freshness. Migrations are ordered, immutable after deployment and tested against empty and upgraded fixture databases. Prefer expand, backfill, switch and contract. D1 batch atomicity must be tested per workflow.

## Phase 4A cleaning operations

Migrations `0005_cleaning_operations.sql` and `0006_cleaning_submission_tenant_key.sql` add cleaner profiles and optional cleaning companies; checklist templates, immutable versions and ordered stage-aware items; cleaning jobs with server timestamps and optimistic versions; job-item snapshots with stable inventory references; and append-only submissions, reviews and lifecycle events.

Composite tenant keys and queue indexes bound manager and cleaner queries. Stable text IDs, ISO timestamps and explicit checks remain portable. A PostgreSQL adapter can use JSONB and full transactions without changing application contracts.

## Phase 5B maintenance accountability

Migration `0012_maintenance_accountability.sql` adds dedicated maintenance worker/location scope, asset-linked jobs, append-oriented job events, original private evidence metadata and idempotency keys. It is additive and preserves existing identity, portfolio, inventory, cleaning, stay and evidence rows. Current job state is versioned; history and evidence are separate records. Shared-facility service relationships remain in Phase 3B tables, so maintenance history points to one persistent facility identity.

## Phase 5C Owner Viewer

Migration `0013_owner_viewer.sql` adds unit-level Owner Viewer grants and append-oriented grant/revoke events. It does not modify the administrative membership role constraint. Active grants have a partial uniqueness rule per organization, viewer and unit; user-scope and unit-scope indexes keep authorization queries bounded. Revocation retains the grant row, actor and server time so access history is not erased.

## Phase 6A team invitations

Migration `0014_team_invitations.sql` adds scoped invitations, a unique single-acceptance guard and append-oriented invitation events. It is additive and leaves memberships, worker profiles, Owner Viewer grants and their history unchanged. Pending recipient uniqueness prevents conflicting simultaneous invitations in one organization. Only token digests are persisted; raw bearer secrets exist only in the outbound email action URL.

## Phase 6A.1 access security

Migration `0015_team_access_security.sql` adds durable cleaner/location grants, append-oriented staff-access events and database-backed invitation abuse counters. It adds explicit invitation expiry bookkeeping and updates pending uniqueness so an expired invitation cannot permanently block a legitimate re-invitation. Legacy cleaner scope is backfilled only where an existing cleaning-job assignment proves a location relationship; ambiguous profiles receive no new assignable scope and require an administrator review. No cleaner, job or historical record is deleted.

The migration is additive and indexed by organization, user and active location. Fresh installation through migration 0015 and upgrade from migration 0014 both pass `PRAGMA foreign_key_check`. Rollback is operational: redeploy the preceding Worker and restore the verified pre-migration D1 backup if required; the new tables and nullable column are not destructively removed in place.

Migration `0016_invitation_token_transitions.sql` adds a durable, unique transition claim for each invitation token and action window. Acceptance, resend and revocation must claim the current token before changing invitation state. A short resend-window claim additionally makes concurrent resend requests deterministic even when one request observes the token produced by another. The table is additive, contains no raw bearer tokens and does not alter existing invitations or memberships.

## Phase 6B evidence lifecycle and reports

Migration `0017_evidence_privacy_reports.sql` adds immutable report snapshots/access events plus retention policies, preservation holds and lifecycle request/event histories. A snapshot stores a canonical manifest and digests in D1 while the PDF stays in private R2. Existing evidence rows and object keys are reused by reference and never rewritten. Automatic deletion is database-constrained to disabled pending policy approval.

## Phase 6C physical identity

Migration 0018 keeps `inventory_records` as the permanent asset identity and adds replaceable QR labels, append-oriented label events, per-asset verification requirements and attributable verification observations. A partial unique index enforces one current label per asset. Lookup uses a unique SHA-256 token digest; plaintext printable material is not persisted. Future BLE assignments must reference the same inventory identity through their own replaceable association history.

Migration 0020 adds five-minute, one-time QR identification grants bound to actor, tenant, asset, current label and workflow context; an operation idempotency ledger; and immutable verification completeness/requirement snapshots. It is additive and does not rewrite migrations 0018 or 0019. Identification grant secrets are returned once and stored only as SHA-256 digests. Conditional D1 batches keep label/review state changes and their audit events atomic.

## Phase 6D Responsible Stay

Migration `0021_responsible_stay.sql` adds tenant programmes, immutable rules versions, participating apartments, per-stay participation snapshots, manual meter observations, manager reviews, append-oriented events and bound idempotency records. Existing guest stays, inspection evidence, inventory, discrepancies and QR observations are referenced rather than copied. Partial unique indexes prevent duplicate reward approval and fulfilment records.

## Phase 6E offline reliability

Phase 6E adds no server schema migration. Browser IndexedDB records are disposable delivery aids rather than the system of record. They carry the existing server resource IDs, optimistic versions and idempotency keys; accepted data continues into the existing append-oriented D1 tables and private R2 evidence objects.

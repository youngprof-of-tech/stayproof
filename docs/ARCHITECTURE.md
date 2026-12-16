# StayProof architecture

## System shape

StayProof remains a modular monolith. A React/Vite client calls a same-origin Cloudflare Worker API. The Worker composes application services with D1/Drizzle, Better Auth and future private-storage and notification adapters. This reduces operational complexity while keeping domain rules portable.

```mermaid
flowchart LR
  UI[React client] --> HTTP[Worker HTTP adapter]
  HTTP --> APP[Application services]
  APP --> AUTH[Identity and authorization ports]
  APP --> DATA[Repository ports]
  APP --> FILES[Private evidence storage port]
  APP --> NOTICE[Notification port]
  APP --> DEVICE[Future hardware event port]
  DATA --> D1[(D1 / SQLite)]
  FILES -. future .-> R2[(Private object storage)]
  DEVICE -. later .-> HW[Gateway and tag adapters]
```

Business logic must not accept a Cloudflare binding or database row shape directly. HTTP adapters validate requests and obtain authenticated identity. Application services enforce authorization and invariants. Infrastructure adapters translate ports to providers.

## Domain boundaries

- **Identity and tenancy** owns users, organizations, memberships and sessions.
- **Access scope** owns organization roles, location assignments and job assignments.
- **Portfolio** owns locations, buildings, units, rooms, shared areas and listing references.
- **Inventory** owns assets, fixtures, condition subjects, consumable definitions, operational-check definitions and facilities.
- **Turnover** owns cleaning jobs, assignments, inspection instances, template versions, submission and review.
- **Occupancy condition** owns lightweight stay references, guest issue reports and pre/post-stay comparisons.
- **Evidence** owns private originals, derived variants, metadata and authorized delivery.
- **Discrepancy** owns observations under investigation, findings and resolutions.
- **Responsible Stay** owns optional programme rules, per-stay participation snapshots, meter observations and external-reward review history while referencing Occupancy, Evidence, Inventory and Discrepancy identities.
- **Maintenance basics** owns facility/asset service observations and work history at the depth approved for Phase 5.
- **Guard Lite** later associates devices and events with Inventory records. It has no duplicate asset catalog.

Boundaries may share one database and deployment. They communicate through stable IDs and application contracts, avoiding premature services.

## Hierarchy and inventory relationships

```mermaid
erDiagram
  ORGANIZATION ||--o{ LOCATION : operates
  LOCATION ||--o{ BUILDING : contains
  LOCATION ||--o{ UNIT : may_contain_directly
  BUILDING ||--o{ UNIT : contains
  UNIT ||--o{ ROOM : subdivides
  LOCATION ||--o{ SHARED_AREA : owns
  BUILDING ||--o{ SHARED_AREA : owns
  UNIT ||--o{ LISTING_REFERENCE : maps_to
  ORGANIZATION ||--o{ INVENTORY_RECORD : owns
  INVENTORY_RECORD ||--o{ INVENTORY_PLACEMENT : placed_at
  INVENTORY_RECORD ||--o{ FACILITY_SERVICE_LINK : serves
  UNIT ||--o{ CLEANING_JOB : receives
  UNIT ||--o{ OCCUPANCY_REFERENCE : hosts
  INSPECTION ||--o{ OBSERVATION : records
  OBSERVATION ||--o{ EVIDENCE_ITEM : supports
```

Every tenant row carries `organization_id`, even when it can be reached through another tenant row. This supports bounded authorization queries and PostgreSQL row-level security later. Parent IDs must resolve inside the same organization. Units may reference either a building or a location-level standalone placement. Database constraints and service validation enforce exactly one valid parent strategy.

Inventory uses separate subtype tables or focused entities for fields that differ materially. A shared facility is owned once and linked through service relationships. Placement describes where a record physically resides. Service links describe what it supports.

## Authorization flow

1. Validate the authenticated server-managed session.
2. Resolve organization membership from the session user. Ignore claimed roles from the client.
3. Load the requested resource with organization scope in the query.
4. Resolve company-wide capability, location assignment or job assignment as required.
5. Enforce operation-specific policy and resource state.
6. Write business data and its audit event atomically where the provider permits.

Authorization helpers should return a scope object containing organization, permitted locations and relevant assignments. Repositories accept this scope or explicit organization/location keys. They do not expose unrestricted `findById` methods to request handlers.

## Evidence processing

The API creates an upload intent after authorization and size/type validation. Private storage receives the original under an opaque key. A trusted processing job validates decodability, strips unsafe metadata from derivatives, creates square thumbnails and optimized display variants, and records dimensions, digest and completion state. The source remains unchanged.

Evidence records store trusted server receipt time, optional device-reported capture time, timezone/offset metadata and source. Comparisons join observation stages rather than mutating images. Delivery uses authorized, short-lived access or a streaming endpoint. Failed processing and missing required evidence are explicit states.

Offline drafts remain client-local until submission. Every mutation uses an idempotency key. The server returns the canonical result for a replay. Conflicts produce a reviewable response instead of last-write-wins replacement.

Phase 6E centralizes those drafts in versioned IndexedDB stores for account-scoped drafts, queued JSON mutations, queued private media and a cross-tab synchronization lease. Synchronization is event/manual driven rather than polled. Stable idempotency keys survive lost responses; current server authorization and optimistic versions decide acceptance. See [Offline synchronization architecture](OFFLINE_SYNC_ARCHITECTURE.md).

Phase 6E.1 adds renewable global and per-operation leases, startup recovery for abandoned claims, stable user-ID scoping and abort-on-identity-change. Successful operations shed sensitive local payloads immediately. A minimal service worker caches only the public shell and static assets; API data, credentials and private evidence remain network-only.

Phase 7A.1 narrows that service worker to an explicit navigation/public-asset allowlist and rejects private/no-store responses. Deployment assets declare security and immutable-cache headers separately from API no-store headers. Capacity tooling is intentionally external to domain services, and production monitoring consumes provider metrics without placing guest data, tokens, QR payloads or evidence identifiers in logs.

## Audit and change model

Operational tables may update current state, while append-only audit events record actor, organization, scope, action, target, request correlation, server time and safe change metadata. Evidence and approved baselines use versioned corrections. High-risk requests may create a pending change reviewed by a different authorized user when policy requires it. See [Change management](CHANGE_MANAGEMENT.md).

## Deployment and evolution

Cloudflare is the initial adapter set, not a domain dependency. D1 free-tier constraints do not define the architecture. Separate development, staging and production bindings. Use version-controlled migrations, staged indexes and backward-compatible expand/migrate/contract releases.

PostgreSQL migration replaces repositories and migrations while preserving domain IDs, API contracts and authentication continuity. Private file keys remain provider-neutral. Future Guard Lite ingestion enters through a device-event adapter, validates device identity and emits normalized observations linked to existing assets.

The practical cutover is expand/export/import/verify/switch: freeze writes, export a consistent D1 snapshot and R2 inventory, create PostgreSQL tables in dependency order, import stable IDs and UTC timestamps, rebuild indexes, verify counts/foreign keys/tenant samples/digests, dual-read in a controlled staging window, then switch repository bindings. PostgreSQL transactions and optional row-level security strengthen—but never replace—application authorization. DNS and authentication continuity require a separately approved cutover and rollback window.

Authentication remains an edge adapter: Better Auth owns tokens and sessions, while `TransactionalEmailProvider` and the Turnstile validation service expose standard TypeScript/Web contracts. The Worker supplies D1, Resend and `waitUntil`; application and portfolio rules do not import those providers.

## Known risks

- D1 lacks general interactive transactions. Batch atomicity and state-machine design must be verified for each multi-write workflow.
- Deep hierarchy filters can produce expensive joins. Store tenant and scope keys explicitly and benchmark query plans.
- Evidence storage, processing and egress can dominate cost.
- Offline synchronization introduces duplicate and conflict risks.
- Audit append-only behavior is an application and access-control property unless later strengthened with external anchoring.
- Expanded scope can create unusable workflows. Phase prompts must preserve simple defaults and test the one-apartment path.

## Phase 4A turnover implementation

The turnover boundary is implemented behind `apps/api/cleaning.ts` and `apps/api/adapters/cleaning.ts`. HTTP routing authenticates the session, then the adapter resolves organization membership, manager location scope or exact cleaner assignment before every query. UI code receives only scoped jobs and never supplies authorization roles.

Checklist template versions are immutable item sets. A job stores the selected version ID and copies item labels, stages, requirements and stable inventory references into `cleaning_job_items`. Later template edits cannot change historical work. Submissions store append-only snapshots; reviews and lifecycle events remain separate attributable rows.

Phase 4B can attach private evidence to stable job, job-item/observation and submission identities without replacing inventory or changing this lifecycle. Phase 4A deliberately contains no file input or storage binding.

## Phase 6B report and lifecycle boundary

The Worker report adapter queries existing domain tables, creates a canonical immutable manifest and renders a bounded PDF with `pdf-lib`. D1 holds report identity, authorization scope, digests and events; private R2 holds the PDF. No public object URL or rendering service is introduced. The storage port remains provider-neutral, and report/lifecycle business rules do not depend on Cloudflare request objects.

Retention policies, holds and lifecycle requests are control-plane records. Destructive execution is intentionally absent, allowing later PostgreSQL/alternative-storage implementations to preserve the same review and idempotency contracts.

## Phase 5B maintenance implementation

`apps/api/maintenance.ts` owns provider-neutral validation and `apps/api/adapters/maintenance.ts` owns D1 and private-storage translation. The HTTP adapter authenticates first, then resolves manager organization/location scope or the technician's active profile, location and exact assignment. The React workspace receives only scoped jobs.

Maintenance jobs reference an existing asset, fixture or facility ID. Optimistic state transitions update the current record, while every action and evidence receipt appends attributable history. Technician submission and functional-test recording remain distinct from manager verification. R2 object keys are opaque and evidence delivery reauthorizes the parent job before reading the original.

## Phase 5C Owner Viewer implementation

`apps/api/adapters/owner-viewer.ts` owns the D1/private-storage read model for property-owner oversight. Viewer scope comes from active unit grants rather than organization membership or browser claims. Manager grant management reuses existing owner/admin/manager location scope, while viewer queries accept only the resolved unit IDs and bounded limits.

The owner dashboard is a sanitized projection over existing portfolio, inventory, cleaning, stay, discrepancy and maintenance records. It does not create a parallel operational model. Evidence delivery reauthorizes the active grant and exposes only stored thumbnail/display variants for approved workflows; opaque R2 keys and originals remain private.

## Phase 6A team invitation implementation

`apps/api/team-invitations.ts` defines provider-neutral invitation inputs and access contracts. `apps/api/adapters/team-invitations.ts` translates those contracts to D1 and the existing transactional-email port. Acceptance provisions the existing cleaner profile, maintenance worker/location or Owner Viewer grant records instead of creating parallel memberships.

Bearer secrets use 256 bits of Web Crypto randomness. D1 stores only their SHA-256 digest. Acceptance uses conditional writes plus a unique acceptance guard so revocation, expiry, replay and concurrent requests cannot create two logical grants. Resend rotates the digest before delivery, immediately invalidating the previous link.

Phase 6A.1 makes every role-provisioning statement depend on the same accepted guard row and revalidates live recipient, resource and inviter authority at acceptance time. Cleaner location authorization lives in `cleaner_location_access`; cleaning reads and assignments require both an active profile and active location access. Team queries apply manager scope in SQL before aggregation, ordering and limits. `staff_access_events` records append-oriented scope and deactivation changes without deleting operational history.

These rules remain in provider-neutral service contracts. The D1 adapter implements the conditional SQL guard; a future PostgreSQL adapter can preserve the same contract with a database transaction and row locking. Secure Location Manager invitations remain deferred because the current organization-membership model cannot atomically create a restricted manager without a transient broad membership.

## QR physical identity boundary

QR generation and decoding remain provider-neutral application functions. The browser creates and decodes images locally with open-source libraries; the Worker authorizes opaque-token resolution and records observations in D1. Printed `SPQ1` payloads are hostname-independent, so a custom domain, PostgreSQL migration or alternative hosting provider does not require replacing labels. Future BLE devices associate with the same permanent inventory record rather than replacing QR or inventory identity.

## Phase 6D Responsible Stay boundary

`apps/api/responsible-stay.ts` defines provider-neutral inputs and `apps/api/adapters/responsible-stay.ts` translates them to D1. The module references existing stay, inspection, discrepancy, QR and private-evidence identities; it does not own duplicate inventory, photographs or booking records. Rules are immutable versions and each participating stay stores the applicable version.

Meter observations record provenance and reliability. Only two reliable readings for the same unit produce measured consumption; unreliable sources remain undetermined. Reward records represent manager decisions and external fulfilment references, never payment execution or financial custody. A future PostgreSQL adapter can preserve these contracts with transactions and row locking.

# StayProof master product requirements

## Product purpose

StayProof helps shortlet companies maintain accountable records of properties, valuable assets, cleaning work, condition evidence and operational changes. StayProof Verify is the software product. StayProof Guard Lite is a later optional hardware-assisted extension that reuses Verify inventory records after physical validation.

StayProof supports one-apartment operators and multi-location portfolios without making the simple case feel enterprise-heavy. It documents observations and review decisions. It does not guarantee theft prevention, authenticate device-reported capture times, or infer fault merely because a change was discovered after a stay or cleaning job.

## Product boundaries

Verify covers organization access, property hierarchy, reusable inventory, inspections, cleaning accountability, guest-stay condition references, discrepancies, incidents and operational visibility. It is not initially a booking engine, full computerized maintenance-management system, payroll product or automatic deduction service.

Guard Lite may later associate supported tags and gateways with the same asset records. BLE observations, door-sensor readings and device-health events remain signals requiring context. Hardware functionality and commercial claims require physical testing.

## Users and access

- **Property manager** is the primary daily user. A company-wide manager operates across the company; a location manager operates only assigned locations. Managers configure properties, coordinate work, review submissions and make attributable approval or correction decisions.
- **Administrative Owner** controls organization governance, sees the whole portfolio and manages high-risk policy. This existing privileged role is not the same as the future Owner Viewer.
- **Owner Viewer** is a separate, implemented read-only oversight identity for a property owner who needs understandable status, evidence and history without operational or governance controls. Staging acceptance remains pending; owners must not share a manager's credentials.
- **Location manager** operates only assigned locations.
- **Cleaner** is the primary mobile field-work user. A cleaner performs assigned jobs, records pre-existing issues, captures required before/after evidence and submits work for manager review. Submission is not approval.
- **Cleaning-company personnel** work through an organization and job assignment while their individual submitting identity remains attributable.
- **Maintenance personnel** are task-focused users who see assigned equipment and work, record the fault, repair activity, parts, evidence and functional-test result, then submit for independent manager verification. Technician completion is not verification.
- **Security personnel** see assigned incidents and later Guard Lite information.

One user may belong to several companies and hold appropriate assignments across several locations. Roles establish capabilities. Organization membership, location assignment and job assignment establish scope. See [Roles and permissions](ROLES_AND_PERMISSIONS.md).

## Physical and commercial model

The hierarchy is Organization → Location/Site → optional Building → Unit/Apartment → Room/Zone. A location is a geographical operating site. A building is a physical structure within a location. A unit is a rentable accommodation. A room or zone is an inspection and inventory subdivision. Third-party booking listings reference units and do not replace them.

A standalone apartment can be represented by one location and one unit without requiring a building. Shared areas belong to a location or building. See [Property hierarchy](PROPERTY_HIERARCHY.md).

## Inventory model

The product distinguishes reusable records with different behavior:

- Assets are durable movable items such as televisions, consoles, appliances and furniture.
- Fixtures are attached items such as mirrors, locks, taps and cabinets.
- Condition subjects represent surfaces or areas such as walls, floors, bathrooms and upholstery.
- Consumable definitions and stock observations cover replaceable supplies without treating each unit as a serialized asset.
- Operational checks capture service state such as Wi-Fi, water, electricity or air conditioning.
- Facilities represent shared equipment and common infrastructure such as generators, pumps, gates, CCTV and pools.

Permanent records persist across inspections. An observation records condition at a point in a workflow. Evidence attaches to the observation. Photographs never create replacement asset records.

Shared facilities have one persistent record at their owning location or building. Explicit service links identify the buildings or units served. Phase 3 includes basic identity, condition and service relationships. Maintenance depth stays limited until Phase 5.

## Core workflows

### Portfolio setup

An authorized owner or manager creates locations, optional buildings, units and rooms. The interface offers a fast path for a single standalone apartment. Authorized users add shared areas, reusable assets, fixtures, facilities and reference-condition records.

### Cleaning turnover

A job moves through assigned, arrived, before-inspection complete, cleaning in progress, after-inspection complete, submitted, reviewed and approved/correction/investigation states. A cleaner submission is attributable work evidence. Manager approval creates the approved guest-ready baseline only when configured requirements pass. See [Inspection and turnover](INSPECTION_AND_TURNOVER.md).

### Guest-stay condition

A lightweight occupancy reference links a unit, expected period and optional external booking reference. The system compares the approved pre-arrival baseline, guest-reported initial issues and post-checkout observations. Guest-stay inspections remain distinct from cleaning inspections. Discovery timing does not determine responsibility.

### Discrepancy and investigation

Authorized staff can open a discrepancy for missing assets, damage, incomplete work, equipment failure, shared-facility fault or unexpected evidence changes. Records distinguish observation, allegation, investigation, finding and resolution. Findings may be supported or inconclusive. The system preserves unverified intervals and never automatically labels a person at fault.

### Maintenance accountability

After inventory, assignment and private-evidence foundations exist, an authorized manager can report a fault against the persistent asset or facility record and assign maintenance work. The technician records the fault observed, before-repair evidence, work performed, parts replaced, after-repair evidence, functional test result, submission time and optional cost/receipt. A manager separately reviews and verifies, disputes or requests correction. A photograph documents appearance; it does not conclusively prove that equipment functions.

Maintenance history is chronological and attributable: report, assignment, technician updates, evidence receipts, test result, submission and manager decision retain actor and server time. A generator serving several apartments remains one facility with service links, and every maintenance event attaches to that one identity.

## Evidence requirements

Evidence is private and authorization-scoped. Preserve originals in private storage. Generate square thumbnails and optimized display variants. Present before and after evidence together with stage, actor, server receipt time, device-reported capture time and timezone. Render display overlays without modifying originals. Support multiple photographs, explicit missing-photo states, enlargement, zoom, navigation and a historical timeline. See [Evidence and comparison](EVIDENCE_AND_COMPARISON.md).

For Nigerian locations, display time in Africa/Lagos unless the location has another IANA timezone. Store server receipt time independently from the optional device capture time and its provenance.

## Dashboard requirements

The authenticated product is a Property Manager Workspace. Its first questions are: which properties am I responsible for, what needs attention, what was completed, what awaits my verification, which assets or facilities are faulty, and what history can I review? Managers see only authorized locations. Until the relevant records exist, the workspace shows the real property hierarchy only and does not simulate those operational answers.

Future dashboards support filters by location, building, unit and date and show truthful operational states for shared equipment, upcoming turnovers, cleaning reviews, guest-ready units, incomplete inspections, discrepancies, incidents, maintenance issues and assigned personnel. The future Owner Viewer gets a simpler read-only oversight view rather than the manager's operational dashboard. Empty states must never fabricate counts, assets, jobs or alerts.

## Accountability interaction model

Operational interfaces distinguish assigned, in progress, submitted, reviewed, verified/approved, and disputed/needs-correction states. Reusable activity history shows actor, action, property or equipment, trusted server time, supporting evidence and verification state. Device-reported time remains separately labelled. Separate identities are required so the audit trail never depends on shared credentials.

## Security and integrity

All sensitive operations require authenticated server-side authorization. Audit events are append-oriented and attributable. Historical evidence is not silently overwritten. Corrections are versioned. High-risk actions such as evidence removal, asset retirement, assignment expansion and sensitive exports may require configured independent review and notification. Routine inspection submission does not require two-person approval. See [Security](SECURITY.md) and [Change management](CHANGE_MANAGEMENT.md).

## Non-functional requirements

- Mobile-first operation on entry-level Android devices with large targets, minimal typing and accessible controls.
- Safe offline drafts for inspection workflows, with explicit sync state, idempotency keys and conflict handling.
- Stable IDs, versioned migrations, bounded queries and composite tenant/scope indexes.
- Provider boundaries for database, private storage, notifications, authentication and hardware.
- Optimized images, thumbnails and lazy loading to control bandwidth and storage.
- Tested exports, restore rehearsals and a credible D1-to-PostgreSQL path.
- Approximately 5,000 registered users initially, with measurements guiding growth to 20,000+.

## Delivery status and roadmap boundary

Phases 0–2 established documentation, engineering foundation, authentication, organizations and foundational Owner access. Expanded future requirements do not reclassify that completed work. Each later coding phase needs a limited implementation prompt and measurable acceptance criteria. See [Roadmap](ROADMAP.md).

The approved forward sequence is Phase 6A.1 operational closure; Phase 6B evidence privacy, configurable retention controls and authorized accountability exports; Phase 6C QR identification linked to permanent inventory; Phase 6D optional Responsible Stay validation; Phase 6E offline and field reliability; Phase 7A production readiness; Phase 7B Guard Lite simulation; and Phase 7C physical hardware integration. QR scanning records an attributable observation but does not prove physical presence. Responsible Stay does not introduce a wallet, automatic bank transfer or booking engine. Guard Lite remains simulation-only until a separately approved physical pilot.

Phase 6B software development and isolated validation may proceed without a purchased email domain. Domain verification, real external mail, authenticated staging acceptance, privacy/legal approval and commercial readiness remain mandatory Phase 7A gates and must never be inferred from local automation.

Phase 6C adds optional QR labels to existing durable inventory identities. A label identifies a candidate record inside cleaning, stay-inspection and maintenance contexts, while a separate attributable observation records reported presence, condition, serial comparison, evidence and review. QR scanning is never represented as proof of physical presence, authenticity, location, responsibility or function.

Phase 6D adds an optional, disabled-by-default Responsible Stay pilot to existing guest stays. Managers may version reasonable participation rules, record voluntary agreement, reuse inspection/inventory/QR/discrepancy evidence, record apartment-specific manual meter observations and approve bounded rewards for fulfilment outside StayProof. Shared, invalid, missing, outage-affected or generator-affected readings remain undetermined. The feature does not create guest accounts, booking scope, automatic liability findings, payments, wallets or verified savings claims.

Phase 6E adds device-local reliability for field observations and pending private uploads. Device-only work is labelled explicitly and never treated as a server submission. The server remains authoritative for current access, assignment, workflow state, asset placement, QR label status, final submission and approval. Conflicts are retained for review; stale device data never silently overwrites operational history.

Phase 7A is split into domain-independent technical readiness (7A.1) and product-owner/external operational acceptance (7A.2). A custom domain is not required to audit security, validate migrations and recovery, measure local/staging capacity, prepare monitoring or produce deployment runbooks. Domain purchase, DNS, verified external email, legal/privacy approval, physical field testing and commercial authorization remain 7A.2 gates and cannot be inferred from automation.

## Product-level acceptance gates

- Automated tests deny cross-organization, unauthorized cross-location and unauthorized job access for supported roles.
- A one-apartment owner can create their hierarchy without creating a building and can later expand it without data replacement.
- A shared generator has one record and can identify every building or unit it serves.
- Repeated submission with the same idempotency key creates one logical job, inspection or observation.
- A manager can trace an approved guest-ready baseline to job, inspections, observations, evidence, actors and server receipt times.
- Before/after comparison never alters originals and clearly distinguishes server time from device-reported time.
- An investigation preserves prior observations, evidence and unverified intervals and supports an inconclusive result.
- A location manager cannot access another location without an explicit assignment.
- Before commercial pilot, export and restore are rehearsed and measured. Before Guard Lite claims, representative physical tests establish detection, false-alert, latency and recovery results.

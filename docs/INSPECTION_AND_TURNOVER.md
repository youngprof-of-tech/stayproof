# Inspection and turnover

## Cleaning lifecycle

`draft → scheduled → assigned → in_progress → submitted → reviewed → closed`

Cancellation and correction are explicit transitions. A cleaner sees only assigned jobs and minimum required unit context. A versioned template is snapshotted onto the job so later template edits do not reinterpret completed work. Each checklist item identifies its record kind, result type and evidence requirement.

Offline drafts remain local until synchronized. Mutations carry idempotency keys. The API returns canonical state for retries and a conflict response for stale versions. Final submission validates required observations before transitioning. Review may accept, request correction or open a neutral discrepancy.

## Guest-stay lifecycle

An occupancy reference records only the minimum identifiers and dates needed to compare authorized pre-stay and post-stay condition. It is not a cleaning job and does not imply a booking or billing system. Guest-reported issues attach to this lifecycle and are visible only to appropriately scoped users.

## Investigation

A difference can open a discrepancy with links to subjects, observations and evidence. Investigation events append notes and requested actions. Findings and resolutions are separately authorized. Missing evidence, changed condition and failed operational checks are facts. Responsibility remains undetermined until an authorized finding states it.

Inspections do not create inventory. They observe persistent assets, fixtures, room-condition subjects, consumables, checks or shared facilities.

## Implemented Phase 4A workflow

Managers create versioned apartment or room-type checklists, add an existing verified StayProof account as a cleaner, and schedule a unit job. Each job snapshots its template version. Cleaners see only assigned jobs and work through before, during and after stages.

The implemented lifecycle is `scheduled` or `assigned` → `in_progress` → `submitted` → `reviewed` → `closed`, with `correction_requested` → `in_progress` → resubmission and explicit cancellation before submission. Server policy rejects invalid transitions and stale versions. Submission never approves work.

Conditions and exceptions remain observations against job-item snapshots and may retain stable inventory references. Every submission, correction, review and transition remains attributable.

Before contacting the server, the cleaner UI stores the latest unsynchronized checklist mutation under a user/organization/job-scoped local key. It labels local, synchronizing and synchronized states, offers retry, and never claims an offline submission succeeded. No token, password or photograph is stored.

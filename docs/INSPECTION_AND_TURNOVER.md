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

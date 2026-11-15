# Change management

StayProof separates current operational state from historical truth. Normal state changes update the current record and append an audit event. Submitted evidence, approved baselines, findings and other consequential records use versioned corrections.

## Event requirements

Record the actor, effective organization/scope, action, target, server time, correlation ID, reason where required and a safe summary of changed fields. Never log credentials, session material or full private media. Automated actions identify the service actor and initiating request.

## Approval policy

High-risk changes may enter `pending`, then be approved or rejected by a separately authorized reviewer. Candidate actions include ownership transfer, sensitive role grant, cross-location move with history, evidence removal, retention-policy reduction and bulk export. Organization policy may require separation of duties. Routine job edits and correction requests should remain fast and audited.

## Corrections, retirement and recovery

A correction references the superseded version and preserves both. Retired locations, inventory and users remain interpretable in history. Hard deletion is reserved for approved privacy/retention procedures with audit-safe tombstones where legally allowed.

Deploy schema changes through reviewed migrations and expand/migrate/contract releases. Backups require restore rehearsal. Security incidents preserve evidence, contain access, rotate affected credentials, assess notifications and document recovery. No control is described as making sabotage or fraud impossible.

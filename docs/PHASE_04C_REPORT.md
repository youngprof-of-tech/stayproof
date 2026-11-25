# Phase 4C implementation status — work in progress

Branch: `phase-4c/guest-condition-investigation` (based on verified Phase 4B head).
PR: #15 (draft; must not be merged or deployed).

## Currently committed

- Additive D1 migration `0009_guest_stay_condition.sql` for lightweight stays, actor-attributed events, arrival/checkout observations, discrepancies, investigation events and idempotency.
- Manager-scoped D1 service and authenticated API routes for creation, listing, stay transitions, observations and investigation decisions.
- Initial manager-facing Stays & Issues interface and smoke-test scaffold.
- No changes to existing Phase 4A cleaning or Phase 4B R2 evidence storage.

## Verified status

- Earlier Phase 4B CI passed before this branch.
- Phase 4C GitHub Actions validation is **failing at `format:check`** as of this draft. Subsequent lint, type, unit and build steps have not yet executed on this branch.
- No Phase 4C runtime/browser test has been verified. No staging or production deployment was performed.

## Mandatory unfinished work

1. Run Prettier on changed files, fix formatting CI; then run TypeScript, lint, unit, migration and build checks and correct all failures.
2. Execute `npm run test:phase4c` against an isolated Worker with all D1 migrations `0001–0009`.
3. Validate isolated-existing and upgraded D1 databases, including foreign-key integrity and rollback/restore rehearsal.
4. Review idempotency/concurrency around simultaneous overlapping stay creation and audit-event writes.
5. Implement optional checkout-specific evidence observations using existing private storage with strict authorization; Phase 4B originals must remain immutable.
6. Link investigation discrepancies to evidence and earlier verified condition records, with explicit missing/unverified intervals.
7. Improve observation UI to select persistent inventory records with permitted unit context.
8. Verify actual pre-arrival approved baseline semantics, including review timing and whether later corrections can change the baseline.
9. Run real browser/mobile QA and cross-organization/location denial tests, including cleaner-role access restrictions.
10. Review privacy, evidence retention, guest-related data minimization and future production gates.

No Phase 4C completion claim is authorized while the listed gates remain unresolved.

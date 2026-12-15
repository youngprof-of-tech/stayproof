# Phase 6D.1 security remediation report

Date: 2026-12-15  
Branch: `phase-6d/responsible-stay`  
Base commit: `c871e553dab1594a494a7d3952c9e3ea6f0a446d`  
Pull request: <https://github.com/youngprof-of-tech/stayproof/pull/25>

## Findings and corrections

1. **Programme governance — confirmed and corrected.** The configuration endpoint previously accepted every Responsible Stay workspace role, including location-scoped managers. Configuration now requires the existing administrative `owner` or `admin` role. The dashboard returns `canConfigure`, and non-administrators receive an explanatory read-only panel instead of organization-wide controls.
2. **Consent and rule applicability — confirmed and corrected.** Participation now requires affirmative voluntary agreement and selects the latest immutable rule version applicable at the recorded agreement time. A missing applicable effective window is rejected. Eligibility, reward approval and external fulfilment revalidate the snapshotted agreement and effective window.
3. **Meter integrity — confirmed and corrected.** A reliable opening photograph must belong to the stay's pre-check-in inspection and a reliable closing photograph to its post-checkout inspection. Consumption is measured only when both observations are reliable, identify the same normalized meter, use compatible Wh/kWh units, are chronological and do not decrease. Other combinations remain truthfully `undetermined`.
4. **Reward revalidation — confirmed and corrected.** Eligibility, approval and fulfilment now recheck current inspection, discrepancy and QR-review state. Configured energy targets require a comparable reading pair within the snapshotted target. Fulfilment must exactly match the approved reward type and amount and include an external reference.
5. **Atomic review history — confirmed and corrected.** Review and audit inserts are conditional on the same current status and version as the state transition, inside one D1 batch. A losing concurrent request changes no state and appends neither a successful review nor a successful audit event.
6. **Idempotency and revocation — confirmed and corrected.** A matching participation replay now reloads the target through current tenant and location authorization before returning its identifier. Removing a location assignment immediately prevents replay through an existing session.
7. **Dashboard totals — confirmed and corrected.** Totals now come from a dedicated scoped aggregate query and no longer derive from the 200-row presentation list.
8. **Security CI — confirmed and corrected.** The security integration workflow watches `tests/phase6d.smoke.mjs`, runs `npm run test:phase6d`, and includes pushes to the Phase 6D branch.

No schema change was required. Migration `0021_responsible_stay.sql` remains immutable, and existing participation, review, event and evidence history is preserved.

## Regression evidence

Targeted Phase 6D coverage passed for:

- location-manager configuration denial;
- required voluntary agreement and immutable rule snapshots;
- inspection-phase evidence binding;
- contradictory meter identities and compatible measurement units;
- incomplete condition evidence and reward-term mismatch;
- one winning concurrent review plus exactly one matching review and audit event;
- idempotency replay after location-access revocation;
- totals exceeding the 200-row display limit;
- duplicate reward approval and exact external fulfilment.

Validation executed:

- `npm run test:phase6d` — passed, 1 end-to-end suite.
- `npm test` — passed, 17/17.
- `npm run test:phase6d:ui` — passed at 320, 360, 390, 430, 768, 1024 and 1440 px.
- `npm run format:check` — passed.
- `npm run lint` — passed.
- `npm run typecheck` — passed.
- `npm run build` — passed.
- `npm run build:worker` — passed dry-run with existing D1 and private R2 bindings.

The first UI command used its default `127.0.0.1:8788` origin while the validated local Worker was running on the configured `127.0.0.1:5173` origin and therefore failed to connect. It was rerun with `STAYPROOF_TEST_ORIGIN=http://127.0.0.1:5173` and passed at every configured width. This was a test-origin mismatch, not an application failure.

## Release status

The remediation is implemented and locally validated. GitHub commit, CI and staging status are recorded after those actions complete. Existing Phase 6D human-acceptance, operator-validation, privacy/legal and meter-suitability gates remain pending. No Phase 6E acceptance is implied by this report.

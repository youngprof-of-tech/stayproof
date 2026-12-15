# Phase 6D implementation report

Date: 2026-12-15  
Branch: `phase-6d/responsible-stay`  
Base: `phase-6c/qr-asset-verification` at `7e841e366535a65e1de677fd69b7ad1c9dbeab9a`

## Scope delivered

- Tenant-scoped Responsible Stay programme, disabled by default.
- Versioned rules, participating apartments, effective dates and bounded reward terms.
- Voluntary participation linked to existing guest stays without guest accounts or booking scope.
- Optional manual meter observations with explicit reliability states and existing private stay evidence references.
- Undetermined consumption for missing, invalid, disputed, shared-meter, outage or generator-affected readings.
- Manager review workflow from pending through disputed, approval and externally recorded fulfilment.
- Eligibility guard for incomplete check-in/checkout evidence, unresolved discrepancies and failed/incomplete QR functional observations.
- Unique reward approval/fulfilment history and optimistic concurrent transitions.
- Responsive manager dashboard based on actual records.

Migration `0021_responsible_stay.sql` is additive. It does not modify inventory, stay, evidence, QR or prior migration history. Permanent inventory and private R2 objects are reused by ID; no evidence object is copied or made public.

## Security and accountability

Every query derives the organization and manager scope from the authenticated session. Company managers see their organization; location managers see assigned locations only. Cross-organization and out-of-scope IDs return non-disclosing responses. Programme rules are snapshotted per participation so later changes are not retroactive.

Reliable readings require an existing private photograph authorized through the same stay. The application stores server recording time separately from staff-supplied capture time. Meter data and photographs are observations, not authenticated proof of consumption or guest responsibility.

Reward approval is limited to the snapshotted type and maximum. External fulfilment requires a reference and never invokes a payment provider. No wallet, transfer, stored balance or financial custody exists.

## Design review

Public references reviewed:

- Airbnb's public guest ground-rule guidance informed the emphasis on disclosed, reasonable expectations and communication rather than hidden or retroactive rules.
- Google Nest energy-history guidance informed the separation of measured history from estimated savings; StayProof does not present hypothetical savings as verified.
- GOV.UK Design System form and status-tag guidance informed plain labels, explicit statuses, accessible native controls and non-colour-only state text.

No proprietary layout or asset was copied. The workspace reuses the StayProof card, form, status, mobile navigation and truthful-empty-state patterns.

## Validation status

Completed locally:

- Core unit/security suite: 17/17 passed.
- Phase 2, 2B, 3A, 3B, 4A, 4B, 4C, 5A, 5B, 5C, 6A, 6B, 6C and 6D API/workflow suites passed.
- Phase 6C bulk PDF passed for 10, 50 and 100 labels.
- Phase 6D negative coverage passed for disabled programme, cross-organization access, stale/mismatched idempotency, immutable rule versions, reliable readings without evidence, shared-meter uncertainty, incomplete condition evidence, concurrent review transitions and duplicate reward approval.
- Phase 3B–6D responsive suites, navigation and general UI QA passed at their configured widths from 320 through 1440 px.
- TypeScript, ESLint, Prettier, frontend production build and Worker dry-run passed.
- Upgraded and fresh isolated D1 databases both applied 21 migrations and returned no foreign-key violations.

Phase 6A initially ran under the isolated local fast path, which intentionally omits email capture. It was rerun with `LOCAL_AUTH_FAST_PATH=false` and the existing private capture key; verification and invitation lifecycle passed without exposing the key. This was a test-mode mismatch, not an application failure.

## GitHub and staging release

- Implementation commit: `e0ee0d5eb914870c20f488a1fb33ef129d799b7f`.
- Draft pull request: <https://github.com/youngprof-of-tech/stayproof/pull/25>, targeting `phase-6c/qr-asset-verification`.
- GitHub Actions: StayProof validation, Phase 4C integration and Security workflow integration all passed for the implementation commit.
- Staging URL: <https://stayproof-staging.stayproof-ng.workers.dev>.
- Previous Worker version: `61fcd1b0-49c5-4ac2-a4da-497b1eb5eb97`.
- Deployed Worker version: `a3797df4-a981-4346-a472-4e1008a162d4`.

Before migration or deployment, the existing remote D1 database was exported to `.wrangler/backups/phase6d-predeploy-2026-12-15.sql`. The 82,244-byte export has SHA-256 `8AA10DA0B76161951A35AFC365FE0130D8E363B2934BC49260BDC67D2F3C2CBD`. An isolated restore accepted all 256 commands, reproduced the remote record counts and returned no foreign-key violations.

Migration `0021_responsible_stay.sql` was the only pending migration and applied successfully. No migrations remain pending. The deployment reused the existing Worker, D1 and private R2 bindings and preserved production environment variables and secrets. Post-deployment record counts remained unchanged: one user, one organization, one location, two units, four inventory records and one stay. The new `responsible_programs` table contained zero records, confirming that deployment did not silently opt an organization into the pilot.

Live API checks returned HTTP 200 for `/api/health` and `/api/auth/get-session`; the local-only `/api/auth/dev-inbox` returned HTTP 404. An unauthenticated Responsible Stay request for an arbitrary organization returned HTTP 401. D1 foreign-key checks remained clean.

An authenticated manager browser check confirmed that the Responsible Stay destination and screen load on staging, the programme is labelled `Disabled by default`, configuration controls are present, participation and reward counts remain zero, and no record was created or changed. At a 354 px browser viewport the document width was 339 px with a 339 px scroll width, so no horizontal overflow was present. The browser console reported no errors. A first already-open document showed the pre-release menu until refreshed; a cache-busting comparison confirmed that the deployed and local HTML both reference `assets/index-Dod0_KIz.js`, after which the current screen loaded correctly. No corrective redeployment was required.

## Pending gates

- Actual operator discovery and pilot demand validation.
- Privacy/legal approval and real-guest consent wording.
- Representative apartment-meter suitability assessment.
- Product-owner staging acceptance.
- Authenticated multi-role and representative desktop operator acceptance.
- Any claim of financial or energy savings.

Phase 6E has not started.

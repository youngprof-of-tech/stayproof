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

GitHub CI, staging backup/migration/deployment and live acceptance remain pending and must be appended only after execution.

## Pending gates

- Actual operator discovery and pilot demand validation.
- Privacy/legal approval and real-guest consent wording.
- Representative apartment-meter suitability assessment.
- Product-owner staging acceptance.
- Any claim of financial or energy savings.

Phase 6E has not started.

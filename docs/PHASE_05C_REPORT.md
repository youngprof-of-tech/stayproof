# Phase 5C secure Property Owner Viewer report

Status date: 2026-12-04 (Africa/Lagos)

## Delivery status

| Gate                         | Status                                     |
| ---------------------------- | ------------------------------------------ |
| Implemented                  | Complete locally                           |
| Automated/local tests        | Passed                                     |
| GitHub pushed                | Pending                                    |
| Cloudflare staging           | Pending backup and migration review        |
| Live authenticated tests     | Pending deployment and authorized accounts |
| Human acceptance             | Pending product-owner review               |
| Phase 5A/5B human acceptance | Still pending; not changed by this phase   |

## Implemented scope

- A distinct `owner_viewer` workspace capability uses Better Auth identity without changing or renaming the administrative `Owner` membership role.
- Authorized owner, administrator and manager identities grant an existing verified account read-only access to selected apartments. Location managers can grant and revoke only within their assigned locations.
- Grants are unit-specific, support multiple locations and organizations, and retain the granting/revoking actor and trusted server time. Revocation is checked from D1 on every subsequent request and therefore invalidates access without waiting for session expiry.
- Accounts with an existing operational membership or active maintenance role in the organization cannot be converted into Owner Viewers through the grant endpoint. A viewer cannot grant access to themselves or call management routes.
- The dedicated dashboard returns only real, grant-scoped D1 values: accessible apartments, inventory, cleaning state, latest completed cleaning, pending guest inspections, discrepancies, maintenance faults, repairs awaiting manager verification and recent operational activity.
- Property details contain sanitized apartment, inventory-condition, cleaning, inspection, discrepancy and maintenance projections. Guest identity, cleaner identity, technician identity, internal investigation notes and unrelated properties are not included.
- Shared facilities appear only when an explicit service link connects the facility to the authorized unit or its building.
- Approved cleaning and submitted inspection evidence use private, authorized thumbnail/display delivery. The Owner Viewer route has no original-file variant and does not expose direct R2 keys. Phase 5B maintenance originals remain private and are represented by repair status/history rather than being republished without a safe derivative.
- The interface has a smaller read-only navigation model, property switching, truthful empty/loading/error states, responsive cards and Africa/Lagos time display.

## Security and data design

Migration `0013_owner_viewer.sql` is additive. It creates `owner_viewer_grants` and append-oriented `owner_viewer_grant_events`, preserving the existing membership constraint and every prior operational record. A partial unique index prevents duplicate active grants, and bounded user/unit indexes support per-request scope resolution.

Owner Viewer read models are separate from manager repositories. Every dashboard, count, list, object lookup and evidence request begins with the authenticated user and active `(organization_id, viewer_user_id, unit_id)` grants. Existing portfolio, inventory, cleaning, stay, maintenance and grant-management mutations continue to reject viewers server-side; navigation hiding is only a presentation layer.

## Validation results

- Prettier, TypeScript, ESLint and `git diff --check`: passed.
- Portable unit/security suite: 17/17 passed.
- Phase 2, Phase 3A, Phase 3B, Phase 4A, Phase 4B, Phase 4C, Phase 5A, Phase 5B and Phase 5C workflow regressions: passed.
- Phase 2B verification and password-recovery lifecycle: passed in secure local inbox mode; the ignored local fast-path setting was restored afterward.
- Phase 2B production-like controls: passed fail-closed Turnstile configuration, local-inbox denial and database-backed rate limiting in a disposable isolated Worker. The temporary test configuration and database were not used for staging.
- Phase 5C security workflow: passed multi-apartment, multi-location and multi-organization grants; invalid/duplicate grant denial; cross-organization and unauthorized-unit denial; aggregate isolation; original-evidence denial; scoped preview delivery; operational mutation denial; refresh/re-login persistence; and immediate revocation.
- Browser QA: Phase 3B through Phase 5C responsive suites passed. Phase 5C passed at 390 × 844 and 1440 × 900 without horizontal overflow; screenshots are stored under `docs/qa/phase5c-owner-*.png`.
- Two older Phase 4 UI scripts used an ambiguous `Cleaning` locator after summary cards gained the same accessible word. Their locators now select the exact navigation button; both suites passed on rerun.
- Upgraded local D1: migration 0013 applied successfully.
- Clean local D1: all 13 migrations applied; `PRAGMA foreign_key_check` returned no rows; both Owner Viewer tables exist.
- Vite production build and Worker dry-run build: passed with the existing D1 and private R2 bindings.

An early Phase 5C dashboard run found that the cleaning activity projection referenced `action` instead of the implemented `event_type` column. The projection now uses the correct historical column, and the complete security workflow passed after the fix.

## Design reference review

The experience was informed by public product documentation without copying layouts or assets:

- [Guesty Owners Portal settings](https://help.guesty.com/hc/en-gb/articles/9365347600541-Managing-Owners-Portal-settings) demonstrates property-specific visibility controls and manager-controlled owner views.
- [Guesty owner-view configuration](https://help.guesty.com/hc/en-gb/articles/38894432062749-Pilot-Configuring-and-managing-the-owner-s-view-in-Owners-Portal) uses a concise dashboard, property list and privacy-reduced reservation information.
- [Guesty Owners Portal on mobile](https://help.guesty.com/hc/en-gb/articles/9369788632477-Using-the-Owners-Portal-on-mobile-devices) reinforces touch-first access to property detail on small screens.

StayProof differs by keeping this phase strictly read-only, centering operational accountability instead of booking/revenue management, enforcing explicit unit grants on every query and withholding original evidence by default.

## Remaining release gates

- Commit and push the verified branch and create the stacked draft PR against Phase 5B.
- Back up and restore-check staging D1, inspect bindings and apply only pending migration 0013.
- Deploy the exact verified commit to the existing staging Worker.
- Run public/security smoke checks and authenticated synthetic Owner Viewer tests if verified staging accounts and Turnstile/email completion are available.
- Product-owner human acceptance remains pending.

No billing, booking management, hardware or Phase 5D work was added.

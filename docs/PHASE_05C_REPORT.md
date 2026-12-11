# Phase 5C secure Property Owner Viewer report

Status date: 2026-12-04 (Africa/Lagos)

## Delivery status

| Gate                         | Status                                   |
| ---------------------------- | ---------------------------------------- |
| Implemented                  | Complete locally                         |
| Automated/local tests        | Passed                                   |
| GitHub pushed                | Complete: commit `9afdc81`, draft PR #20 |
| Cloudflare staging           | Deployed to existing staging Worker      |
| Live public/security tests   | Passed                                   |
| Live authenticated tests     | Blocked on authorized staging accounts   |
| Human acceptance             | Pending product-owner review             |
| Phase 5A/5B human acceptance | Still pending; not changed by this phase |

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
- Live staging public/security smoke checks: `/api/health` returned 200, an unauthenticated session returned 200 with `null`, `/api/auth/dev-inbox` returned 404, and the Owner Viewer dashboard returned 401 without a session.
- Live browser QA: the deployed sign-in experience rendered at a 348-pixel viewport without horizontal overflow. The branded navigation, secure account-access form, Verify and Guard Lite product sections were present.

An early Phase 5C dashboard run found that the cleaning activity projection referenced `action` instead of the implemented `event_type` column. The projection now uses the correct historical column, and the complete security workflow passed after the fix.

## Design reference review

The experience was informed by public product documentation without copying layouts or assets:

- [Guesty Owners Portal settings](https://help.guesty.com/hc/en-gb/articles/9365347600541-Managing-Owners-Portal-settings) demonstrates property-specific visibility controls and manager-controlled owner views.
- [Guesty owner-view configuration](https://help.guesty.com/hc/en-gb/articles/38894432062749-Pilot-Configuring-and-managing-the-owner-s-view-in-Owners-Portal) uses a concise dashboard, property list and privacy-reduced reservation information.
- [Guesty Owners Portal on mobile](https://help.guesty.com/hc/en-gb/articles/9369788632477-Using-the-Owners-Portal-on-mobile-devices) reinforces touch-first access to property detail on small screens.

StayProof differs by keeping this phase strictly read-only, centering operational accountability instead of booking/revenue management, enforcing explicit unit grants on every query and withholding original evidence by default.

## Cloudflare staging deployment

- Branch `phase-5c/property-owner-viewer` was pushed at code commit `9afdc81b196bedfd2ac72eb77423407c27e08090` and opened as draft PR [#20](https://github.com/youngprof-of-tech/stayproof/pull/20) against Phase 5B. Acceptance tracking remains open in issue [#21](https://github.com/youngprof-of-tech/stayproof/issues/21).
- Before migration, the existing staging D1 database was exported to `stayproof-staging-db-pre-phase5c-20261204.sql`. The 62,614-byte export has SHA-256 `237FCADD3DE4DDE51E49377D0831C01D22BED4A7B7DE62D3C616DCCC79BB10E3` and was restore-tested into an isolated local D1 database: 195 statements applied, 63 tables restored and `PRAGMA foreign_key_check` returned no rows.
- Pre-migration staging counts were recorded as 1 user, 1 organization, 1 location, 2 units, 4 inventory records and 1 guest stay, with no existing cleaning, maintenance or evidence rows. These counts were unchanged after migration.
- Only pending migration `0013_owner_viewer.sql` was applied. A second remote migration listing showed no pending migrations; the remote foreign-key check remained clean and both Owner Viewer tables started empty.
- Existing D1, private R2 bucket `stayproof-evidence-staging`, Better Auth, Resend and Turnstile bindings were preserved. No local-authentication bypass or development inbox was enabled.
- Exact code commit `9afdc81b196bedfd2ac72eb77423407c27e08090` was deployed to the existing `stayproof-staging` Worker at <https://stayproof-staging.stayproof-ng.workers.dev>. Cloudflare Worker version: `fc27001a-bb72-4ef4-968b-426b3dcd209b`.

## Remaining release gates

- Run authenticated synthetic grant, read-only portfolio, evidence-preview, revocation, refresh/re-login and cross-tenant denial tests with authorized staging manager and verified Owner Viewer accounts. No credentials were available to the automated run, so these results were not fabricated.
- Product-owner human acceptance remains pending.

No billing, booking management, hardware or Phase 5D work was added.

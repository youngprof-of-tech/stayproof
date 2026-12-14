# Phase 6A secure team onboarding and invitations report

> Historical release record: this report describes the original Phase 6A deployment. Phase 6A.1 subsequently identified and remediated cleaner-location enforcement, acceptance-guard coupling, scoped Team queries, lifecycle abuse controls and post-acceptance access management. See [PHASE_06A_1_COMPLETION_REPORT.md](PHASE_06A_1_COMPLETION_REPORT.md). Original deployment statements below are retained for traceability.

Status date: 2026-12-14 (Africa/Lagos)

## Delivery status

| Gate                      | Status                                                          |
| ------------------------- | --------------------------------------------------------------- |
| Implemented               | Complete locally                                                |
| Automated/local tests     | Complete; Phase 2 through Phase 6A regressions passed           |
| GitHub pushed             | Commit `2358268`; draft PR #22 against Phase 5C                 |
| Cloudflare staging        | Deployed; Worker version `e64038af-66d1-425b-a344-234b4fbf2e9f` |
| Live authenticated tests  | Blocked: no authorized synthetic role sessions                  |
| Real invitation delivered | Not claimed; verified sender domain is not configured           |
| Human acceptance          | Pending product-owner review                                    |
| Phase 5A/5B/5C acceptance | Still pending; not changed by Phase 6A                          |

## Implemented scope

- A manager-facing Team & Invitations destination lists active role-specific access and pending, failed, accepted, expired and revoked invitations.
- Authorized owners, administrators and managers can invite a Cleaner, Maintenance technician or Property Owner Viewer by email and select only server-authorized locations or apartments.
- New and existing users use the same flow: open the invitation, create or sign in to the exact invited Better Auth email, verify it, explicitly accept, then enter the assigned workspace.
- Cleaner acceptance reuses `memberships` and `cleaner_profiles`; the cleaner continues to see only separately assigned cleaning jobs.
- Maintenance acceptance reuses `maintenance_workers` and `maintenance_worker_locations`; the technician receives only the invited locations and still sees only assigned work.
- Owner Viewer acceptance reuses `owner_viewer_grants` and preserves its existing apartment scope, read-only projection and private-evidence restrictions.
- Location Manager invitations are intentionally deferred because the existing manager membership plus location-assignment transition cannot yet be made as one provider-portable operation without risking broader access.
- The corrected five-item mobile navigation remains unchanged. Team is a secondary desktop destination and appears under More on mobile.

## Security and integrity

- Invitation secrets contain 256 bits of Web Crypto randomness. Only SHA-256 digests are stored in D1.
- Invitations are bound to normalized recipient email, organization, role, selected scope and a seven-day expiry.
- Acceptance requires an authenticated, verified Better Auth identity with an exact normalized email match.
- A unique acceptance guard plus conditional state writes prevents replay and concurrent double acceptance. Revocation and expiry are checked again at mutation time.
- Resend rotates the digest before delivery, immediately invalidating the previous link. Provider failures are recorded as delivery failures and never shown as delivered.
- Pending-recipient uniqueness prevents simultaneous conflicting invitations. Existing operational access is rejected as an explicit role conflict rather than silently replaced.
- Team reads and invitation mutation routes resolve organization/location scope from D1. Cleaner, technician and Owner Viewer identities receive non-disclosing denials.
- Raw invitation secrets are absent from database events, audit events, logs and API list responses.

## Database migration

`0014_team_invitations.sql` is additive. It creates:

- `team_invitations`, containing recipient, role, approved scope, digest, state, expiry and attributable timestamps;
- `team_invitation_acceptances`, the single-use concurrency guard;
- `team_invitation_events`, append-oriented delivery, resend, revoke and acceptance history.

The migration was applied successfully to the upgraded local D1 database. No prior membership, property, inventory, cleaning, stay, evidence, maintenance or Owner Viewer row is modified.

## Local validation evidence

- Phase 6A Worker/D1 integration passed new-user and existing-user journeys for Cleaner, Maintenance and Owner Viewer.
- Negative coverage passed wrong email, unverified email, expiry, revocation, replay, concurrent acceptance, duplicate invitation, invalid role, role mutation denial and cross-organization/unauthorized location scope.
- Resend rotation invalidated the original token and retained attributable activity history.
- Responsive Team UI passed at 320, 360, 390, 430, 768, 1024 and 1440 pixels without horizontal overflow. Screenshots are stored under `docs/qa/phase6a-team-*.png`.
- Phase 2, Phase 2B, Phase 3A, Phase 3B, Phase 4A, Phase 4B, Phase 4C, Phase 5A, Phase 5B and Phase 5C integration suites passed.
- Navigation and Phase 3B, 4A, 4B, 4C, 5A, 5B and 5C responsive UI suites passed.
- The complete migration chain through `0014_team_invitations.sql` applied to a new isolated D1 database; `PRAGMA foreign_key_check` returned no violations and all three invitation tables were present.
- Prettier formatting, ESLint, TypeScript, `git diff --check`, the Vite production build and Wrangler Worker dry-run passed.
- Phase 2B's real local email-verification and password-reset path passed with the local authentication fast path explicitly disabled for that run; the local-only setting was restored afterward.

## Email delivery boundary

Invitation delivery reuses the existing provider-neutral transactional email port and Resend adapter. Local development uses the secure local capture inbox. Staging and production require all of the following:

1. a domain verified in Resend;
2. `AUTH_EMAIL_FROM` using that verified domain, not `onboarding@resend.dev`;
3. `INVITATION_EMAIL_ENABLED=true` configured as a non-secret Worker variable;
4. the existing Resend API secret retained in Cloudflare secrets.

When those conditions are absent, the staging UI reports configuration required and the API refuses to create an invitation. It does not expose a raw URL or pretend delivery succeeded.

## Cloudflare staging deployment

- URL: `https://stayproof-staging.stayproof-ng.workers.dev`
- Source commit: `23582683c5b3b68c343a6635d0ea770ca43f0ee1`
- Worker version: `e64038af-66d1-425b-a344-234b4fbf2e9f`
- Previous Worker version: `fd295c3d-b1ff-4462-bde0-402021358527`
- Existing D1 database, private R2 binding, Worker URL and the `BETTER_AUTH_SECRET`, `RESEND_API_KEY` and `TURNSTILE_SECRET_KEY` secrets were preserved.
- A pre-migration D1 export was downloaded to the ignored local release-backup directory. SHA-256: `F499B3144A0F0CEE01B3D7EE58BDE0840E87A178848E33298BFAA4812CB6F136`.
- The export restored into an isolated local D1 database, retained the existing records and returned no `PRAGMA foreign_key_check` violations.
- Only pending migration `0014_team_invitations.sql` was applied. Cloudflare then reported no pending migrations and no foreign-key violations.
- Preservation check after migration: 1 user, 1 organization, 4 inventory records and 0 cleaning jobs; the new invitation/event tables contained 0 rows.
- Live `/api/health` returned 200, `/api/auth/get-session` returned 200 with no session, the local development inbox returned 404, a fabricated invitation preview returned non-disclosing 404 and an unauthenticated team-management request returned 401.
- The public login/product shell rendered in a real Chrome browser. Browser console output contained only third-party extension noise, not a confirmed StayProof application error.
- `AUTH_EMAIL_FROM` remains the Resend test sender and `INVITATION_EMAIL_ENABLED` remains absent. Arbitrary-recipient invitations are therefore correctly disabled on staging.

## Design-reference review

The interface was informed by public product guidance without copying layouts or assets:

- [Guesty roles and permissions](https://help.guesty.com/hc/en-gb/articles/31310144028445-Understanding-users-roles-and-permissions) reinforces least-privilege role summaries before granting access.
- [Guesty user management](https://help.guesty.com/hc/en-gb/articles/9369696210589-Managing-users) keeps user management restricted to identities with an explicit capability.
- [Hospitable teammate onboarding](https://help.hospitable.com/en/articles/13906519-set-up-the-tasks-app-and-invite-your-teammates) distinguishes operational teammates from dashboard users and reuses one identity across hosts.
- [MaintainX user management](https://help.getmaintainx.com/create-and-manage-users) provides clear invitation state and role-focused team organization.

StayProof differs by requiring verified-email acceptance, persisting only token digests, binding invitations to explicit organization/location/apartment scope and provisioning the existing job-scoped/read-only models.

## Remaining gates

- Configure and verify an owned sending domain before testing arbitrary-recipient delivery. No real invitation email result is claimed yet.
- Run authenticated staging acceptance with authorized synthetic Manager, Cleaner, Maintenance and Owner Viewer accounts when credentials are available.
- Recheck the deployed authenticated Team workspace at mobile breakpoints; local automated coverage passed, but the available live browser session did not expose a viewport override.
- Product-owner human acceptance remains pending.

## Product-owner acceptance path

1. Sign in as a verified Manager and open **More > Team** on mobile or **Team** on desktop.
2. Confirm the screen truthfully says email delivery needs configuration while the verified sender-domain gate is unmet.
3. After a verified sender domain is configured, invite a new Cleaner with location scope and accept using that exact verified email.
4. Repeat with an existing Maintenance technician and an Owner Viewer with apartment scope.
5. Confirm wrong-email, revoked and expired links cannot be accepted; confirm an accepted link cannot be replayed.
6. Confirm Cleaner and Maintenance accounts see only assigned work and the Owner Viewer remains read-only for selected apartments.

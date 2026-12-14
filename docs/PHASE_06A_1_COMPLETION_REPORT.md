# Phase 6A.1 security remediation and integration closure

Report date: 2026-12-14  
Branch: `phase-6a/team-invitations`  
Pull request: [#22](https://github.com/youngprof-of-tech/stayproof/pull/22)  
Starting reviewed head: `1bb8d2f6b2fd69165f094aa2d686fda4eeaa9715`

## 1. Executive summary

Phase 6A.1 closes the confirmed local security defects in cleaner location authorization, invitation acceptance coupling, location-manager Team visibility, invitation lifecycle controls and accepted-staff access management. The remediation is additive and preserves authentication, property, inventory, cleaning, evidence, guest inspection, dashboard, maintenance and Owner Viewer records.

Local security, cumulative smoke, migration and responsive UI tests pass. Both GitHub workflows passed and commit `49369ead84b91fb4d59f510e75b83a21a8dfc182` is deployed to Cloudflare staging. Authenticated multi-role staging acceptance and product-owner acceptance remain separate gates. Location Manager invitations remain deliberately disabled because the current organization-membership model cannot guarantee atomic restricted provisioning without a transient broad permission. Phase 6B must not start while those release gates and verified external email delivery remain incomplete.

## 2. Initial audit findings and reproduced issues

The audit covered the project guidance, product/security/database/role documents, Phase 2–6A reports, all migrations, GitHub workflows, open stacked pull requests and the authentication, invitation, cleaning, maintenance and Owner Viewer implementations.

Confirmed issues:

- Cleaner invitations carried location IDs, but acceptance did not persist them; assignment authorization checked an active cleaner rather than an enforceable cleaner/location grant.
- Team queries aggregated organization-wide staff scope and applied a manager filter afterwards. This could disclose unauthorized names and allowed global limits to exclude otherwise authorized records.
- Role-provisioning statements relied on invitation state rather than the exact successful acceptance guard. Token rotation or a competing request could therefore create an unsafe logical race.
- Concurrent resend requests lacked compare-and-swap token rotation and invitation endpoints lacked dedicated abuse limits.
- Expired pending invitations could continue to block a legitimate re-invitation.
- Accepted Cleaner, Maintenance and Owner Viewer access had no unified scope-change/deactivation interface.
- Raw invitation tokens remained unnecessarily in browser history and could be exposed by referrers.
- Documentation still described the already implemented Owner Viewer as future functionality.

The original Phase 6A baseline suite passed before remediation once run against its correctly configured isolated Worker; source-level and focused regression cases reproduced the authorization and guard deficiencies above.

## 3. Resolved security and authorization issues

### Cleaner location scope

`cleaner_location_access` stores explicit active organization/location grants. Invitation acceptance and direct verified-cleaner onboarding create those grants. Cleaning job listing, access and assignment now require an active cleaner profile, exact job assignment and active authorized location; managers remain limited to their own locations.

Legacy migration is conservative: only locations evidenced by an existing cleaning assignment are backfilled. A cleaner with no attributable assignment receives no new assignable scope and must be reviewed by an administrator. Historical jobs and evidence remain intact.

### Acceptance and lifecycle integrity

The acceptance guard now validates the current token digest, verified recipient, status, expiry, active target locations/units and the inviter's current authority. Every membership, profile, location grant, Owner Viewer grant, event and final state write joins the exact successful guard row and acceptance time. Failed, replayed, revoked, rotated or stale-scope acceptance cannot leave partial access.

Resend uses compare-and-swap against the old digest. Expired invitations are marked with `expired_at` and no longer block re-invitation. Database-backed limits cover create, preview, resend and accept. The UI captures the token in session storage and immediately removes it from the URL/history; `no-referrer` prevents referrer propagation.

Provider acceptance means the configured email provider accepted the request; it is not labelled recipient delivery. Tokens remain random 256-bit values stored only as SHA-256 digests and are absent from list responses, audit events and logs.

### Team visibility and staff management

Location authorization is applied in SQL before aggregation, ordering and limits. A location manager receives only authorized staff, scope names, invitations and counts. Staff scope changes and deactivation are reauthorized server-side and recorded in `staff_access_events`. Existing sessions lose authorization on their next protected request. No operational history is deleted and the administrative Owner cannot be removed by these routes.

## 4. Files and schema

Principal application files changed:

- `apps/api/adapters/team-invitations.ts`, `apps/api/team-invitations.ts`, `apps/api/worker.ts`
- `apps/api/adapters/cleaning.ts`, `apps/api/cleaning.ts`
- `apps/web/Team.tsx`, `apps/web/Cleaning.tsx`, `apps/web/Workspace.tsx`, `apps/web/styles.css`, `index.html`
- Phase 4A–6A regression and UI tests
- `.github/workflows/security-integration.yml`
- product, architecture, database, security, role, roadmap, README and release documentation

Migration `0015_team_access_security.sql` introduces:

- `cleaner_location_access` and its active-scope indexes;
- `staff_access_events` for attributable scope/deactivation history;
- `team_invitation_rate_limits` for deterministic abuse controls;
- `team_invitations.expired_at` and revised pending uniqueness.

No applied migration was modified. A fresh isolated database applied all 15 migrations and reported zero foreign-key violations. The existing upgraded local database applied 0015 without resetting data.

## 5. Validation evidence

The following local results are confirmed:

| Gate                                          | Result                                                                                     |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ |
| TypeScript, ESLint and source diff checks     | Passed                                                                                     |
| Portable unit tests                           | 17/17 passed                                                                               |
| Phase 2, 2B, 3A, 3B smoke suites              | Passed                                                                                     |
| Phase 4A, 4B, 4C smoke suites                 | Passed                                                                                     |
| Phase 5A, 5B, 5C smoke suites                 | Passed                                                                                     |
| Expanded Phase 6A security suite              | Passed, including scope, concurrency, replay, stale resources, revocation and deactivation |
| Navigation responsive suite                   | Passed at 320, 360, 375, 390, 430, 768, 1024 and 1440px                                    |
| Team responsive suite                         | Passed at 320, 360, 375, 390, 430, 768, 1024 and 1440px                                    |
| Fresh D1 chain through 0015                   | Passed; 15 migrations, required tables present, no foreign-key violations                  |
| Upgraded local D1 migration                   | Passed                                                                                     |
| Production frontend and Worker dry-run builds | Passed                                                                                     |

Genuine screenshots are stored under `docs/qa/phase6a-team-*.png`, including the required 375px capture. Controls have 44px minimum targets, consequential changes require confirmation and the 320px layout has no horizontal overflow.

The security integration workflow now creates isolated local D1/R2 state and runs Phase 4A, 4B, 5B, 5C and 6A critical regressions with concurrency cancellation. GitHub Actions passed on the pushed commit: StayProof validation run 89 and Security workflow integration run 1 both completed successfully.

## 6. Email and environment readiness

The provider-neutral email port remains shared by verification, recovery and invitations. Local development uses the loopback-only captured inbox; its fast path is guarded by development mode, local D1 identity and loopback origin and cannot run in staging or production. Staging continues to use the Resend test sender and does not set `INVITATION_EMAIL_ENABLED`; arbitrary-recipient invitation delivery therefore remains correctly disabled.

To complete external staging delivery, verify an owned domain in Resend, publish its DNS records, set a verified `AUTH_EMAIL_FROM`, retain the environment-specific HTTPS `BETTER_AUTH_URL`, store `RESEND_API_KEY` only as a Worker secret, and enable invitation delivery only after an authorized real-delivery test. Account verification, recovery and invitation tests must use authorized synthetic recipients. No live delivery is claimed by this report.

## 7. Staging, acceptance and rollback status

| Status                       | Phase 6A.1 state                                                       |
| ---------------------------- | ---------------------------------------------------------------------- |
| Implemented                  | Complete locally                                                       |
| Locally validated            | Complete                                                               |
| CI validated                 | Complete; both workflows passed                                        |
| Deployed to staging          | Complete on 2026-12-14                                                 |
| Authenticated staging tested | Manager Team page checked; complete multi-role journey remains blocked |
| Product-owner human accepted | Pending                                                                |
| Production                   | Not authorized and not deployed                                        |

The existing Worker version before deployment was `e64038af-66d1-425b-a344-234b4fbf2e9f`. The pre-deployment D1 export was hashed as `6D82F0442A6F347AE9D46ED9BCDB5712DBD3A4DB3D0C778A76A11AABC07E5EF1`, restored into a new isolated D1 instance and passed foreign-key and preservation checks. Only migration 0015 was applied. The deployed Worker version is `3bdf3b08-3fab-42fa-869a-c39fe1eb2349` at <https://stayproof-staging.stayproof-ng.workers.dev>.

Post-deployment health, unauthenticated session and root requests returned 200; the local inbox and fabricated invitation preview returned 404; unauthorized Team access returned 401; D1 reported no pending migration or foreign-key violation. Counts remained 1 user, 1 organization, 1 location, 2 units and 4 inventory records, with zero cleaning, evidence, maintenance, Owner Viewer, invitation and cleaner-scope rows. The authenticated Manager Team page loaded in a real browser with zero horizontal overflow at 375px and 1440px, displayed the accurate email-configuration warning, kept invitation submission disabled and displayed the Location Manager deferral. No invitation or customer record was created.

Rollback application code to the previous recorded Worker version; if schema/data recovery is required, restore the verified backup rather than issuing destructive down-SQL. Migration 0015 is additive and can remain present during a code rollback.

Required live checks are health, unauthenticated session behavior, disabled local inbox, invitation configuration, private evidence denial and existing-record counts. Authenticated testing must separately cover administrator management, Cleaner/Maintenance/Owner Viewer acceptance, scoped work/evidence, wrong-email/expiry denial, revocation through an existing session and cross-organization denial. Phase 5A, 5B and 5C human acceptance remains pending and must not be inferred from automation.

## 8. GitHub integration and merge order

PR #22 remains stacked on the Phase 5C branch and contains the earlier application history plus the corrected mobile navigation. No pull request is merged or history rewritten by this work. The safe policy is to review and merge the dependency chain oldest-to-newest; the late chain is Phase 4A PR #12, Phase 4C PR #15, Phase 5B PR #19, Phase 5C PR #20, then Phase 6A/6A.1 PR #22, with each omitted intermediate dependency merged before its child. Resolve conflicts forward on the child branch and rerun the consolidated security workflow after each integration point.

## 9. Known limitations and final checklist

- Location Manager invitations: deferred, not implemented. A new restricted membership model or truly atomic membership/location transaction is required.
- External invitation delivery: blocked by an owned verified sender domain and authorized delivery test.
- Authenticated Cloudflare acceptance: pending authorized Manager, Cleaner, Maintenance and Owner Viewer synthetic accounts.
- Evidence privacy/retention/export policy, Responsible Stay, offline reliability, production readiness and Guard Lite remain future scope.
- Human acceptance: pending and never inferred from technical tests.

Final technical checklist:

- [x] Cleaner scope enforced in storage, assignment and reads.
- [x] Acceptance consequences coupled to one validated guard.
- [x] Concurrent acceptance, resend, replay, expiry and stale-scope cases covered.
- [x] Team authorization applied before aggregation and limits.
- [x] Expired re-invitation, token rotation and abuse limits implemented.
- [x] Staff scope change and deactivation preserve history.
- [x] Fresh and upgraded migrations pass integrity checks.
- [x] Cumulative local and responsive regressions pass.
- [x] GitHub Actions pass on the deployed implementation commit.
- [x] Updated staging backup, migration and deployment complete.
- [ ] Authenticated staging journeys complete.
- [ ] Product-owner acceptance complete.

## 10. Phase 6B recommendation

Do not proceed to Phase 6B yet. First obtain passing GitHub checks, safely deploy the validated Phase 6A.1 commit to staging, complete real email-domain configuration and authenticated multi-role staging acceptance, and record product-owner acceptance. Location Manager onboarding can remain explicitly deferred, but it must not be represented as supported.

## 13. Independent follow-up closure (2026-12-14)

The independent follow-up finding was confirmed: cleaning-job assignment alone could authorize a cleaner in `apps/api/adapters/evidence.ts`, and an idempotent upload replay was evaluated before current authorization. Commit `fadb7ef56670725c6a50c8a8d8d495281b20cd66` closes that gap. Every private evidence upload and delivery now rechecks the exact assignment, active cleaner profile and current non-revoked location grant. Upload authorization occurs before replay, replay is bound to the exact job, and authorization is checked again before the D1/R2 write. The database batch independently guards the insert against a concurrent revocation. Thumbnail and display requests reauthorize on every request; original images remain manager-only. Historical evidence is retained and manager access is unchanged.

Regression coverage now proves cleaner access before revocation, immediate thumbnail/display denial through the same authenticated session after revocation, denial of idempotent retries and new direct uploads, cross-organization denial, and continuing manager delivery. Deterministic tests also cover two concurrent resend requests, resend racing acceptance, and acceptance racing revocation. Migration `0016_invitation_token_transitions.sql` supplies the unique transition claims used by these races.

Local results were: TypeScript, lint, formatting, production frontend build, Worker dry-run build and all 17 core automated tests passed. Phase 2, 2B, 3A, 3B, 4A, 4B, 4C, 5A, 5B, 5C and 6A smoke/regression suites passed. Phase 2B was run with the local fast path temporarily disabled in ignored local configuration and the setting was restored afterward. A fresh isolated D1 applied migrations 0001–0016 and passed `PRAGMA foreign_key_check`. GitHub Actions passed both StayProof validation run 93 and Security workflow integration run 5 for `fadb7ef`.

Before the follow-up deployment, Worker version `3bdf3b08-3fab-42fa-869a-c39fe1eb2349` was running. The D1 backup `.wrangler/backups/phase6a1-evidence-predeploy-2026-12-14.sql` has SHA-256 `D89A96B805ACD8C66B023234EAE940BCA2C46A05E07E693FF4D1C939785436C2`; it was restored into an isolated local D1 instance, reproduced the expected record counts and had no foreign-key violations. Only pending migration `0016_invitation_token_transitions.sql` was applied to staging.

The corrected application is deployed at <https://stayproof-staging.stayproof-ng.workers.dev> as Worker version `9125d1c9-c512-4319-ab0a-3abc3509204f`. Root, health and unauthenticated session endpoints returned 200. The development inbox returned 404, D1 reported no pending migrations or foreign-key violations, and counts remained 1 user, 1 organization, 1 location, 2 units and 4 inventory records, with zero evidence and invitations. No user, property, inventory or evidence record was created, reset or removed.

Live authenticated cleaner-revocation and cross-organization evidence journeys remain a human/synthetic-account staging gate because staging currently contains one manager account, no cleaner invitation, and no evidence. External invitation delivery also remains blocked by the Resend test sender: configure an owned verified domain and run authorized delivery tests before claiming live email support. Product-owner acceptance remains pending. Phase 6B remains blocked until those staging acceptance gates are recorded; no production deployment or merge was performed.

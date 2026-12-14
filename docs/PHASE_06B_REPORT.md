# Phase 6B readiness report

Date: 2026-12-14  
Branch: `phase-6a/team-invitations`  
Reviewed commit: `15eaba1664ac2441dd6ab6dfac69ddaf4274343b`  
Staging Worker: `stayproof-staging`  
Recorded Worker version: `9125d1c9-c512-4319-ab0a-3abc3509204f`

## Decision

Phase 6B implementation is blocked and was not started. The approved specification requires Phase 6A operational acceptance first. Repository records, staging configuration and GitHub checks confirm that code validation is green, but verified external email delivery, authenticated multi-role staging acceptance and product-owner acceptance remain incomplete. No Phase 6B branch, migration, report generator, retention job, storage object or deployment was created.

## Evidence reviewed

- Phase 6A.1 completion report, release checklist, roadmap and security policy;
- current branch and remote head at `15eaba1664ac2441dd6ab6dfac69ddaf4274343b`;
- PR #22 GitHub validation, Phase 4C and security-integration checks, all successful;
- staging Worker variables, secret names and deployment record;
- authentication email and invitation enablement logic;
- the Phase 6A.1 deployment and preserved D1 record counts.

The staging Worker has `BETTER_AUTH_SECRET`, `RESEND_API_KEY` and `TURNSTILE_SECRET_KEY` secrets. It uses `AUTH_EMAIL_FROM="StayProof <onboarding@resend.dev>"`. `INVITATION_EMAIL_ENABLED` is absent. The application therefore correctly refuses arbitrary-recipient staff invitations. A configured API key proves neither domain ownership nor inbox delivery.

## Mandatory actions to close Phase 6A

### 1. Provide an owned sending domain

The `workers.dev` hostname cannot serve as the owned email-sending identity. The product owner must obtain or provide a domain they control, add it to Resend, and publish the exact SPF/DKIM records supplied by Resend in the authoritative DNS zone. Add a DMARC policy appropriate to the approved mail program. Wait until Resend reports the domain verified.

Then update staging only:

1. Set `AUTH_EMAIL_FROM` to a sender on the verified domain, for example `StayProof <accounts@owned-domain.example>`.
2. Keep `RESEND_API_KEY` in Cloudflare Workers secrets; never place it in source or a `VITE_` variable.
3. Retain `BETTER_AUTH_URL=https://stayproof-staging.stayproof-ng.workers.dev`.
4. Send account verification, resend-verification and password-recovery messages to authorized synthetic inboxes and record provider acceptance plus actual inbox receipt and link completion.
5. Only after those tests pass, set `INVITATION_EMAIL_ENABLED=true` and test invitation and invitation-resend delivery.
6. Record bounce, complaint, expiry, replay and wrong-recipient behavior. Do not call provider acceptance “delivery.”

Changing these staging variables and sending email requires the product owner's domain/DNS access, authorized recipient addresses and explicit execution approval. None was inferred by this review.

### 2. Supply authorized synthetic identities

Use separate verified synthetic accounts for an organization administrator/manager, Cleaner, Maintenance technician and Property Owner Viewer. Do not share credentials or reuse the sole manager account for role testing. Seed only synthetic apartments, jobs, repairs and evidence.

Record the following live journeys:

- manager dashboard counts and organization-wide access;
- Cleaner invitation, exact location grant, assigned cleaning work and private evidence;
- Maintenance invitation, assigned repair, submission and independent manager verification;
- Owner Viewer invitation, apartment-limited read-only projections and evidence restrictions;
- location-scope removal and staff deactivation taking effect through an existing session;
- private evidence denial after cleaner access revocation, including direct API and idempotent retry attempts;
- cross-organization and cross-location denial;
- mobile behavior at 320, 360, 375, 390 and 430 pixels and desktop behavior at 768, 1024 and 1440 pixels.

Location Manager invitations remain explicitly deferred. They must not be represented as supported.

### 3. Record human acceptance

The product owner must personally confirm or reject Phase 5A dashboard, Phase 5B maintenance, Phase 5C Owner Viewer and Phase 6A invitation/access journeys. Automated tests and this review cannot mark that acceptance complete.

## Safe Phase 6B preparation

The approved roadmap now places evidence privacy, retention and export in Phase 6B, followed by QR verification in Phase 6C. When the gate opens, implementation must begin with an audit of existing evidence identities, private R2 variants, operational records and role projections. It must reuse those records instead of creating a parallel evidence system.

No retention period has been approved. Automatic destructive deletion must remain disabled. Product-owner and legal/privacy review will be required for category-specific periods, investigation/legal holds, deletion approval, backup expiry and generated reports containing later-deleted evidence. Technical controls must not be described as legal compliance or proof of liability.

## Status

| Gate                                                              | Result                 |
| ----------------------------------------------------------------- | ---------------------- |
| Phase 6A.1 implementation and automated security checks           | Passed                 |
| Phase 6A.1 staging deployment                                     | Passed                 |
| Owned verified Resend sending domain                              | Blocked                |
| Real verification/recovery/invitation delivery                    | Blocked                |
| Authenticated Cleaner/Maintenance/Owner Viewer staging acceptance | Blocked                |
| Phase 5A/5B/5C/6A product-owner acceptance                        | Pending                |
| Phase 6B implementation                                           | Not started            |
| Phase 6B tests and deployment                                     | Not run / not deployed |

Phase 6B may begin only after the blocked operational gates have actual recorded results. This report does not authorize production deployment, destructive retention, Phase 6C implementation or a merge to master.

# Roles and permissions

Authorization combines a capability, an organization membership and a resource scope. Role names are convenient policy bundles, not client-trusted claims.

| Role                       | Default scope                 | Typical capabilities                                             |
| -------------------------- | ----------------------------- | ---------------------------------------------------------------- |
| Owner                      | organization                  | governance, all locations, sensitive approvals                   |
| Company manager            | organization                  | portfolio and operational management without ownership transfer  |
| Location manager           | assigned locations            | manage descendants, jobs, investigations and reports in scope    |
| Cleaner                    | assigned jobs                 | view instructions, draft and submit assigned work                |
| Cleaning-company personnel | assigned jobs                 | same minimum job scope through an approved supplier relationship |
| Maintenance                | assigned locations/items/work | view relevant history and record authorized service activity     |
| Security                   | assigned locations/incidents  | view and record security-relevant operational events             |
| Owner Viewer               | explicitly granted apartments | read-only oversight of approved status, evidence and history     |

Company and location roles do not automatically grant sensitive governance actions. Cleaner access expires or becomes read-only after the job window according to policy. Evidence access follows the underlying job, issue or location and the user’s action capability.

The current `Owner` role is the administrative organization owner and retains governance privileges. `Owner Viewer` is a separately scheduled capability with a distinct user identity and server-enforced read-only scope; it must never be implemented by weakening or renaming the administrative Owner role. Managers, cleaners, technicians and viewers must not share credentials because attribution depends on individual identities.

Every list, count, export and object lookup applies the same scope rules. Parent access does not permit crossing organizations. Assignment changes are audited. Sensitive grants, ownership changes, bulk exports and destructive actions may require step-up or separate approval.

Phase 3 must include negative tests for cross-organization access, unassigned locations, unassigned jobs, retired memberships, guessed IDs and scoped aggregate leakage.

## Phase 5C enforcement

- Owner Viewer is a separate Better Auth identity and workspace capability, not a renamed or reduced administrative `Owner` membership.
- Active grants bind one verified viewer account to one organization and apartment. Several grants may cover several apartments, locations or organizations.
- Owners, administrators and managers may grant or revoke only apartments inside their existing location scope. Viewers and operational field roles cannot manage grants.
- Every viewer list, count, detail and evidence request resolves current active grants from D1. Revocation takes effect on the next request even when the authenticated session remains valid.
- Viewer APIs expose sanitized operational projections only. They exclude guest identity, unnecessary worker identity, internal investigation notes, administrative settings and evidence object keys.
- Owner Viewers cannot call portfolio, inventory, cleaning, stay, maintenance, membership or grant mutations. Evidence delivery is limited to authorized thumbnail/display derivatives; original downloads are not available.
- A shared facility is disclosed only through an explicit service link to an authorized unit or its building. That relationship never reveals other served apartments.

## Phase 4A enforcement

- Owners, administrators and managers manage templates, cleaner assignments and jobs only within company/location scope.
- A cleaner is onboarded by verified email, retaining individual identity and optional cleaning-company attribution. Administrators never enter opaque user IDs.
- Cleaner APIs return only jobs assigned to the authenticated user. Cleaner navigation excludes Properties and Inventory.
- Only the assigned cleaner can start, edit and submit. Cleaners cannot review.
- Only an authorized manager can approve, request correction, cancel or close. The assigned cleaner cannot approve their own submission.
- Cross-organization and unauthorized location reads return not-found responses.

## Phase 6A invitation enforcement

- Owner, administrator and manager identities may invite only Cleaner, Maintenance technician or Property Owner Viewer roles. They cannot invite Owners or administrators.
- Location-scoped managers may select only locations and apartments already inside their server-resolved assignments. Browser-supplied scope is never trusted.
- Cleaner acceptance creates the existing cleaner membership/profile plus explicit authorized-location grants. Access requires an active profile, an authorized location and an exact cleaning-job assignment.
- Maintenance acceptance creates the existing technician profile and only the approved location assignments. Work remains limited to separately assigned jobs and equipment.
- Owner Viewer acceptance creates the existing apartment grants and retains the established read-only projection and evidence restrictions.
- Invitation acceptance requires a verified Better Auth identity whose normalized email exactly matches the recipient. Tokens are single-use, expiring, revocable and represented in D1 only by SHA-256 hashes.
- Existing operational access in the same organization is treated as an explicit role conflict rather than silently combined or replaced.
- Location Manager invitations are deferred. This avoids introducing a second membership model or a non-atomic manager/location transition.

## Post-acceptance staff management

- Organization administrators can change Cleaner, Maintenance and Owner Viewer scope only within their own server-resolved authority. Location managers can see and manage only staff intersections inside their assigned locations.
- Scope changes and deactivation are attributable, append-oriented events. They do not erase cleaning, maintenance, evidence or inspection history.
- Deactivation and scope revocation are enforced on the next protected request, including a request carrying an existing session.
- The administrative Owner cannot be removed through staff-management routes. Worker and Owner Viewer controls cannot be used to grant Owner, administrator or manager privileges.

## Phase 6B report permissions

- Owners, administrators and managers generate reports only inside current organization/location scope.
- Owner Viewers download ready snapshots only for apartments with an active grant and receive no private object keys or unrestricted original-image API.
- Cleaner and Maintenance identities cannot access the unrestricted accountability-report API; their assigned-work views remain unchanged.
- Every list, manifest and PDF request rechecks current scope. Revocation takes effect on the next request even when a session remains authenticated.
- Only authorized managers can record retention intent, holds or lifecycle requests. No role can execute automatic deletion in Phase 6B.

## Phase 6C QR permissions

- Owners, administrators and managers generate and manage labels only within current location scope.
- Cleaners identify and verify only assets in the exact assigned cleaning job and a location with current active cleaner access.
- Maintenance personnel identify and verify only the persistent asset assigned through their exact authorized maintenance job.
- Owner Viewers receive sanitized read-only verification history only for apartments with current grants. They cannot resolve tokens, generate or change labels, or submit/review observations.
- Every request rechecks current D1 authorization. A printed token is never an access credential.

## Phase 6D Responsible Stay permissions

- Owners, administrators and managers configure and review the optional programme only inside current location scope.
- Cleaners, Maintenance identities and Owner Viewers cannot configure participation, meter readings or reward decisions.
- Participating stays must belong to an active configured apartment and retain the applicable rules version.
- Reliable meter observations may reference only private evidence already authorized for that stay.
- Reward approval never authorizes payment. External fulfilment is an attributable record with a required external reference.

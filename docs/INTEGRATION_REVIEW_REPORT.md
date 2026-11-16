# StayProof integration and production-readiness review

Review date: 2026-11-16
Decision: **passed for Phase 3B planning; external staging configuration remains pending**

## 1. Branch and pull-request status

The verified branch is `phase-2b/auth-security`, stacked on `ui/phase-3a-dashboard-refinement`. PRs #1 through #5 remain open in their original dependency chain. Draft PR #6 contains Phase 2B and this review. No pull request was merged, retargeted or deployed.

## 2. Completed phases

Repository foundation, authentication/organizations, brand UI, consolidated architecture, Phase 3A hierarchy/UX and Phase 2B authentication security are present on the reviewed branch. Phase 3B remains unstarted.

## 3. Phase 2B result

Verified behavior includes email verification, resend for new and existing unverified users, branded transactional email through a provider port, forgot/reset password, single-use reset tokens, existing-session revocation, protected-API verified-email enforcement, Turnstile server validation, production fail-closed configuration and database-backed authentication rate limiting.

Tests consume real Better Auth-generated links through a key-protected in-memory capture adapter. The adapter can activate only on a loopback authentication URL outside `APP_ENV=production`; production mode always uses real configured delivery and Turnstile.

## 4. Authentication and security findings

- Unauthenticated, unverified, signed-out, cross-tenant and cross-location access are denied server-side.
- Origin checks protect non-GET requests. Production cookies are secure and HTTP-only through Better Auth.
- Reset changes invalidate the previous password and active session; replaying the reset token fails.
- Known and unknown recovery addresses receive equivalent API responses.
- Production-mode signup fails closed when Turnstile bindings are absent.
- A production-mode burst test observed HTTP 429 from database-backed Better Auth rate limiting.
- Logs and public configuration do not expose provider keys, verification tokens or reset URLs.

`npm audit --omit=dev` reports Better Auth advisory `GHSA-44jh-23m7-hpcf`. The advisory applies to PostgreSQL database-backed rate limiting, not the current D1 deployment. Upgrade Better Auth and its adapters together before PostgreSQL migration.

## 5. Database integrity

Migration order remains `0001` → `0002` → `0003`; no applied migration was rewritten. Fresh isolated states applied all three migrations successfully. The existing local upgraded state reports the same ordered migration history. Composite foreign keys prevent cross-organization hierarchy parents, and tenant/scope indexes support bounded queries.

## 6. Authorization

The verified Phase 3A journey covers owner-wide access, two locations, building and standalone apartments, rooms, shared areas, idempotent replay, cross-organization denial, cross-location denial and a manager restricted to the assigned location. Browser identifiers never grant scope without server membership and assignment checks.

## 7. User journeys

- New account → captured verification link → sign in → organization access: passed.
- Location → building → apartments → rooms → hierarchy browsing: passed.
- Second location → standalone apartment → authorized navigation: passed.
- Owner assignment → manager assigned-location access → unauthorized-location denial: passed.
- Sign out/old session → protected-route denial: passed.
- Recovery request → reset → old-session and old-password rejection → new-password sign-in: passed.

Real Resend inbox delivery was not claimed; the isolated capture adapter tests application integration, while staging must validate provider delivery separately.

## 8. Dashboard UX

Browser automation passed public authentication and the verified authenticated dashboard at 360, 390, 768, 1024 and 1440 pixels. It checks horizontal overflow, real hierarchy totals, navigation, edit dialogs, keyboard dismissal and the bounded mobile account/logout menu. The existing-user resend action is now reachable from sign-in and accepts an explicit email address without disclosing whether it exists.

## 9. Performance

The production frontend remains approximately 266 kB JavaScript and 29 kB CSS before gzip. Portfolio queries use bounded keyset pagination and tenant/scope indexes. No concurrency-capacity claim is made. Deployed Worker CPU, live Resend latency and live Turnstile latency still require staging measurement.

## 10. Validation results

- clean dependency install in a fresh isolated source copy: passed (`npm ci`, 245 packages)
- formatting, ESLint, TypeScript and portable unit tests: passed
- Phase 2 authentication/tenant regression: passed
- Phase 2B verification/reset/session regression: passed
- production-mode Turnstile configuration and rate-limit regression: passed
- Phase 3A property/manager regression: passed
- responsive browser regression: passed
- fresh and upgraded migration paths: passed
- frontend production and Worker dry-run builds: passed

## 11. Defects fixed

- Added the missing existing-user resend-verification entry point and email input.
- Replaced immediate-access test assumptions with real verification-link consumption.
- Added a local-only capture adapter and protected retrieval endpoint for deterministic link tests.
- Added password-reset/session-revocation and reset-replay coverage.
- Added explicit `APP_ENV` production mode and production-mode fail-closed/rate-limit coverage.

## 12. Remaining configuration

Production still requires a unique Better Auth secret, exact HTTPS origin, verified Resend domain/key/from address, Turnstile site/secret/hostname, real D1 IDs and secret-store injection. Staging must validate live inbox delivery, DNS authentication, bounce behavior, live Turnstile hostname/action enforcement and deployed Worker observability.

## 13. Merge plan

Keep the stacked order PR #1 → #2 → #3 → #4 → #5 → #6, or create one separately reviewed integration PR from the final Phase 2B head to `master`. Do not merge as part of this review.

## 14. Phase 3B readiness

The combined local application and regression suite are ready for review before authorizing the narrowly scoped Phase 3B inventory foundation. This is not production deployment approval.

**STAYPROOF INTEGRATION REVIEW PASSED — READY FOR PHASE 3B**

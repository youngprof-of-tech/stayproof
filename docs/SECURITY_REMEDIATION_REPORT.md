# Security remediation report

Review date: 2026-11-16  
Branch: `security/auth-readiness-remediation`  
Base: verified integration PR #9 (`integration/pr8-auth-inventory`)

## Outcome

The identified dependency advisory and client-IP rate-limit defect are remediated in code and local integration tests. Existing authentication, property and inventory behavior is preserved. This is ready for code review, not production deployment: live Resend, Turnstile and deployed Cloudflare behavior still require authorized staging credentials and infrastructure.

## Original findings

1. Better Auth 1.6.34 installed affected Drizzle/Kysely adapters reported under `GHSA-44jh-23m7-hpcf`.
2. Better Auth could not resolve a client address in the production-mode local Worker and fell back to one shared rate-limit bucket.
3. Resend and Turnstile had deterministic mocks/fail-closed tests but no live staging verification.

## Dependency remediation

| Package                        | Before | After  |
| ------------------------------ | ------ | ------ |
| `better-auth`                  | 1.6.34 | 1.7.25 |
| `@better-auth/drizzle-adapter` | 1.6.34 | 1.7.25 |
| `@better-auth/kysely-adapter`  | 1.6.34 | 1.7.25 |
| `drizzle-orm` resolved         | 0.45.x | 0.45.4 |

The GitHub-reviewed advisory affects Better Auth/Drizzle `1.6.17` through versions before `1.7.7` when rate-limit records are stored in PostgreSQL. StayProof currently stores them in D1, so all advisory preconditions were not present. The upgrade nevertheless removes the affected code before the planned PostgreSQL path can activate it. Better Auth 1.7.25 supports the existing React 19 and Drizzle 0.45 package ranges and passed the complete D1/Workers regression suite.

`npm audit --omit=dev` now reports zero vulnerabilities. A compatible TypeScript ESLint 8.73.0 update also moves its development-only `minimatch` dependency to a patched release; the full `npm audit` reports zero vulnerabilities. No forced upgrade command was used. The lockfile was regenerated through npm.

## Trusted client-IP handling

Production Better Auth is configured to read only `CF-Connecting-IP`. Before authentication handling, the Worker:

- removes `X-Forwarded-For`, `X-Real-IP` and raw client-IP headers;
- accepts a single valid IPv4/IPv6 `CF-Connecting-IP` only when Cloudflare runtime context is present;
- passes the same trusted value to Turnstile Siteverify;
- uses a server-created loopback header in local development; and
- leaves the value absent for missing/malformed production input, retaining a conservative shared fallback rather than trusting spoofed data.

Production assumes the application runs as an incoming Cloudflare Worker request where the edge supplies or overwrites `CF-Connecting-IP`. This is not a safe rule for a directly reachable non-Cloudflare origin. Unit tests cover valid edge context, missing values, malformed/compound values, spoofed headers without Cloudflare context and the local bucket. Production-mode tests show one address is limited while a different address is not placed in its bucket.

## Email verification review

- Signup requires verification and does not automatically sign in.
- Unverified accounts cannot sign in or access protected organization APIs.
- Better Auth verification tokens have an explicit 3,600-second expiry.
- Replaying a consumed link cannot create a session.
- Signup and resend routes have explicit rate limits and require Turnstile outside local development.
- Existing unverified users can request a new link from sign-in without account-enumerating responses.
- UI errors remain textual and accessible.

## Password recovery review

- Known and unknown email addresses receive the same recovery response.
- Reset tokens have an explicit 3,600-second expiry and are single-use.
- Passwords require at least 12 characters.
- Reset revokes active database sessions; the old session and old password fail afterward.
- Recovery requests have an explicit rate limit and require Turnstile outside local development.
- Browser tests cover recovery entry and feedback; the API lifecycle covers reset and replay rejection.

## Turnstile review

Signup, verification resend and password recovery are protected. Tokens are submitted to Siteverify server-side with expected hostname, route-specific action and the trusted client IP. Missing token, provider rejection, hostname/action mismatch and provider exceptions fail closed. Missing production configuration returns an understandable security-unavailable error. Sign-in is not unnecessarily challenged; it remains rate-limited.

No live Cloudflare token was used. Expired-token behavior is represented by Siteverify rejection in mocks, not a real widget-expiry exercise.

## Validation results

- Better Auth upgrade compatibility: passed with Cloudflare Workers/D1.
- full `npm audit`: zero vulnerabilities.
- formatting, ESLint and TypeScript: passed.
- portable tests: 12/12 passed, including new IP trust cases.
- fresh D1 migrations 0001–0004: passed.
- Phase 2 authentication/organization isolation: passed.
- Phase 2B verification/recovery/session lifecycle: passed.
- production fail-closed and independent IP rate-limit buckets: passed 2/2.
- Phase 3A hierarchy/location authorization: passed.
- Phase 3B inventory/facility isolation: passed.
- authentication/property responsive browser suite: passed at 360, 390, 768, 1024 and 1440px.
- inventory responsive browser suite: passed at 360, 390, 768, 1024 and 1440px.
- frontend production build and Worker dry-run: passed.

The browser viewport cases now run concurrently after a single fixture setup, retaining the same assertions while keeping QA within deterministic automation time limits.

## Required staging configuration and remaining blockers

1. Store a unique 32+ character `BETTER_AUTH_SECRET` and exact HTTPS `BETTER_AUTH_URL` in the Worker environment.
2. Configure a verified Resend sending domain, restricted `RESEND_API_KEY`, approved `AUTH_EMAIL_FROM`, SPF/DKIM/DMARC, and bounce/complaint monitoring. Test real delivery, expiry timing and link handling in an inbox.
3. Configure Turnstile site/secret keys and exact hostname. Test real signup, resend and recovery challenges, expired tokens, hostname/action rejection and accessibility.
4. Bind staging/production D1 databases, inspect remote migration history and rehearse backup/restore and rollback.
5. From two external networks, confirm Cloudflare supplies distinct valid `CF-Connecting-IP` values and rate limits do not collapse them. Confirm the Worker is not exposed through a non-Cloudflare origin path.
6. Measure deployed Worker latency/CPU and add production observability without logging tokens, action URLs or secrets.

No live provider delivery, production secret injection, remote migration or deployment is claimed. Phase 4 remains unstarted.

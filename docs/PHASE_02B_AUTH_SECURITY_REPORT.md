# Phase 2B authentication security report

## Delivered

- Better Auth email verification is sent on signup and unverified sign-in; automatic sign-in after verification is disabled.
- Unverified sessions are denied at the protected organization/portfolio API boundary.
- Generic resend, forgot-password and reset-password flows are exposed through an explicit auth-route allowlist.
- Password reset requires the official Better Auth token flow and revokes existing sessions.
- Provider-neutral branded HTML/plain-text email templates use a Resend Worker adapter and `ExecutionContext.waitUntil`. Delivery errors log only the error class.
- Signup, verification resend and recovery are protected by Turnstile Siteverify in non-local environments. Success, expected action and hostname are checked. Missing production configuration fails closed.
- Verification and password-reset tokens have explicit one-hour validity. Sensitive authentication endpoints use explicit database-backed limits, and production rate-limit identity is derived only from Cloudflare's trusted edge header.
- The existing Phase 3A responsive workspace and mobile account menu are preserved.

No authentication schema rewrite was required: migration `0002_phase2_auth.sql` already contains Better Auth's user verification and verification-token tables. Existing users remain unverified until they complete verification; no migration silently marks them verified.

## Endpoint allowlist

`get-session`, `sign-up/email`, `sign-in/email`, `sign-out`, `send-verification-email`, `verify-email`, `request-password-reset`, and `reset-password` are allowed. `security-config` is a StayProof-owned read-only endpoint returning only the public Turnstile site key. Every other Better Auth route returns 404.

## Owner configuration checklist

1. Verify a sending domain in Resend and create a restricted API key.
2. Store `RESEND_API_KEY` and `AUTH_EMAIL_FROM` as Worker secrets/configuration. Never prefix either with `VITE_`.
3. Create a Turnstile widget for the exact production hostname.
4. Store `TURNSTILE_SECRET_KEY` as a Worker secret; set public `TURNSTILE_SITE_KEY` and exact `TURNSTILE_HOSTNAME` bindings.
5. Set production `BETTER_AUTH_URL` to the exact HTTPS origin and store a unique 32+ character `BETTER_AUTH_SECRET`.
6. Apply existing versioned D1 migrations to staging, deploy, and test signup, verify, resend, reset, expired/replayed links, and session revocation before production.
7. Configure DNS authentication and monitor Resend delivery/bounce health without recording tokens or reset URLs.

Local Turnstile may be omitted only when `BETTER_AUTH_URL` has hostname `localhost` or `127.0.0.1`. Email delivery is never faked: signup/resend/recovery return 503 until Resend is configured.

## Validation and residual work

Automated tests cover email content escaping, Turnstile allow/deny/provider-failure behavior and a real Better Auth/D1 lifecycle through a key-protected localhost capture adapter. The lifecycle verifies unverified denial, verification-link consumption, verified sign-in, generic unknown-email recovery, password reset, old-session invalidation, old-password rejection and reset-token replay rejection. Separate production-mode checks verify missing Turnstile configuration fails closed and database-backed authentication rate limiting returns HTTP 429. Phase 2, Phase 3A manager-scope and browser suites now create verified users through the same real verification flow.

The capture adapter is enabled only when the configured authentication URL is loopback, `APP_ENV` is not `production`, and a test key is present. Its retrieval endpoint requires that key. It is not a staging or production delivery fallback.

Real Resend delivery, DNS reputation, bounce handling and Cloudflare's live Turnstile service still require owner-provided staging credentials. D1 cannot provide the transaction guarantees available in PostgreSQL for the multi-step password reset/session revocation operation; Better Auth reports failures, and this constraint remains documented.

The integrated security remediation upgrades Better Auth from 1.6.34 to 1.7.25, resolving `GHSA-44jh-23m7-hpcf`, and sanitizes authentication IP headers before Better Auth receives them. See [Security remediation report](SECURITY_REMEDIATION_REPORT.md).

Commands executed through 2026-11-16:

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`, `npm run build`, and `npm run build:worker`: passed. The unit suite reported 9/9 passing tests.
- `npm run test:phase2`, `npm run test:phase2b`, `npm run test:phase2b:production` and `npm run test:phase3a`: passed against isolated local D1 states.
- `npm run test:ui`: passed for public authentication and the verified authenticated dashboard at 360, 390, 768, 1024 and 1440 pixels.

## UX references

The auth journey retains StayProof's existing visual system. GOV.UK's public password and email-confirmation patterns informed explicit constraints, time-limited link language and clear “check your email” transitions. IBM Carbon's public form guidance informed visible labels, nearby persistent errors, disabled submit actions and progress feedback. No external layout or proprietary asset was copied.

## Phase boundary

This phase adds no inventory, QR, inspection, billing, BLE, hardware-alert or fabricated dashboard behavior. The next approved scope should be Phase 3B inventory foundations: tenant-scoped asset records and placement only, with no inspection or evidence workflows until separately approved.

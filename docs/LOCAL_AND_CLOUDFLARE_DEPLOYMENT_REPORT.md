# Local authentication and Cloudflare staging gate

Report date: 2026-11-17

Branch: `reliability/local-auth-staging`

Base: `security/auth-readiness-remediation` (`bd421c5`)
Production deployment: not attempted

## Final gate status

| Gate       | Status           | Evidence                                                                                                                 |
| ---------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| LOCAL      | **PASS**         | Real Worker/D1/API and Chrome journeys passed on `http://127.0.0.1:5173`.                                                |
| STAGING    | **BASIC PASS**   | Worker, assets and D1 are live; health, signed-out session, configuration and owner-run registration/sign-in passed.     |
| REAL EMAIL | **LIMITED PASS** | Resend delivered a real verification message and its link worked for the Resend account owner using the provider sender. |
| TURNSTILE  | **BASIC PASS**   | A hostname-restricted managed widget protected the successful owner-run registration; adversarial cases remain untested. |

## Confirmed local failure and fix

The original `Authentication is unavailable.` response was the Worker's intended fail-closed behavior. `.dev.vars` was absent, so Wrangler had no `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` or `APP_ENV`. The example also taught `BETTER_AUTH_URL=http://127.0.0.1:8787` even though the browser used Vite at `http://127.0.0.1:5173`. During diagnosis, multiple stale Wrangler/Vite process trees were also found accepting the development ports.

`npm run dev:local` now performs a local-only bootstrap:

1. verifies Node.js 22.13+ and npm;
2. creates or repairs ignored `.dev.vars` without replacing valid values;
3. generates separate cryptographically secure Better Auth and capture keys;
4. fixes the exact origin at `http://127.0.0.1:5173` and `APP_ENV=development`;
5. applies only pending versioned D1 migrations;
6. builds the Vite assets required by Wrangler;
7. starts one Wrangler process on port 5173, serving both assets and `/api`; and
8. prints the app and local inbox URLs without printing secrets.

The one-process default avoids Windows orphan processes and localhost/127.0.0.1 cookie and origin mismatches. Optional hot reload remains available through the existing Vite 5173 → Worker 8787 proxy commands.

## Local inbox and security boundary

Normal local development now defaults to `LOCAL_AUTH_FAST_PATH=true`: registration creates an email-verified local test user and a normal Better Auth session, then the frontend confirms that session before entering organization onboarding. Setting the flag to `false` restores the complete inbox verification journey. The fast path additionally requires `APP_ENV=development`, the bootstrap-only `LOCAL_D1_ISOLATED=true` marker and the exact `http://127.0.0.1:5173` configured and request origins. Any requested fast path outside those conditions fails closed with HTTP 503.

The existing in-memory capture provider remains the delivery adapter. A new local inbox is available at:

`http://127.0.0.1:5173/api/auth/dev-inbox`

It is enabled only when all of these are true:

- the configured Better Auth hostname is loopback;
- `APP_ENV` is not `production`; and
- a generated `AUTH_EMAIL_CAPTURE_KEY` exists.

The listing contains recipient, message type and capture time, but no verification/reset token or provider action URL. Clicking **Open secure link** follows a local opaque ID redirect to the real Better Auth link. Verification is never bypassed or automatically granted. The existing keyed automation endpoint remains for tests. Every inbox route returns 404 when capture is disabled, and staging must never have `AUTH_EMAIL_CAPTURE_KEY`.

Password-reset delivery now translates Better Auth's generated API URL into the same-origin React reset form while preserving the real token. Callback origins are restricted to the configured application origin. This fixed a human-browser defect that API-only tests had not exposed.

`AUTH_TOKEN_TTL_SECONDS` is an optional development-only QA binding. It is ignored in production and defaults to 3,600 seconds. It was temporarily set to one second in the isolated local state to prove that expired verification and reset tokens are rejected, then removed.

## Local results

- Blank bootstrap generated private configuration, migrated a fresh D1 database through migrations 0001–0004, built assets and started successfully.
- Re-running bootstrap preserved the `.dev.vars` checksum and local D1 records.
- Ctrl+C on the final single-process command released port 5173 without an orphan listener.
- `GET /api/health`: HTTP 200, `{"status":"ok"}`.
- `GET /api/auth/get-session` while signed out: HTTP 200, `null`.
- Real registration, captured verification link, verified sign-in and organization creation: passed.
- Unverified sign-in denial and protected-route denial after logout: passed.
- Session persistence across refresh and account persistence across application restart: passed.
- Verification link replay and reset token replay rejection: passed.
- Real one-second verification and reset-token expiry rejection: passed.
- Known/unknown password recovery responses remained indistinguishable.
- Reset invalidated the prior session; old password failed; new password succeeded.
- Phase 2 organization isolation, Phase 3A property authorization and Phase 3B inventory isolation passed.
- Chrome QA passed at 360, 390, 768, 1024 and 1440 pixels. The local registration/recovery journey passed at 390 × 844.

No existing user database was reset. Destructive expiry testing used the dedicated D1 state in this separate Git worktree.

## Cloudflare staging configuration

`wrangler.staging.toml.example` documents the required shape. An ignored, concrete `wrangler.staging.toml` was used for staging:

- Worker: `stayproof-staging`
- URL: `https://stayproof-staging.stayproof-ng.workers.dev`
- D1: `stayproof-staging-db` (`89262ace-e163-44e4-abbf-a34e6291309e`)
- `APP_ENV=production`
- exact HTTPS `BETTER_AUTH_URL`
- exact `TURNSTILE_HOSTNAME`
- public `TURNSTILE_SITE_KEY`
- provider test sender `StayProof <onboarding@resend.dev>`
- hostname-restricted managed Turnstile widget

Encrypted Worker secrets:

- `BETTER_AUTH_SECRET`
- `RESEND_API_KEY`
- `TURNSTILE_SECRET_KEY`

All four versioned migrations were applied remotely. The Worker and assets were deployed on 2026-11-17. All three encrypted bindings exist. `AUTH_EMAIL_CAPTURE_KEY` and `AUTH_TOKEN_TTL_SECONDS` are absent and forbidden on staging. Production requires a separate Worker, database, custom domain and secret set; none was created.

## Staging acceptance completed

- Wrangler was authorized through Cloudflare's official device flow; no password or token entered source control.
- Collision checks found no existing Worker or D1 database with the staging names before creation.
- `GET /api/health`: HTTP 200, `{"status":"ok"}`, confirming remote D1 connectivity.
- `GET /api/auth/get-session` while signed out: HTTP 200, `null`.
- `GET /api/auth/security-config`: HTTP 200 with the intended public Turnstile site key.
- The application shell returned HTTP 200 over HTTPS.
- The owner completed a real browser registration, managed Turnstile challenge, Resend inbox receipt, verification-link operation and verified sign-in.
- Cloudflare lists `BETTER_AUTH_SECRET`, `RESEND_API_KEY` and `TURNSTILE_SECRET_KEY` as encrypted secret bindings; values were not printed or committed.

This does not establish general public email readiness. `onboarding@resend.dev` is a provider test identity and the verified flow is limited to the Resend account owner's recipient address. Arbitrary-recipient verification requires an owner-controlled domain with authenticated DNS records.

## Safe deployment sequence

Steps completed: Wrangler authorization, collision inspection, staging D1 creation, ignored configuration, managed Turnstile widget, encrypted bindings, migrations, production build and deliberate `stayproof-staging` deployment.

Before production:

1. Review and approve this PR against `security/auth-readiness-remediation`.
2. Obtain and authenticate an owner-controlled sending domain.
3. Complete the remaining live acceptance matrix, including arbitrary-recipient inbox receipt and external-network rate limiting.
4. Review logs and latency without recording tokens, links, credentials or personal data.
5. Obtain human approval. Do not automatically merge or deploy production.

## CI/CD and pull-request position

Pull request: [#11 — Local-first authentication and Cloudflare staging gate](https://github.com/youngprof-of-tech/stayproof/pull/11), targeting `security/auth-readiness-remediation`.

The branch is based directly on the latest verified security remediation, which already contains the integrated authentication, product documentation, property hierarchy and inventory work. The dirty Phase 4A worktree was not modified or included. Existing stacked pull requests were not merged, closed or retargeted.

The new GitHub Actions workflow performs read-only checkout plus format, lint, type, unit, frontend build and Worker dry-run checks. It has no Cloudflare credential, migration or deployment step. A future staging deployment must use an explicitly approved branch or manual trigger and a staging-only database; production automation remains absent.

## Remaining security and readiness work

- Purchase an owner-controlled domain before public launch; configure SPF, DKIM and DMARC and replace the Resend provider test sender.
- Test arbitrary-recipient delivery, spam placement, resend, password recovery, bounce and complaint behavior.
- Complete missing, invalid, replayed, wrong-hostname/action and provider-failure Turnstile cases against staging.
- Complete two-network client-IP/rate-limit verification plus latency and privacy-safe log review.
- Complete staging authorization/isolation regression tests and the remainder of the 20-item live acceptance matrix.
- Rehearse D1 backup/export and restore before production approval.

Staging is usable for owner testing, but production and unrestricted public registration are not approved.

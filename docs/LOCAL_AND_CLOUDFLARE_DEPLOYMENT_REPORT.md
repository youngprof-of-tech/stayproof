# Local authentication and Cloudflare staging gate

Report date: 2026-11-17

Branch: `reliability/local-auth-staging`

Base: `security/auth-readiness-remediation` (`bd421c5`)
Production deployment: not attempted

## Final gate status

| Gate       | Status      | Evidence                                                                                             |
| ---------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| LOCAL      | **PASS**    | Real Worker/D1/API and Chrome journeys passed on `http://127.0.0.1:5173`.                            |
| STAGING    | **BLOCKED** | `npx wrangler whoami` reports that Wrangler is not authenticated. No staging resource was created.   |
| REAL EMAIL | **BLOCKED** | No owner-authorized Resend account, verified sending domain or recipient-delivery test is available. |
| TURNSTILE  | **BLOCKED** | No owner-authorized staging hostname or live Turnstile site/secret keys are available.               |

## Confirmed local failure and fix

The original `Authentication is unavailable.` response was the Worker's intended fail-closed behavior. `.dev.vars` was absent, so Wrangler had no `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` or `APP_ENV`. The example also taught `BETTER_AUTH_URL=http://127.0.0.1:8787` even though the browser used Vite at `http://127.0.0.1:5173`. During diagnosis, multiple stale Wrangler/Vite process trees were also found accepting the development ports.

`npm run dev:local` now performs a local-only bootstrap:

1. verifies Node.js 22.12+ and npm;
2. creates or repairs ignored `.dev.vars` without replacing valid values;
3. generates separate cryptographically secure Better Auth and capture keys;
4. fixes the exact origin at `http://127.0.0.1:5173` and `APP_ENV=development`;
5. applies only pending versioned D1 migrations;
6. builds the Vite assets required by Wrangler;
7. starts one Wrangler process on port 5173, serving both assets and `/api`; and
8. prints the app and local inbox URLs without printing secrets.

The one-process default avoids Windows orphan processes and localhost/127.0.0.1 cookie and origin mismatches. Optional hot reload remains available through the existing Vite 5173 → Worker 8787 proxy commands.

## Local inbox and security boundary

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

`wrangler.staging.toml.example` defines the required shape but is intentionally undeployable until its placeholders are replaced with real values:

- Worker: `stayproof-staging`
- D1: `stayproof-staging-db`
- `APP_ENV=production`
- exact HTTPS `BETTER_AUTH_URL`
- exact `TURNSTILE_HOSTNAME`
- public `TURNSTILE_SITE_KEY`
- verified `AUTH_EMAIL_FROM`
- actual staging D1 database ID

Encrypted Worker secrets:

- `BETTER_AUTH_SECRET`
- `RESEND_API_KEY`
- `TURNSTILE_SECRET_KEY`

`AUTH_EMAIL_CAPTURE_KEY` and `AUTH_TOKEN_TTL_SECONDS` are forbidden on staging. Production requires a separate inactive Worker, database, hostname and secret set; none was created.

## Authorization and provider blockers

Wrangler returned: `You are not authenticated. Please run wrangler login.` The required owner action is:

```sh
npx wrangler login
```

Complete the official Cloudflare browser authorization and then resume this task. Do not provide a Cloudflare password. After authorization, the engineer must inspect existing resource names, create `stayproof-staging-db` only if collision-free, copy its real ID to ignored `wrangler.staging.toml`, review remote migration history, and apply migrations before deployment.

Live acceptance also requires:

1. an owner-controlled Resend account;
2. a verified sending domain/identity with SPF and DKIM (and preferably DMARC);
3. the Resend key stored through `wrangler secret put`, never chat or Git;
4. a Turnstile widget restricted to the exact staging hostname; and
5. site/secret keys stored in the correct public/encrypted bindings.

No live email acceptance can be claimed until a real recipient confirms receipt and link operation. No Turnstile pass can be claimed until valid, missing, invalid, wrong-hostname/action and provider-failure cases run against the deployed hostname.

## Safe deployment sequence

1. Review and approve this PR against `security/auth-readiness-remediation`.
2. Authorize Wrangler with the official browser flow.
3. Inventory existing Cloudflare resources and avoid name collisions.
4. Create only the staging D1 database and record its real ID in ignored configuration.
5. Configure the verified Resend sender and staging Turnstile widget.
6. Store all three secrets using Cloudflare encrypted bindings.
7. list and review remote migrations; apply them to staging only.
8. build and deploy `stayproof-staging` deliberately.
9. execute the 20-item live acceptance matrix from the task brief, including real inbox receipt and external-network rate limiting.
10. review logs and latency without recording tokens, links, credentials or personal data.
11. obtain human approval. Do not automatically merge or deploy production.

## CI/CD and pull-request position

Pull request: [#11 — Local-first authentication and Cloudflare staging gate](https://github.com/youngprof-of-tech/stayproof/pull/11), targeting `security/auth-readiness-remediation`.

The branch is based directly on the latest verified security remediation, which already contains the integrated authentication, product documentation, property hierarchy and inventory work. The dirty Phase 4A worktree was not modified or included. Existing stacked pull requests were not merged, closed or retargeted.

The new GitHub Actions workflow performs read-only checkout plus format, lint, type, unit, frontend build and Worker dry-run checks. It has no Cloudflare credential, migration or deployment step. A future staging deployment must use an explicitly approved branch or manual trigger and a staging-only database; production automation remains absent.

## Remaining security and readiness work

- Cloudflare owner authorization and actual staging resource inspection.
- Real Resend domain, delivery, bounce and complaint testing.
- Live Turnstile accessibility and hostname/action/failure testing.
- Staging migrations, HTTPS acceptance, two-network client-IP/rate-limit verification and latency/log review.
- Backup/export and restore rehearsal before production approval.

Until those actions are completed, staging, real email and Turnstile remain blocked rather than passed.

# StayProof

StayProof is a shortlet accountability platform. The current stacked Phase 6A branch includes the authenticated organization foundation, property and inventory records, cleaning and maintenance accountability, private evidence, Owner Viewer oversight, and secure scoped team invitations. It is a staging product, not a production release.

## Local development

Use Node.js 22.13+ and npm. No Cloudflare login, email provider, domain, Turnstile account or manually copied secret is required. From the repository root:

```sh
npm ci
npm run dev:local
```

The command validates local tooling, creates the ignored `.dev.vars` when needed, generates separate cryptographically secure authentication and inbox keys, applies pending local D1 migrations, builds the frontend and serves the app and API from one Worker at [http://127.0.0.1:5173](http://127.0.0.1:5173). Existing valid secrets and `.wrangler` database state are retained across restarts.

Phase 4B photo evidence uses the `EVIDENCE_BUCKET` R2 binding. `wrangler dev` automatically supplies a persistent local R2 emulator under `.wrangler/state`; local photo testing does not contact the staging bucket, require R2 credentials or incur Cloudflare storage charges.

Phase 6C QR work is tracked in [the implementation report](docs/PHASE_06C_REPORT.md). See the [QR asset guide](docs/QR_ASSET_GUIDE.md) for the secure-label workflow and its physical-proof limitations.

`npm run dev:local` enables `LOCAL_AUTH_FAST_PATH=true` and its local-only D1 marker by default. A newly registered local test account is marked verified by the server, receives a normal Better Auth session and enters the dashboard immediately. This works only for the exact `http://127.0.0.1:5173` development runtime with local Worker bindings; invalid or deployed combinations fail closed.

To exercise the complete verification and recovery flow locally, set `LOCAL_AUTH_FAST_PATH=false` in the ignored `.dev.vars` file and restart `npm run dev:local`. The local inbox continues to capture verification and reset messages without contacting Resend. See [Local authentication modes](docs/LOCAL_AUTHENTICATION.md).

Registration and recovery messages are captured locally without internet delivery. After requesting one, use the **Open local email inbox** button or open [http://127.0.0.1:5173/api/auth/dev-inbox](http://127.0.0.1:5173/api/auth/dev-inbox). The inbox is available only for loopback development, lists no token or action URL, and opens the actual time-limited Better Auth link through a local redirect. It is disabled whenever `APP_ENV=production` and must never be configured on a deployed Worker.

For optional hot-reload work, `npm run dev:worker` still starts the Worker on 8787 and `npm run dev` starts Vite on 5173 with `/api` proxied to that Worker. The generated `BETTER_AUTH_URL` remains the exact browser origin `http://127.0.0.1:5173`; do not mix `localhost` with `127.0.0.1`.

Production authentication trusts only Cloudflare's edge-generated `CF-Connecting-IP` for per-client rate limiting. Do not expose the Worker through a path that bypasses Cloudflare or rewrites this header.

## Validation

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:phase2
npm run test:phase2b # requires an isolated local Worker with the capture key
npm run test:phase2b:production # requires the production-mode local test Worker
npm run test:phase3a # requires an isolated local Worker; see Phase 3A report
npm run test:phase3b
npm run test:phase4a
npm run test:phase4b
npm run test:phase4c
npm run test:phase5a
npm run test:phase5b
npm run test:phase5c
npm run test:phase6a
npm run test:phase6a:ui
npm run test:navigation:ui
npm run test:local-auth:ui
npm run test:local-auth:expiry # isolated Worker with AUTH_TOKEN_TTL_SECONDS=1
npm run build
npm run build:worker
```

Phase 6A.1 adds durable cleaner-location authorization, SQL-first Team workspace scoping, acceptance-guard-dependent provisioning, invitation abuse limits, token removal from browser history, and post-acceptance staff scope/deactivation controls. Location Manager invitation creation remains disabled until its membership and location grants can be provisioned without any transient organization-wide access.

Phase 6B adds authenticated A4 accountability reports for cleaning, guest condition, maintenance and neutral investigations. Reports are immutable private snapshots with canonical manifests and digests. Retention periods, preservation holds and lifecycle requests are recordable, while destructive deletion and public sharing remain disabled pending approval. See [the Phase 6B report](docs/PHASE_06B_REPORT.md).

## Layout

- `apps/web` holds the React shell and Tailwind styles.
- `apps/api` holds the Worker entry point, HTTP handler and Drizzle D1 adapter.
- `apps/api/auth` holds provider-neutral authentication email content and the Turnstile server validator; the Worker adapts these to Resend and Cloudflare execution context.
- `apps/api/portfolio.ts` defines portable property validation and repository contracts. The D1 adapter enforces tenant and location scope.
- `packages/application` holds provider interfaces using standard TypeScript and Web types.
- `migrations` holds reviewed D1 SQL. `tests` covers the portable HTTP handler.

## Deployment

Staging and production require separate Workers, D1 databases, secrets and hostnames. Start from `wrangler.staging.toml.example`, but never deploy it with placeholders. Authenticate using the official `npx wrangler login` browser flow or a least-privilege CI API token; never share a Cloudflare password or API key in chat.

```sh
npx wrangler login
npx wrangler d1 create stayproof-staging-db
# Copy the returned real D1 ID into ignored wrangler.staging.toml.
npm run build
npx wrangler d1 migrations list stayproof-staging-db --remote --config wrangler.staging.toml
npx wrangler d1 migrations apply stayproof-staging-db --remote --config wrangler.staging.toml
# Set BETTER_AUTH_SECRET, RESEND_API_KEY and TURNSTILE_SECRET_KEY with `wrangler secret put`.
npx wrangler deploy --config wrangler.staging.toml
```

Use a verified Resend sending identity and a Turnstile widget restricted to the exact staging hostname before deployment. `APP_ENV=production` is required for staging security behavior. Never add `AUTH_EMAIL_CAPTURE_KEY` to staging. Production remains inactive until separately approved. See [the deployment report](docs/LOCAL_AND_CLOUDFLARE_DEPLOYMENT_REPORT.md).

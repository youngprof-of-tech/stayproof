# StayProof

StayProof is a shortlet accountability platform. Phase 3A adds an authenticated multi-location property hierarchy to the account and organization foundation.

## Local development

Use Node.js 22.12+ and npm. From the repository root:

```sh
npm ci
npm run db:migrate:local
npm run build
npm run dev:worker
```

Before starting Wrangler, copy `.dev.vars.example` to `.dev.vars`. Set `APP_ENV=development` and set `BETTER_AUTH_SECRET` to a fresh cryptographically random value of at least 32 characters. Use `http://127.0.0.1:8787` for `BETTER_AUTH_URL` and open that exact origin. Signup, resend and password recovery require `RESEND_API_KEY` and `AUTH_EMAIL_FROM`; the sender/domain must be verified in Resend. Turnstile is optional only on localhost outside production mode. Production requires `APP_ENV=production`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` and `TURNSTILE_HOSTNAME` and fails closed if they are absent. `AUTH_EMAIL_CAPTURE_KEY` is exclusively for isolated localhost automation and must never be configured in staging or production.

Production authentication trusts only Cloudflare's edge-generated `CF-Connecting-IP` for per-client rate limiting. Do not expose the Worker through a path that bypasses Cloudflare or rewrites this header. Staging must confirm two public clients receive independent rate-limit buckets and direct `X-Forwarded-For` input is ignored.

In another terminal run `npm run dev` for Vite with hot reload. Open http://localhost:5173 or use http://localhost:8787 to view the built bundle served by Wrangler. Request http://localhost:8787/api/health to check the actual local D1 database. Expect HTTP 200 and `{"status":"ok"}` after migrations. A missing migration or failed query gives HTTP 503. Both commands use Wrangler's default local state under `.wrangler/`. The health endpoint needs only the local DB binding. Authentication requires the two settings above. To use the Vite proxy for signed-in development, set BETTER_AUTH_URL to the exact Vite origin and restart Wrangler.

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
npm run build
npm run build:worker
```

## Layout

- `apps/web` holds the React shell and Tailwind styles.
- `apps/api` holds the Worker entry point, HTTP handler and Drizzle D1 adapter.
- `apps/api/auth` holds provider-neutral authentication email content and the Turnstile server validator; the Worker adapts these to Resend and Cloudflare execution context.
- `apps/api/portfolio.ts` defines portable property validation and repository contracts. The D1 adapter enforces tenant and location scope.
- `packages/application` holds provider interfaces using standard TypeScript and Web types.
- `migrations` holds reviewed D1 SQL. `tests` covers the portable HTTP handler.

## Deployment

Use an authorized Cloudflare account and create separate D1 databases for staging and production. Copy `wrangler.toml` to the ignored `wrangler.production.toml` at the repository root. Set the actual database name and ID and select a distinct Worker name for each environment. The checked-in ID is local only. Authenticate through Wrangler or inject `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` through the CI secret store.

```sh
npx wrangler d1 create stayproof-prod
npm run build
npx wrangler d1 migrations list stayproof-prod --remote --config wrangler.production.toml
npx wrangler d1 migrations apply stayproof-prod --remote --config wrangler.production.toml
npx wrangler deploy --config wrangler.production.toml
```

Review and back up an existing target before applying migrations. Smoke-test the two product links and `/api/health` at the deployed URL. See [the roadmap](docs/ROADMAP.md) for feature sequencing.

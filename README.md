# StayProof

StayProof is the Phase 1 foundation for a shortlet asset-protection platform. The shell introduces Verify and Guard Lite. The only API is `GET /api/health`.

## Local development

Use Node.js 22.12+ and npm. From the repository root:

```sh
npm install
npm run db:migrate:local
npm run build
npm run dev:worker
```

The first verified install should produce package-lock.json. Commit it and use npm ci for subsequent clean installs.

In another terminal run `npm run dev` for Vite with hot reload. Open http://localhost:5173 or use http://localhost:8787 to view the built bundle served by Wrangler. Request http://localhost:8787/api/health to check the actual local D1 database. Expect HTTP 200 and `{"status":"ok"}` after migrations. A missing migration or failed query gives HTTP 503. Both commands use Wrangler's default local state under `.wrangler/`. No account, environment variables or credentials are needed locally.

## Validation

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run build:worker
```

## Layout

- `apps/web` holds the React shell and Tailwind styles.
- `apps/api` holds the Worker entry point, HTTP handler and Drizzle D1 adapter.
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

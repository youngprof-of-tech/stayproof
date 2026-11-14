# Architecture

One Cloudflare Worker serves the production Vite bundle and same-origin API. Vite proxies API calls to Wrangler during development. React and Tailwind are presentation concerns. The Worker composes the HTTP handler with a Drizzle D1 adapter. Application ports use standard TypeScript and Web types so another host can supply a replacement adapter.

Future private evidence storage may use R2. Identity and organization authorization arrive in Phase 2 after evaluating portable authentication and production CPU budgets. Hardware ingestion and notification delivery are separate future adapters. No credentials are required for Phase 1 local development.

The full PRD describes release features. The roadmap governs implementation order. A free plan is a starting cost assumption, and the 5,000-user goal is a planning input pending workload measurement. PostgreSQL portability means replacing dialect-specific adapters and migrations while retaining application contracts, identifiers and business rules.

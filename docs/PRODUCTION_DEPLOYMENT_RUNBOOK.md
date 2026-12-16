# Production deployment runbook

No production deployment is authorized by this document.

## Release order

The current stacked dependency order is foundation → Phase 2/2B → 3A → 3B → 4A → 4B → 4C → 5A → 5B → 5C → 6A/6A.1 → 6B → 6C/6C.1 → 6D/6D.1 → 6E/6E.1 → 7A.1. Do not merge a child before its parent or squash away required migration history without a reviewed release branch.

## Required bindings and secret names

Bindings: `DB`, private `EVIDENCE_BUCKET`. Variables: `APP_ENV=production`, `BETTER_AUTH_URL`, `AUTH_EMAIL_FROM`, `TURNSTILE_SITE_KEY`, `TURNSTILE_HOSTNAME`, `INVITATION_EMAIL_ENABLED`. Secrets: `BETTER_AUTH_SECRET`, `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`. Never configure `LOCAL_AUTH_FAST_PATH`, `LOCAL_D1_ISOLATED` or `AUTH_EMAIL_CAPTURE_KEY` in staging/production.

## Candidate procedure

1. Confirm clean commit, approved PR dependency order, passing CI and acceptance evidence.
2. Run formatting, lint, TypeScript, dependency audit, cumulative tests, browser checks, build and Worker dry-run.
3. Inventory current Worker version/bindings and database migrations; record counts.
4. Create and restore-test the D1 backup and record R2 object inventory.
5. Review pending migrations. Apply only immutable, additive migrations in numeric order.
6. Deploy the exact candidate commit to staging. Verify headers, health, auth, role denials, existing data and high-value workflows.
7. Obtain Phase 7A.2, privacy/legal and commercial approval.
8. For a separately authorized production release, repeat backup/migration/deployment checks against production-specific resources. Never reuse staging D1, R2 or secrets.

## Rollback

- Code failure: deploy the recorded prior Worker version/commit.
- Compatible additive migration: retain schema and roll back code.
- Data corruption: invoke the disaster-recovery runbook; never improvise destructive SQL.
- Email or Turnstile failure: fail closed and suspend onboarding rather than bypass verification.

## Acceptance

Zero failed security tests; clean fresh/upgrade migration checks; backup restore proven; p95/error/resource telemetry within approved limits; verified external email/recovery; authenticated multi-role journeys; physical QR/offline tests; privacy/legal and product-owner signatures.

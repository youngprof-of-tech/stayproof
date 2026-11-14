# Security

The only Phase 1 API is a read-only readiness probe. It performs a real database query, uses no-store responses, and returns generic failure details. Keep secrets in environment-specific secret stores. Commit example files only and keep staging resources separate from production.

Before Phase 2 launch, enforce secure cookies, session invalidation, CSRF/origin validation, bounded authentication attempts and server-side membership checks. An ID supplied by a client never grants access. Add tenant-bound audit entries and denial tests for each protected endpoint.

For later evidence workflows, enforce private storage, authorization before short-lived access, upload limits and consistent deletion. For device ingestion, bind credentials to the assigned device and organization, support revocation, and handle replay and duplicate delivery. Confirm privacy and retention obligations before collecting guest or operator data.

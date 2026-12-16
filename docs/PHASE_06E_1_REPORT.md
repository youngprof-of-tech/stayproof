# Phase 6E.1 reliability and security remediation report

Date: 2026-12-16

Branch: `phase-6e/offline-field-reliability`

PR: [#26](https://github.com/youngprof-of-tech/stayproof/pull/26)

## Findings and corrections

1. **Interrupted operations:** queue entries could remain `uploading` forever. Each claimed operation now records an owner and expiry. Startup maintenance returns an expired claim to `waiting` with the original idempotency key.
2. **Identity isolation:** the queue was keyed by email and a running request could outlive logout or account switching. It is now keyed by the stable authenticated user ID. Identity changes abort active requests, increment an in-memory generation and prevent late responses from updating or recreating deleted records. Session identity is rechecked before synchronization, before each operation and after every response.
3. **Cross-tab lease:** the fixed 30-second lease could expire during a slow upload. The global lease and active operation claim are renewed together. Every state transition verifies current lease ownership. An expired lease is recoverable; server idempotency remains the final duplicate barrier.
4. **Storage lifecycle:** successful requests atomically remove JSON, fields and photograph Blobs, leaving only a minimal seven-day receipt. Drafts count toward the 50 MiB account cap. Expired drafts and receipts are maintained at startup. Unsynchronized operations older than 30 days are retained as Requires review rather than deleted.
5. **Sequential observations:** later operations for the same workflow/resource can adopt the canonical version returned by an earlier successful local operation, but only when both shared the same original base version. Independent server changes still return conflict. Cleaning and stay-inspection drafts are item-scoped and every matching draft is restored.
6. **QR restoration:** presence, condition note, label integrity, serial comparison, functional result and selected authorized evidence references are restored. Identification proofs are never persisted. A restored observation still requires a fresh online lookup; replaced or revoked labels remain subject to the existing server rejection.
7. **Offline restart:** a minimal service worker caches only the public application shell and static same-origin assets. It never caches `/api` responses, sessions, credentials or private evidence. After a full offline reopen the shell loads, but server authorization is unavailable; IndexedDB work becomes actionable only after reconnection and session revalidation.
8. **Evidence recovery:** cleaning, stay and maintenance photographs are placed in IndexedDB before the first network request. A lost response leaves the exact original files and idempotency key for retry. Confirmed responses immediately remove local Blobs.
9. **Logout:** users receive an explicit destructive-data warning when pending or review-required local work exists. Purge aborts active requests before atomically deleting the current account's drafts, queue and receipts.

No D1 migration or Cloudflare resource change is required.

## Behavioral validation

The Phase 6E suite contains nine executable IndexedDB/fetch tests. It covers a slow request exceeding the original lease, two concurrent synchronizers, account switching during upload, abandoned-upload recovery, purge during a late response, sequential observations, role revocation, interrupted evidence with duplicate-safe retry, QR and multi-draft restart restoration, successful Blob cleanup and quota exhaustion. These tests use `fake-indexeddb`; they do not inspect implementation source strings.

The Chrome field simulation closes the active page while offline, reopens the application through the minimal cached shell, confirms IndexedDB persistence, reconnects, revalidates the session and synchronizes the checklist. It also exercises camera denial and 360, 390, 768, 1024 and 1440 px layouts. The final sample saved locally in 114 ms, recovered in 1,551 ms, observed 14 API requests across reload/revalidation and reported 1,040,077 bytes of origin storage.

Local results:

- Core tests: 26/26 passed.
- Phase 2, 2B, 3A, 3B, 4A, 4B, 4C, 5A, 5B, 5C, 6A, 6B, 6C, 6C bulk PDF, 6D and 6E passed. Email-dependent suites were run with the local fast path disabled and the private capture key kept out of output.
- All responsive/browser suites from the authentication shell through Phase 6E passed at their configured 320–1440 px viewports.
- Formatting, ESLint, TypeScript, production build and staging-config Worker dry run passed.
- Fresh D1: all 21 migrations applied under a short system-temp persistence path; 95 tables existed and `PRAGMA foreign_key_check` returned no rows.

The earlier fresh-D1 failure was reproduced only with Wrangler 4.162.0 under the deeply nested Windows workspace persistence path. The same unchanged migrations succeed under the short system-temp path. This is a Wrangler/Miniflare Windows path issue, not a migration defect; CI supplies a second clean Linux gate.

## Release status and remaining gates

Implementation commit `fb04e7dc5db446af63d13fd0848bab0650ed9b5e` was pushed to PR #26. GitHub's validation run passed 121 checks and the security workflow integration run passed 31 checks.

Before deployment, the existing staging D1 database was exported to the ignored local file `.wrangler/backups/stayproof-staging-pre-phase6e1-20261216-072016.sql` (88,559 bytes; SHA-256 `CA4C1BA2D38480563242E40B4AAEBA2AEBF18A361049765A01F7FEE3F04FEA6C`). The backup was restored into an isolated short-path local D1 instance: all restore commands succeeded, 95 tables were present and `PRAGMA foreign_key_check` returned no rows. Staging had no pending migrations, so none were applied. Pre-deployment counts were one user, one organization, one location, two units, four inventory records, zero cleaning jobs and one stay.

The validated commit was deployed to the existing `stayproof-staging` Worker at <https://stayproof-staging.stayproof-ng.workers.dev> as version `203acfbc-75f3-47b8-bdc8-3e935883ae48`. The existing D1 database, private R2 bucket, Worker identity, URL, variables and secrets were preserved. After deployment, `/api/health` and `/offline-shell.js` returned HTTP 200, an anonymous organization request returned HTTP 401, the remote foreign-key check remained clean and every recorded data count was unchanged. A real authenticated browser reload opened the existing `The District Lekki` workspace, displayed its two apartments, three active inventory records and one pending checkout inspection, and showed no release-blocking page error. The deployed offline shell was also confirmed not to cache `/api` routes.

Physical Android process termination, OS storage eviction, prolonged Nigerian mobile-network interruption, large real-camera images, cleaner/technician field acceptance and product-owner acceptance remain pending and will not be inferred from automation. The existing verified-sender-domain limitation still constrains broader staging email tests.

Phase 7A has not started.

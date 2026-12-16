# Offline synchronization architecture

## Boundary

The server remains authoritative. Phase 6E adds a browser-side reliability layer for field observations and private uploads; it does not move authorization, final submission, approval, access changes, reward fulfilment or QR-label authority to the device.

The implementation uses the browser's IndexedDB API directly, without a Cloudflare dependency or paid synchronization service. Database `stayproof-field-v1` contains versioned `drafts`, `queue` and `meta` stores. Records are scoped by a SHA-256 account key, organization, workflow and resource. Authentication credentials, session material, guest personal data, downloaded private evidence and QR secrets are not stored.

## Record lifecycle

1. A supported field edit is written to a version-1 local draft before the network request.
2. A network interruption creates one queue entry with a stable idempotency key, base server version and trusted route assembled by the application.
3. Reconnection or an explicit Retry action acquires an IndexedDB lease. A heartbeat renews both the global lease and current operation claim so slow uploads cannot create a second owner.
4. Requests execute oldest first. The same idempotency key is reused after a lost response.
5. HTTP 401/403 becomes `requires_review`; 404/409/410/412 becomes `conflict`. Neither state is silently retried or overwritten.
6. Other failures use exponential backoff capped at five minutes. There is no polling loop.
7. A confirmed response atomically removes the sensitive payload and Blobs and creates a minimal, expiring receipt. Authoritative server data is reloaded by the workflow.
8. Application startup recovers expired `uploading` claims. Identity changes abort in-flight fetches; every completion verifies the same account generation, lease owner and current server session.

Supported truthful states are Offline, Saved on this device, Waiting to synchronize, Uploading, Synchronized, Requires review and Synchronization failed.

## Workflow integration

- Cleaning checklist mutations use shared JSON drafts and queue entries.
- Stay inspection observations use the same queue and optimistic inspection version.
- Maintenance work notes persist locally, but repair submission remains online-only.
- QR payloads and observations can be drafted. Offline payloads are never labelled authorized; QR lookup and any expired one-time proof must be repeated online.
- Cleaning, stay-inspection and maintenance photographs use persistent Blob-backed queue records. Existing server evidence endpoints, private R2 objects and idempotency contracts are reused.

## Storage and privacy controls

- Maximum individual evidence file: 8 MiB.
- Maximum queued evidence per signed-in account: 50 MiB.
- Draft expiry: 14 days, enforced by startup maintenance. Minimal receipts expire after seven days.
- Unsynchronized operations are never expired silently. Records older than 30 days become Requires review.
- Quota errors produce an explicit storage-full message.
- Logout warns before destructive removal, aborts active synchronization and purges only the current account's drafts, queue and receipts before ending the session.
- Account switching changes the account hash, making previous records unreadable to the next user.
- The application cannot remotely erase data from a device that remains disconnected. Operators must use device controls or sign out on that device; this limitation must be included in field training and privacy review.

IndexedDB is not encrypted against the device owner, browser profile administrator or compromised device. Device lock, browser profile separation and prompt logout remain operational controls.

## Conflict recovery

Cancelled/reassigned jobs, stale versions, archived workflows, moved assets, replaced QR labels and revoked roles are returned to review. The queue retains the local observation until the signed-in user explicitly retries or discards it. Server records are never overwritten with last-write-wins behavior.

## Offline shell

The service worker caches only navigation shell responses and same-origin static assets. It excludes every `/api` request. A reopened offline browser can display the shell and retain IndexedDB work, but cannot claim current authorization or submit until the session is revalidated online. Credentials, private API responses and evidence are never placed in Cache Storage.

No D1 migration is required because the existing APIs already expose server idempotency, optimistic versions and current authorization checks.

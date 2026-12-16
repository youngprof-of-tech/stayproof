# Production security audit

Date: 2026-12-16

Scope: Phases 2–6E.1 on `phase-7a/production-readiness`. This is a source, migration and automated-behaviour audit, not a penetration-test certificate.

## Findings

| Area                          | Result                                         | Evidence or remaining gate                                                                                                                                                                                                                                    |
| ----------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication and sessions   | Controls present                               | Better Auth HTTP-only sessions, verified-email gate, origin checks, password-reset session revocation, enumeration-safe recovery and Cloudflare-derived rate-limit address are exercised by Phase 2/2B tests. Real-domain mail remains Phase 7A.2.            |
| Tenant and role isolation     | Controls present                               | Every reviewed adapter begins with session-derived organization scope and applies location/job/unit grants. Cumulative tests cover Manager, Cleaner, Maintenance and Owner Viewer cross-tenant denials.                                                       |
| Immediate revocation          | Controls present                               | Cleaner location, technician scope, viewer grants and invitation acceptance are rechecked per request. Offline synchronization revalidates session and authorization before every mutation and after responses.                                               |
| Invitations                   | Controls present                               | Hashed bearer tokens, expiry, acceptance guard, deterministic resend windows, revocation and durable transition claims are covered by Phase 6A/6A.1 tests.                                                                                                    |
| Evidence and reports          | Controls present                               | Opaque private R2 keys, parent authorization, current cleaner location grant, manager-only originals, bounded immutable reports and non-destructive holds are tested. No public object URL is issued.                                                         |
| QR integrity                  | Controls present                               | One-time context-bound identification grants, live workflow/asset/label checks, requirement snapshots, atomic lifecycle/review events and self-review denial are covered by Phase 6C/6C.1. A scan remains an observation, not proof.                          |
| Responsible Stay              | Controls present, operational approval pending | Disabled by default; immutable rule snapshots, evidence linkage, reliability rules and separate external fulfilment are covered by Phase 6D/6D.1. Privacy/legal/operator approval remains mandatory.                                                          |
| Offline isolation             | Hardened in 6E.1                               | Stable user-ID scoping, identity epoch, abort-on-switch, renewable leases and operation claims prevent cross-tab account attribution. Replayed requests recheck the server session.                                                                           |
| Service-worker cache          | Corrected in 7A.1                              | The worker previously intercepted every same-origin non-API GET. It now intercepts only navigation and an explicit public asset allowlist and rejects `private`/`no-store` responses. Executable tests deny API, evidence, report and arbitrary-path caching. |
| Validation and abuse controls | Controls present with monitoring gate          | Zod strict inputs, bounded list limits, idempotency, Turnstile, auth/invitation/QR/report limits and security headers are present. Provider dashboards must be monitored during pilot.                                                                        |
| Logging                       | Safe baseline                                  | Production exception output is limited to error names. Tokens, request URLs, emails, QR payloads and evidence identifiers are not logged. Operators must not add request bodies or query strings to logs.                                                     |

## Security headers

API responses now set `no-store`, `nosniff`, `DENY` framing, same-origin resource policy, no-referrer and restrictive permissions. Static assets use Cloudflare `_headers`; the camera permission remains same-origin for QR capture, while microphone and geolocation are disabled.

## Accepted limitations

- No custom domain, verified sender domain or external recovery acceptance exists yet.
- No independent third-party penetration test has been performed.
- Physical QR, Android interruption and multi-role human staging acceptance remain incomplete.
- D1 application-level append-only rules are not cryptographic tamper evidence.
- Browser-local data cannot receive remote deletion while the device is offline.

Production release is blocked until the Phase 7A.2 checklist is signed and real provider telemetry is reviewed.

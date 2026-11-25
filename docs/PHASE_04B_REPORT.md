# Phase 4B — private photo evidence and comparison

Report date: 2026-11-25  
Branch: `phase-4b/private-photo-evidence`  
Base: `fix/local-auth-fast-path` at `3046e7e`

## Outcome

Phase 4B adds private photographic evidence to the existing cleaning workflow without rebuilding authentication, property, inventory or cleaning. An assigned cleaner can upload BEFORE and AFTER JPEG, PNG or WebP images against a stable job item, see truthful preparation/upload/confirmation states, cancel an active upload, and retry a failed selection. Required evidence configured in the checklist snapshot is enforced by the server before submission.

Authorized managers and the assigned cleaner can view private thumbnails and display variants through authenticated Worker endpoints. Only an authorized manager can retrieve an original. The manager comparison shows both stages, uploader, trusted StayProof receipt time, separately labelled device-reported time, missing-image states and an accessible keyboard lightbox. Submission remains distinct from approval.

No staging/production deployment, customer capture, Phase 4C, maintenance, Owner Viewer, billing or hardware work was performed.

## Storage architecture

`PrivateStorage` remains provider-neutral. `r2PrivateStorage` is the Cloudflare adapter and uses only the Worker R2 binding. R2 has no public bucket route in the deployed configuration. Object keys are random and never returned by listing/detail APIs. Delivery resolves a stable evidence ID through organization, location and job authorization before reading the private object.

Local development uses Wrangler/Miniflare's persisted local R2 emulation. Cloudflare documents that local bindings are stored separately and do not affect remote buckets or billing: <https://developers.cloudflare.com/r2/local-development/>.

One upload writes:

- the byte-for-byte original;
- a square 320 × 320 JPEG thumbnail;
- an orientation-corrected display JPEG bounded to 1,600 pixels.

The browser creates display-only derivatives with Canvas to keep local development self-contained. The Worker independently validates the actual signature/structure, dimensions, size and SHA-256 digest of every received object before marking the evidence ready. Originals remain authoritative and unchanged. Derivatives are never treated as proof and do not replace originals.

Cloudflare Images was researched but not enabled. Its free plan currently includes 5,000 unique transformations per month and then charges for additional transformations. Enabling an Images binding later would be an explicit cost/capability decision, not a hidden dependency: <https://developers.cloudflare.com/images/pricing/>.

## Database migrations

- `0007_private_evidence.sql` adds evidence requirements to template/job item snapshots, evidence originals, private variants, idempotency and append-oriented evidence audit events.
- `0008_evidence_parent_tenant_key.sql` additively supplies the composite tenant parent key required by SQLite/D1 foreign-key validation. Applied `0007` history was not rewritten.

Every evidence record contains organization, location, unit, job, optional job-item and inventory subject, stage, uploader, private key, actual media type, verified size/dimensions, digest, processing state, trusted server receipt time, optional device time/offset and optional correction relationship. No inventory row is duplicated.

## Security and integrity controls

- Session identity supplies the actor; client user IDs and object keys are ignored.
- Cleaner upload requires exact assignment and an `in_progress` job.
- Manager retrieval respects company or assigned-location scope.
- Cross-organization, cross-location, unassigned-cleaner and guessed-ID access returns a non-disclosing result.
- Originals are manager-only and every authorized media read appends a safe audit event.
- The Worker accepts only decoded PNG/JPEG/WebP structure, not a filename or claimed MIME type.
- Originals are limited to 8 MiB; each derivative to 2 MiB; dimensions and ten-photo-per-subject/stage limits are enforced.
- Idempotency keys prevent duplicate logical uploads.
- Evidence is append-only; there is no replacement or public delete endpoint.
- If object writes succeed but the metadata batch fails, all newly written objects are removed.
- Submission rejects missing required ready evidence.
- Closed/submitted jobs reject new uploads; prior approved evidence remains addressable.
- Sensitive image bytes, private keys, tokens and action URLs are not logged.

## Evidence lifecycle

1. A versioned checklist marks selected BEFORE/AFTER items as requiring a photo.
2. The job snapshots that requirement.
3. The browser prepares display-only variants without using localStorage.
4. The authenticated Worker validates assignment, job state, idempotency, content, dimensions and limits.
5. Private R2 objects are written under opaque keys.
6. D1 metadata, variants, digest and receipt audit event are recorded.
7. Authorized endpoints stream private variants; manager original access is separately authorized and audited.
8. Submission checks required evidence. Manager review remains an explicit independent decision.
9. Corrections add evidence; no prior object is overwritten. The schema supports explicit `prior_evidence_id` version relationships.

## UX and design decisions

Public product examples informed principles, not copied layouts: Breezeway-style field-task clarity, Airbnb-like grouped photos and Linear-style compact status feedback. The StayProof design system, typography, colors and Lucide icons remain authoritative.

The 390 px cleaner experience uses one camera action per eligible item, large touch targets, visible required-photo labels, progress/failure/cancel states and no sensitive persistent offline media. The manager view places BEFORE and AFTER in parallel on wider screens and stacks them on phones. Missing evidence is explicit. Keyboard Left/Right/Escape controls are supported.

The existing Phase 4A checklist offline draft remains unchanged and still contains no photograph. Offline photo selection is labelled failed/pending rather than falsely successful; media is not stored in localStorage.

## Validation performed

- Baseline before implementation: format, ESLint, TypeScript, 14/14 unit tests, frontend build and Worker dry-run passed.
- Additive local migrations 0007 and 0008: passed against the existing isolated D1 database; no reset was performed.
- Unit/security tests: 16/16 passed, including actual-content image validation and cross-location/unassigned scope rules.
- Phase 4B D1/R2 test: passed with real multipart images, original byte integrity, required-evidence enforcement, malformed/oversized rejection, idempotent replay, private original authorization, cross-tenant denial, unassigned-cleaner denial and post-submission rejection.
- Phase 4B Chrome test: passed at 390 px and 1,440 px for camera/file upload, server confirmation, BEFORE/AFTER comparison, responsive layout and keyboard lightbox controls.
- Phase 2, Phase 2B, Phase 3A, Phase 3B and Phase 4A API regressions: passed.
- Phase 3B browser QA: passed at 360, 390, 768, 1,024 and 1,440 px.
- Phase 4A manager/cleaner browser QA and offline checklist retry: passed at 360, 390, 768, 1,024 and 1,440 px.
- Frontend production build and Worker dry-run with D1 plus R2 bindings: passed.

Synthetic one-pixel PNGs were used for automated evidence tests. No customer photograph or production storage was accessed.

## Privacy, retention and production gate

Real customer capture remains blocked until the product owner approves:

- retention periods by evidence/job state;
- who may request export, retirement or legal hold;
- how photographs containing guests, staff or bystanders are handled;
- data-subject request and deletion procedures;
- backup/restore expectations and loss communication;
- whether correction history may ever be cryptographically or regulatorily retained;
- customer terms, notices and lawful basis for photographic processing.

No deletion API is exposed in this phase. A future approved retirement workflow must preserve truthful unavailable-with-reason metadata and audit history rather than silently removing evidence.

## Cost and capacity

Cloudflare's current Standard R2 free allowance is 10 GB-month, one million Class A operations and ten million Class B operations monthly; beyond that, Standard storage is $0.015/GB-month, Class A operations $4.50/million and Class B operations $0.36/million, with Internet egress listed as free: <https://developers.cloudflare.com/r2/pricing/>.

An illustrative 20-photo job at a 3 MB average original plus 0.5 MB display and 0.08 MB thumbnail adds about 71.6 MB. One thousand such jobs add about 71.6 GB before retention. Storage growth, not initial operation counts, is therefore the first likely cost driver. Actual pilot measurements must replace this assumption before production approval.

## Staging configuration

Before a staging release:

1. Back up staging D1.
2. Create a dedicated private `stayproof-evidence-staging` R2 bucket; do not enable public access or reuse production storage.
3. Bind it as `EVIDENCE_BUCKET` to the existing staging Worker.
4. Apply only pending migrations 0007 and 0008.
5. Preserve authentication, Resend, Turnstile and existing D1 bindings.
6. Run the full evidence authorization/upload/retrieval suite against staging with synthetic images.
7. Confirm logs and bucket policies do not expose keys or bytes.

Production must use a separate private bucket and remains prohibited until privacy/retention approval.

## Known limitations

- Browser-generated derivatives are display aids. The Worker validates their independent media integrity but does not yet prove pixel equivalence to the original. Managers can retrieve the authoritative original; a future server-side processor can replace derivative generation without changing evidence IDs.
- Persistent offline photograph queues are intentionally excluded pending a privacy/storage/recovery design. Checklist offline drafts continue to work.
- Capture time is device-reported and untrusted. No EXIF location or authorship claim is made.
- There is no evidence deletion, export, legal-hold or retention scheduler before policy approval.
- Cloudflare Images processing is not enabled, so its free allowance and later billing are not incurred.

Phase 4C has not started.

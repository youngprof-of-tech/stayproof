# Evidence and comparison

## Evidence model

Each evidence item stores an opaque private object key, digest, media type, dimensions, byte size, processing state, uploader, organization, subject, workflow stage, trusted server receipt time and optional device-reported capture time with timezone/offset. Africa/Lagos is the default display timezone.

The original is preserved. Square thumbnails and display variants are separate records and may remove unsafe metadata. Before and after are observation stages, not mutable labels on an image. Replacement or correction creates a linked version and audit event.

## Comparison

Comparison aligns evidence for the same persistent subject across authorized stages. The interface must show date source, missing sides, processing failures and the observation result. Automated similarity may assist later but cannot declare loss, damage or responsibility without review.

## Access and lifecycle

Evidence inherits organization, location and workflow scope. Storage is private. Delivery uses a short-lived authorized URL or controlled stream. Listing pages use thumbnails. Originals require a justified capability and are logged.

Retention, legal hold, export and deletion policy must be approved before production capture. Deletion never leaves a falsely complete inspection. The record becomes unavailable with reason and audit history, subject to applicable policy.

The product may say “received by StayProof at” for server time and “device reported capture time” for device metadata. It must not claim that ordinary image metadata proves when, where or by whom an image was created.

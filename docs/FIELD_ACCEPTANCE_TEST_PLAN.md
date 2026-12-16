# Phase 6E field acceptance test plan

Automated browser simulation does not replace physical Android testing. Human acceptance remains pending until the following is run on representative low-end Android devices and Nigerian mobile networks.

## Devices and networks

- At least two Android devices with 2–4 GB RAM and current supported Chrome.
- Wi-Fi, stable 4G, throttled/variable 3G and complete airplane-mode interruption.
- A shared device with two synthetic staff accounts.

## Journeys

1. Edit several cleaner checklist items, disable connectivity, refresh/reopen Chrome, confirm local-only labels, reconnect and synchronize once.
2. Capture pre-check-in and post-checkout observations and photographs; interrupt each upload; verify exact evidence association and no duplicates.
3. Save maintenance work and functional observations offline; verify final submission remains unavailable until current authorization is confirmed.
4. Capture a QR identifier offline, replace the label server-side, reconnect and confirm the old identifier remains unresolved.
5. Cancel or reassign a job and revoke staff access while its device is offline; confirm queued work enters Requires review and does not overwrite the server.
6. Edit the same inspection from two devices; confirm stale work is retained for review rather than silently winning.
7. Fill browser storage to its quota; confirm the explicit error and that existing drafts remain readable.
8. Deny camera permission and interrupt/close the browser during image preparation and upload.
9. Sign out with synthetic unsynchronized data, sign in as another account and confirm no previous draft or media is readable.
10. Verify layouts at 320, 360, 390 and 430 px, keyboard accessibility on desktop, battery impact and data usage.

Record device model, Android/Chrome version, network, timestamps, request count, storage use, result and evidence. Do not use real guest information or customer photographs. Product-owner acceptance must be recorded separately.

## Automated prerequisites completed in Phase 6E.1

Executable tests now cover abandoned upload claims, lease renewal beyond the original timeout, two concurrent synchronizers, identity switching during fetch, logout purge with a late response, sequential version reconciliation, role revocation, lost evidence responses with stable idempotency, quota exhaustion, successful Blob cleanup, complete QR draft restoration and offline page close/reopen. These reduce but do not replace the physical journeys above.

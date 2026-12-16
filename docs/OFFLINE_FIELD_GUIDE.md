# Offline field guide

## Before work

Sign in while connected, open the assigned cleaning, inspection or maintenance record and confirm it is the correct apartment and task. Keep the device locked when unattended. Do not share a browser profile between staff.

## Status meanings

- **Offline / Saved on this device:** the server has not received the work.
- **Waiting to synchronize:** the device has queued the observation or photograph.
- **Uploading:** the current device is transmitting private evidence.
- **Synchronized:** the server accepted the queued request.
- **Requires review:** access, assignment, workflow state or another server record changed.
- **Synchronization failed:** the request has not been accepted; use Retry when connected.

Never tell a manager that work was submitted when the screen only says it was saved on the device.

## QR use

A camera or manually entered payload captured offline is only a local identifier. Reconnect and select Identify so StayProof can check the current organization, workflow assignment, asset placement and active label. Replaced or revoked labels remain unresolved. Never reuse an old identification proof.

## Photographs

Supported images must be no larger than 8 MiB each. Keep the browser open until the photograph shows Synchronized where practical. A queued photograph remains private in the browser profile and is uploaded only to the existing authorized evidence endpoint. Storage-full messages require removing synchronized drafts or freeing browser storage; do not repeatedly capture duplicates.

## Conflicts and account changes

If work requires review, confirm the task with a manager. Do not recreate the asset, inspection or job. Signing out warns when unsynchronized work exists and removes that account's local records only after confirmation. Synchronize first if the work must be retained. A disconnected device cannot receive a remote purge command.

Closing or restarting the browser does not submit work. After StayProof has been opened online once, a minimal shell may reopen without connectivity, but current authorization cannot be confirmed offline. Reconnect with the same account to recover and synchronize retained work. Never interpret the cached shell as proof that an assignment or QR label remains active.

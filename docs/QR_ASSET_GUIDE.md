# StayProof QR asset guide

QR labels are optional for durable assets, fixtures and shared facilities. They identify an existing permanent inventory record; they do not prove presence, authenticity, condition, location or function by themselves.

## Generate and attach a label

1. Open Inventory and select an eligible active record.
2. Select **Generate secure QR label**. StayProof shows the printable token once; only its SHA-256 digest is retained.
3. Download the SVG immediately. Print at actual size with the white quiet zone intact. Initial 30, 40 and 50 mm dimensions are candidates, not commercial recommendations, until representative physical tests pass.
4. Avoid ventilation slots, electrical connections, warranty text and manufacturer serial numbers. Surface and adhesive compatibility remains the operator's responsibility.
5. Attach the label and select **Confirm physical attachment**.

Ordinary paper or adhesive is not tamper-proof. VOID or destructible stock can make interference more visible, but still cannot guarantee authenticity.

## Print a bounded A4 sheet

From the Inventory list, filter by location, category or search text, select up to 100 eligible assets, choose 30, 40 or 50 mm, and select **Download A4 PDF**. Print at actual size with browser/printer scaling disabled. Assets with an existing current label are skipped: StayProof cannot reverse a stored digest and will not silently replace a physical label merely to print it again.

## Verify an asset

Open the asset, select **Scan with camera**, and allow rear-camera access. Decoding occurs on the device; frames are not uploaded or retained. If camera access is unavailable, enter the `SPQ1` payload manually. StayProof then rechecks the current session, organization and property scope before showing an asset.

Record the separate observation: presence, label integrity, serial comparison and condition. A scan without a submitted observation is not a completed verification. Functional checks remain separate.

## Replace or revoke

Use **Replace label** when the original is damaged, missing or cannot be securely reprinted. Replacement atomically ends the old label and creates new printable material; the old token remains invalid. Use **Revoke** when no replacement should be issued. History is preserved.

## Domain and hosting portability

The permanent payload is `SPQ1.<256-bit opaque random value>`. It contains no hostname or database identifier. Printed labels therefore do not depend on `workers.dev`; a future custom domain or alternative hosting service can keep resolving the same payload through the authenticated application.

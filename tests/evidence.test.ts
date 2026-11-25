import assert from "node:assert/strict";
import { test } from "node:test";
import { inspectImage, sha256 } from "../apps/api/evidence.ts";
import { canAccessEvidenceLocation } from "../apps/api/adapters/evidence.ts";

const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
);

test("evidence validation reads real image content rather than MIME metadata", async () => {
  assert.deepEqual(inspectImage(png.buffer), {
    mediaType: "image/png",
    width: 1,
    height: 1,
  });
  const forged = png.slice(0, 24);
  assert.equal(inspectImage(forged.buffer), null);
  assert.match(await sha256(png.buffer), /^[a-f0-9]{64}$/);
});

test("evidence scope denies cross-location managers and unassigned cleaners", () => {
  const job = { locationId: "lekki", cleanerId: "assigned" };
  assert.equal(
    canAccessEvidenceLocation(
      { role: "manager", userId: "manager", locationIds: ["ikeja"] },
      job,
    ),
    false,
  );
  assert.equal(
    canAccessEvidenceLocation(
      { role: "manager", userId: "manager", locationIds: ["lekki"] },
      job,
    ),
    true,
  );
  assert.equal(
    canAccessEvidenceLocation(
      { role: "cleaner", userId: "other", locationIds: null },
      job,
    ),
    false,
  );
});

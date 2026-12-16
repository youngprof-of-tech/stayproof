import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../apps/api/http.ts";

const url = "https://stayproof.example/api/health";

test("reports readiness only when the database adapter confirms it", async () => {
  const response = await handleApi(new Request(url), {
    isReady: async () => true,
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("reports unavailable if the schema marker is missing or the query fails", async () => {
  for (const isReady of [
    async () => false,
    async () => {
      throw new Error("internal database details");
    },
  ]) {
    const response = await handleApi(new Request(url), { isReady });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { status: "unavailable" });
  }
});

test("rejects other routes and methods without querying the database", async () => {
  let queries = 0;
  const database = {
    isReady: async () => {
      queries++;
      return true;
    },
  };
  assert.equal(
    (await handleApi(new Request(url + "/missing"), database)).status,
    404,
  );
  const response = await handleApi(
    new Request(url, { method: "POST" }),
    database,
  );
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET");
  assert.equal(queries, 0);
});

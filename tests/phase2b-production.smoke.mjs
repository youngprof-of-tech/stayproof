import assert from "node:assert/strict";
import { test } from "node:test";

const workerOrigin =
  process.env.STAYPROOF_TEST_ORIGIN ?? "http://127.0.0.1:8789";
const applicationOrigin =
  process.env.STAYPROOF_APPLICATION_ORIGIN ?? "https://stayproof.test";

async function post(path, data) {
  return fetch(workerOrigin + path, {
    method: "POST",
    headers: { Origin: applicationOrigin, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

test("production mode fails closed without Turnstile configuration", async () => {
  const response = await post("/api/auth/sign-up/email", {
    name: "Production Test",
    email: "production-test@example.com",
    password: "production-test-password",
    turnstileToken: "untrusted-token",
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "Security verification is unavailable.",
  });
});

test("production mode applies database-backed authentication rate limiting", async () => {
  const responses = await Promise.all(
    Array.from({ length: 120 }, (_, index) =>
      post("/api/auth/sign-in/email", {
        email: `rate-limit-${index}@example.com`,
        password: "incorrect-password",
      }),
    ),
  );
  assert.ok(
    responses.some((response) => response.status === 429),
    "at least one request is rate limited",
  );
});

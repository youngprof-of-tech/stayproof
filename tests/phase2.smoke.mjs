import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  apiRequest as request,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

assert.ok(
  ["127.0.0.1", "localhost"].includes(new URL(origin).hostname),
  "Use an isolated local Worker.",
);
test("local Worker enforces auth, session lifecycle, and organization isolation", async () => {
  assert.deepEqual((await request("/api/health", 200)).body, { status: "ok" });
  await request("/api/organizations", 401);
  const account = {
    name: "Test Operator",
    email: randomUUID() + "@example.com",
    password: randomUUID(),
  };
  const start = performance.now();
  const signup = await signupAndVerify(account);
  console.log(
    "Registration wall time (ms):",
    Math.round(performance.now() - start),
  );
  assert.ok(signup.cookie);
  // Enumeration protection returns a generic success for an existing address.
  await request("/api/auth/sign-up/email", 200, { data: account });
  await request("/api/auth/sign-in/email", 401, {
    data: { email: account.email, password: "invalid-password" },
  });
  const signin = await request("/api/auth/sign-in/email", 200, {
    data: { email: account.email, password: account.password },
  });
  const cookie = signin.cookie;
  assert.ok(cookie);
  assert.equal(
    (await request("/api/auth/get-session", 200, { cookie })).body.user.email,
    account.email,
  );
  const data = {
    name: "Lekki Luxury Stays",
    businessType: "Shortlet Operator",
    country: "NG",
    currency: "NGN",
  };
  await request("/api/organizations", 403, {
    cookie,
    data,
    originHeader: "https://other.example",
  });
  await request("/api/organizations", 400, {
    cookie,
    data: { ...data, role: "admin" },
  });
  await request("/api/organizations", 400, {
    cookie,
    data: { ...data, name: " " },
  });
  assert.deepEqual(
    (await request("/api/organizations", 200, { cookie })).body,
    [],
  );
  const {
    body: { id },
  } = await request("/api/organizations", 201, { cookie, data });
  const second = await request("/api/organizations", 201, {
    cookie,
    data: { ...data, name: "Another Business" },
  });
  assert.equal(
    (await request("/api/organizations", 200, { cookie })).body.length,
    2,
  );
  for (const organization of [id, second.body.id]) {
    assert.equal(
      (await request("/api/organizations/" + organization, 200, { cookie }))
        .body.role,
      "owner",
    );
  }
  const outsider = await signupAndVerify({
    ...account,
    email: randomUUID() + "@example.com",
  });
  await request("/api/organizations/" + id, 404, { cookie: outsider.cookie });
  await request("/api/organizations/" + second.body.id, 404, {
    cookie: outsider.cookie,
  });
  await request("/api/auth/sign-out", 200, { cookie, data: {} });
  await request("/api/organizations", 401, { cookie });
});

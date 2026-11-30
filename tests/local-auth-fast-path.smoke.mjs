import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const origin = process.env.STAYPROOF_TEST_ORIGIN ?? "http://127.0.0.1:5173";
const account = {
  name: "Fast Path Owner",
  email: `${randomUUID()}@example.com`,
  password: `Fast-path-${randomUUID()}`,
};

async function request(path, { data, cookie } = {}) {
  const response = await fetch(`${origin}/api/${path}`, {
    method: data === undefined ? "GET" : "POST",
    headers: {
      Origin: origin,
      ...(cookie && { Cookie: cookie }),
      ...(data && { "Content-Type": "application/json" }),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const body = await response.json().catch(() => null);
  return {
    response,
    body,
    cookie: response.headers.getSetCookie()[0]?.split(";")[0],
  };
}

test("local fast path creates a verified session with normal logout and login", async () => {
  const signup = await request("auth/sign-up/email", {
    data: { ...account, callbackURL: origin },
  });
  assert.equal(signup.response.status, 200);
  assert.ok(signup.cookie, "registration establishes a session");

  const session = await request("auth/get-session", { cookie: signup.cookie });
  assert.equal(session.response.status, 200);
  assert.equal(session.body.user.email, account.email);
  assert.equal(session.body.user.emailVerified, true);

  const duplicate = await request("auth/sign-up/email", {
    data: { ...account, callbackURL: origin },
  });
  assert.equal(duplicate.response.status, 200);
  assert.deepEqual(duplicate.body, { token: null, user: null });
  assert.equal(duplicate.cookie, undefined);

  const invalid = await request("auth/sign-up/email", {
    data: {
      name: "Invalid",
      email: "not-an-email",
      password: account.password,
    },
  });
  assert.equal(invalid.response.status, 400);

  const organization = await request("organizations", {
    cookie: signup.cookie,
    data: {
      name: "Fast Path Stays",
      businessType: "Shortlet Operator",
      country: "NG",
      currency: "NGN",
    },
  });
  assert.equal(organization.response.status, 201);

  const logout = await request("auth/sign-out", {
    cookie: signup.cookie,
    data: {},
  });
  assert.equal(logout.response.status, 200);
  const signedOutCookie = logout.cookie ?? signup.cookie;
  assert.equal(
    (await request("organizations", { cookie: signedOutCookie })).response
      .status,
    401,
  );

  const signin = await request("auth/sign-in/email", {
    data: { email: account.email, password: account.password },
  });
  assert.equal(signin.response.status, 200);
  assert.ok(signin.cookie, "normal sign-in establishes a session");
  const organizations = await request("organizations", {
    cookie: signin.cookie,
  });
  assert.equal(organizations.response.status, 200);
  assert.ok(
    organizations.body.some(({ id }) => id === organization.body.id),
    "the organization remains available after logout and login",
  );
});

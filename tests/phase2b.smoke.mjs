import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  apiRequest as request,
  capturedEmail,
  origin,
  signIn,
} from "./auth.fixture.mjs";

test("verification and password recovery enforce the complete session lifecycle", async () => {
  const account = {
    name: "Phase 2B Owner",
    email: `${randomUUID()}@example.com`,
    password: `Original-${randomUUID()}`,
  };
  const signup = await request("/api/auth/sign-up/email", 200, {
    data: { ...account, callbackURL: `${origin}/?auth=verified` },
  });
  const verificationUrl = await capturedEmail(account.email, "verification");
  const duplicate = await request("/api/auth/sign-up/email", 200, {
    data: { ...account, callbackURL: `${origin}/?auth=verified` },
  });
  assert.equal(duplicate.cookie, undefined);
  await request("/api/auth/sign-up/email", 400, {
    data: {
      name: account.name,
      email: "invalid-email",
      password: account.password,
    },
  });
  await signIn(account.email, account.password, 403);
  if (signup.cookie)
    await request("/api/organizations", 403, { cookie: signup.cookie });

  const verified = await fetch(verificationUrl, { redirect: "manual" });
  assert.ok([302, 303].includes(verified.status));
  const replayedVerification = await fetch(verificationUrl, {
    redirect: "manual",
  });
  assert.equal(
    replayedVerification.headers.has("set-cookie"),
    false,
    "replaying a consumed verification link cannot create a session",
  );

  const signedIn = await signIn(account.email, account.password);
  assert.ok(signedIn.cookie);
  await request("/api/organizations", 200, { cookie: signedIn.cookie });

  const unknown = `${randomUUID()}@example.com`;
  const knownRecovery = await request("/api/auth/request-password-reset", 200, {
    data: { email: account.email, redirectTo: `${origin}/?auth=reset` },
  });
  const unknownRecovery = await request(
    "/api/auth/request-password-reset",
    200,
    {
      data: { email: unknown, redirectTo: `${origin}/?auth=reset` },
    },
  );
  assert.deepEqual(unknownRecovery.body, knownRecovery.body);

  const resetUrl = new URL(
    await capturedEmail(account.email, "password-reset"),
  );
  const token =
    resetUrl.searchParams.get("token") ??
    resetUrl.pathname.split("/").filter(Boolean).at(-1);
  assert.ok(token, "reset email contains a token");
  const newPassword = `Replacement-${randomUUID()}`;
  await request("/api/auth/reset-password", 200, {
    data: { token, newPassword },
  });

  await request("/api/organizations", 401, { cookie: signedIn.cookie });
  await signIn(account.email, account.password, 401);
  const replacementSession = await signIn(account.email, newPassword);
  assert.ok(replacementSession.cookie);

  await request("/api/auth/reset-password", 400, {
    data: { token, newPassword: `Replay-${randomUUID()}` },
  });
});

/* global setTimeout */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  apiRequest as request,
  capturedEmail,
  origin,
  signIn,
  signupAndVerify,
} from "./auth.fixture.mjs";

const expirePendingTokens = () =>
  new Promise((resolveWait) => setTimeout(resolveWait, 1_500));

const unverified = {
  name: "Expired Verification",
  email: `${randomUUID()}@example.com`,
  password: `Expired-${randomUUID()}`,
};
await request("/api/auth/sign-up/email", 200, {
  data: { ...unverified, callbackURL: `${origin}/?auth=verified` },
});
const expiredVerification = await capturedEmail(
  unverified.email,
  "verification",
);
await expirePendingTokens();
const verificationResponse = await fetch(expiredVerification, {
  redirect: "manual",
});
assert.equal(verificationResponse.headers.has("set-cookie"), false);
await signIn(unverified.email, unverified.password, 403);

const recovery = {
  name: "Expired Recovery",
  email: `${randomUUID()}@example.com`,
  password: `Original-${randomUUID()}`,
};
await signupAndVerify(recovery);
await request("/api/auth/request-password-reset", 200, {
  data: { email: recovery.email, redirectTo: `${origin}/?auth=reset` },
});
const resetUrl = new URL(await capturedEmail(recovery.email, "password-reset"));
const token = resetUrl.searchParams.get("token");
assert.ok(token);
await expirePendingTokens();
await request("/api/auth/reset-password", 400, {
  data: { token, newPassword: `Replacement-${randomUUID()}` },
});
console.log(
  "Expired verification and password-reset tokens were rejected by Better Auth.",
);

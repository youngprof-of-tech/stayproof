import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

export const origin =
  process.env.STAYPROOF_TEST_ORIGIN ?? "http://127.0.0.1:8788";
const captureKey =
  process.env.STAYPROOF_TEST_EMAIL_KEY ?? "stayproof-local-email-capture";

export async function apiRequest(
  path,
  status,
  { data, cookie, method, originHeader = origin, key } = {},
) {
  const response = await fetch(origin + path, {
    method: method ?? (data === undefined ? "GET" : "POST"),
    headers: {
      Origin: originHeader,
      ...(cookie && { Cookie: cookie }),
      ...(data && { "Content-Type": "application/json" }),
      ...(key && { "Idempotency-Key": key }),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    redirect: "manual",
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  assert.equal(response.status, status, `${path}: ${JSON.stringify(body)}`);
  return {
    body,
    cookie: response.headers.getSetCookie()[0]?.split(";")[0],
    response,
  };
}

export async function capturedEmail(email, kind) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = await fetch(
      `${origin}/api/auth/test-email?email=${encodeURIComponent(email)}&kind=${kind}`,
      { headers: { "X-StayProof-Test-Key": captureKey } },
    );
    if (response.ok) return (await response.json()).actionUrl;
    await delay(50);
  }
  assert.fail(`${kind} email was not captured for ${email}`);
}

export async function signupAndVerify(account) {
  const signup = await apiRequest("/api/auth/sign-up/email", 200, {
    data: { ...account, callbackURL: `${origin}/?auth=verified` },
  });
  // The isolated local fast path creates a normal verified session directly.
  // Full-security local mode still exercises the captured verification link.
  if (signup.cookie) {
    const session = await apiRequest("/api/auth/get-session", 200, {
      cookie: signup.cookie,
    });
    if (session.body?.user?.emailVerified) return signup;
  }
  const verificationUrl = await capturedEmail(account.email, "verification");
  const verification = await fetch(verificationUrl, { redirect: "manual" });
  assert.ok(
    [302, 303].includes(verification.status),
    `verification returned ${verification.status}`,
  );
  return signIn(account.email, account.password);
}

export async function signIn(email, password, status = 200) {
  return apiRequest("/api/auth/sign-in/email", status, {
    data: { email, password },
  });
}
